import { db } from '../../db/postgres'
import { chessRatings } from '../../db/schema'
import { KV } from '../../lib/kv'
import { defineModule } from '../../lib/module'
import { debugLog, getDecisionClient } from '../../lib/system-one'
import { parseDiscordMessage } from '../chat-history'
import { starMessage } from '../starboard'
import { collectConversationMessages, formatConversation } from './conversation-builder'
import { CHESS_RATING_CRITERIA, CHESS_RATING_EMOJIS, CHESS_RATING_INSTRUCTIONS, type ChessRating } from './types'


// In-memory cache of rated messages: messageId -> ChessRating
export const ratingCache = new Map<string, ChessRating>()

// Sequential message queue per channel to prevent race conditions in conversation flow
const channelQueues = new Map<string, Promise<void>>()

function queueChannelTask(channelId: string, task: () => Promise<void>): Promise<void> {
  const next = (channelQueues.get(channelId) ?? Promise.resolve()).then(task, task)
  channelQueues.set(channelId, next)
  next.finally(() => {
    if (channelQueues.get(channelId) === next)
      channelQueues.delete(channelId)
  })
  return next
}

/**
 * Checks if chess rating is enabled for this channel via KV (`chess-rating.channels`).
 * Supports:
 * - `*` for guild-wide access
 * - Comma- or space-separated list of channel IDs (e.g. `123456789,987654321`)
 */
export function isChannelOptedIn(guildId: string | null | undefined, channelId: string): boolean {
  if (!guildId)
    return false

  const allowed = KV.get('chess-rating.channels', { guild: BigInt(guildId) })?.trim()
  if (!allowed)
    return false

  if (allowed === '*')
    return true

  return allowed.split(/[\s,]+/).includes(channelId)
}

/**
 * Checks if a comma- or space-separated rating list in KV contains the given rating (or `*`).
 */
function ratingListIncludes(key: 'chess-rating.muted-ratings' | 'chess-rating.starboard-ratings', guild: bigint, rating: ChessRating): boolean {
  const list = KV.get(key, { guild })?.trim().toLowerCase().split(/[\s,]+/) ?? []
  return list.includes('*') || list.includes(rating.toLowerCase())
}

/**
 * Checks if the top probability is at least minGap higher than the second highest probability.
 */
export function meetsConfidenceGap(
  probabilities: Record<string, number>,
  minGap = 0
): { ok: boolean; highest: number; secondHighest: number; diff: number } {
  const [highest = 0, secondHighest = 0] = Object.values(probabilities).sort((a, b) => b - a)
  const diff = highest - secondHighest
  return {
    ok: diff >= minGap,
    highest,
    secondHighest,
    diff,
  }
}

export default defineModule({
  listeners: {
    messageCreate: async (msg) => {
      // 1. Filter out direct messages
      if (msg.channel.isDMBased())
        return

      // 2. Check opt-in via KV (chess-rating.channels)
      if (!isChannelOptedIn(msg.guildId, msg.channelId))
        return

      // 3. Parse message into rich memory representation
      const parsed = parseDiscordMessage(msg)

      // 4. Do not rate/react to bot messages or messages without text content
      if (parsed.isBot || (!parsed.content.length && !parsed.contentDescription?.length))
        return

      // 5. Process rating sequentially per channel
      await queueChannelTask(msg.channelId, async () => {
        const guild = BigInt(msg.guildId!)

        // Read N and T from KV with defaults
        const maxMessages = KV.getInt('chess-rating.history-limit', {
          guild,
          default: 10,
        })
        const cutoffHours = KV.getFloat('chess-rating.history-cutoff-hours', {
          guild,
          default: 3,
        })

        // Collect conversation messages and format with ratings
        const messages = await collectConversationMessages(
          msg.channel,
          parsed,
          maxMessages,
          cutoffHours
        )
        const conversationText = formatConversation(messages, parsed.id, ratingCache)

        if (!conversationText.trim())
          return

        debugLog(`\n\n\n\n\n\n\n[ChessRating] Conversation text:\n${conversationText}`)

        // Query decision model
        const decisionClient = getDecisionClient()
        const answer = await decisionClient.askChoice<ChessRating>(
          conversationText,
          'chess_rating',
          CHESS_RATING_CRITERIA,
          CHESS_RATING_INSTRUCTIONS
        )

        if (!answer)
          return

        debugLog(`[ChessRating] Model response: '${answer.choice}' (confidence: ${answer.confidence})`, answer.probabilities)

        // Check minimum confidence gap from KV (default 0)
        const minGap = KV.getFloat('chess-rating.min-confidence', {
          guild,
          default: 0,
        })

        const gap = meetsConfidenceGap(answer.probabilities, minGap)
        if (!gap.ok)
          return

        // Cache the rating in RAM
        ratingCache.set(parsed.id, answer.choice)

        // Persist rating to database
        try {
          await db.insert(chessRatings).values({
            timestamp: new Date(parsed.timestamp),
            userId: BigInt(parsed.authorId),
            chessRating: answer.choice,
          })
        } catch (err) {
          console.error(`[ChessRating] Failed to insert rating for user ${parsed.authorId}:`, err)
        }

        // React with fitting emoji
        const emoji = CHESS_RATING_EMOJIS[answer.choice]
        if (!emoji) {
          console.warn(`[ChessRating] No emoji found for choice '${answer.choice}'`)
          return
        }

        if (!ratingListIncludes('chess-rating.muted-ratings', guild, answer.choice)) {
          try {
            await msg.react(emoji.match(/:(\d+)>/)?.[1] ?? emoji)
          } catch (err) {
            console.error(`[ChessRating] Failed to react to message ${msg.id}:`, err)
          }
        }

        if (ratingListIncludes('chess-rating.starboard-ratings', guild, answer.choice))
          await starMessage(msg, { emoji, count: 1 })
      })
    },
  },
})
