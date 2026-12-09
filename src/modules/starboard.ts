import { ButtonStyle, ComponentType, Events } from 'discord.js'
import type { Client, GuildTextBasedChannel, Message, MessageReaction } from 'discord.js'
import { eq } from 'drizzle-orm'
import { db } from '../db/postgres'
import { starboardMessages } from '../db/schema'
import { KV } from '../lib/kv'
import { defineModule } from '../lib/module'
import { Webhooks } from '../lib/webhooks'

type ParsedEmoji = {
  raw: string
  id?: string
  name?: string
}

const messageQueues = new Map<string, Promise<unknown>>()

const queueMessageTask = <T>(messageId: string, task: () => Promise<T>): Promise<T> => {
  const next = (messageQueues.get(messageId) ?? Promise.resolve()).then(task, task)
  messageQueues.set(messageId, next)
  next.finally(() => {
    if (messageQueues.get(messageId) === next)
      messageQueues.delete(messageId)
  })
  return next
}

const parseConfigEmoji = (token: string): ParsedEmoji => {
  const customMatch = token.match(/<a?:(\w+):(\d+)>/)
  if (customMatch) {
    return {
      raw: token,
      name: customMatch[1],
      id: customMatch[2]
    }
  }

  if (/^\d+$/.test(token)) {
    return {
      raw: token,
      id: token
    }
  }

  return {
    raw: token,
    name: token
  }
}

const isReactionMatching = (reaction: MessageReaction, allowedConfig: string): boolean => {
  const trimmed = allowedConfig.trim()
  if (trimmed === '*')
    return true

  const tokens = trimmed.split(/[,\s]+/).filter(Boolean)
  const reactionId = reaction.emoji.id
  const reactionName = reaction.emoji.name

  for (const token of tokens) {
    const parsed = parseConfigEmoji(token)
    if (parsed.id && reactionId && parsed.id === reactionId)
      return true
    if (parsed.name && reactionName && parsed.name === reactionName)
      return true
    if (token === reactionName || token === reactionId)
      return true
  }

  return false
}

const formatEmojiIdentifier = (reaction: MessageReaction): string => {
  if (reaction.emoji.id)
    return reaction.emoji.animated ? `<a:${reaction.emoji.name}:${reaction.emoji.id}>` : `<:${reaction.emoji.name}:${reaction.emoji.id}>`

  return reaction.emoji.name ?? '📌'
}

const resolveButtonEmoji = (identifier: string) => {
  const customMatch = identifier.match(/<a?:(\w+):(\d+)>/)
  if (customMatch)
    return { name: customMatch[1], id: customMatch[2] }

  if (/^\d+$/.test(identifier))
    return { id: identifier }

  return identifier
}

const buildMessageContent = (message: Message): string => {
  let content = message.content ?? ''

  for (const file of message.attachments.values())
    content += (content.length > 0 ? '\n' : '') + file.url

  if (message.stickers?.size) {
    for (const sticker of message.stickers.values())
      content += (content.length > 0 ? '\n' : '') + sticker.url
  }

  if (message.author?.bot && message.embeds?.length) {
    const word = message.embeds.length === 1 ? 'embed' : 'embeds'
    const plus = content.length > 0 ? '+' : ''
    content += (content.length > 0 ? '\n' : '') + `[${plus}${message.embeds.length} ${word}]`
  }

  return content
}

const getBestReaction = async (
  message: Message,
  allowedEmojiConfig: string,
  selfReactPenalty: number,
  countBotReactions: boolean
): Promise<{ emojiIdentifier: string; count: number } | null> => {
  let best: { emojiIdentifier: string; count: number } | null = null

  for (const reaction of message.reactions.cache.values()) {
    if (!isReactionMatching(reaction, allowedEmojiConfig))
      continue

    let effectiveCount = reaction.count
    const users = effectiveCount > 0 && (selfReactPenalty > 0 || !countBotReactions)
      ? await reaction.users.fetch().catch(() => null)
      : null

    if (users && !countBotReactions)
      effectiveCount -= users.filter(user => user.bot).size

    // a bot author's own reaction was already removed above
    if (selfReactPenalty > 0 && users?.has(message.author.id) && (countBotReactions || !message.author.bot))
      effectiveCount = Math.max(0, effectiveCount - selfReactPenalty)

    if (!best || effectiveCount > best.count) {
      best = {
        emojiIdentifier: formatEmojiIdentifier(reaction),
        count: effectiveCount
      }
    }
  }

  return best
}

/** count is omitted for locked entries */
const buildActionRow = (emojiIdentifier: string, count: number | undefined, originalUrl: string) => {
  return {
    type: ComponentType.ActionRow,
    components: [
      {
        type: ComponentType.Button,
        style: ButtonStyle.Secondary,
        customId: 'starboard_counter',
        disabled: true,
        label: count === undefined ? undefined : `${count}`,
        emoji: resolveButtonEmoji(emojiIdentifier)
      },
      {
        type: ComponentType.Button,
        style: ButtonStyle.Link,
        url: originalUrl,
        label: 'View Original'
      }
    ]
  }
}

const isChannelAllowed = (guildId: bigint, channelId: string, parentChannelId?: string | null): boolean => {
  const whitelist = KV.get('starboard.channels-whitelist', { guild: guildId })?.trim()
  const blacklist = KV.get('starboard.channels-blacklist', { guild: guildId })?.trim()

  if (whitelist && whitelist !== '*') {
    const allowed = whitelist.split(/[\s,]+/).filter(Boolean)
    const matchesWhitelist = allowed.includes(channelId) || (parentChannelId ? allowed.includes(parentChannelId) : false)
    if (!matchesWhitelist)
      return false
  }

  if (blacklist) {
    const blocked = blacklist.split(/[\s,]+/).filter(Boolean)
    const matchesBlacklist = blocked.includes(channelId) || (parentChannelId ? blocked.includes(parentChannelId) : false)
    if (matchesBlacklist)
      return false
  }

  return true
}

let discordClient: Client | null = null

export type StarMessageOptions = {
  /** locks the entry to this emoji: reactions can't override it and no count is shown */
  emoji?: string
  client?: Client
}

const syncStarboardMessage = async (
  message: Message,
  client: Client,
  options?: StarMessageOptions
): Promise<boolean> => {
  const guild = message.guild
  if (!guild)
    return false

  const guildBigInt = BigInt(guild.id)
  const targetChannelId = KV.get('starboard.channel', { guild: guildBigInt })?.trim()
  if (!targetChannelId || message.channelId === targetChannelId)
    return false

  const parentChannelId = message.channel && 'parentId' in message.channel
    ? message.channel.parentId
    : null
  if (!isChannelAllowed(guildBigInt, message.channelId, parentChannelId))
    return false

  return queueMessageTask(message.id, async () => {
    let fullMessage = message
    if (fullMessage.partial) {
      const fetched = await fullMessage.fetch().catch(() => null)
      if (!fetched)
        return false
      fullMessage = fetched
    }

    const targetChannel = await client.channels.fetch(targetChannelId).catch(() => null) as GuildTextBasedChannel | null
    if (!targetChannel)
      return false

    const webhook = await Webhooks.allocateWebhook(targetChannel, client)
    if (!webhook)
      return false

    const allowedEmoji = KV.get('starboard.emoji', { guild: guildBigInt })?.trim() || '📌'
    const minReactions = KV.getInt('starboard.min-reactions', { guild: guildBigInt, default: 1 })
    const selfReactPenalty = KV.getInt('starboard.self-react-penalty', { guild: guildBigInt, default: 0 })
    const countBotReactions = KV.getBool('starboard.count-bot-reactions', { guild: guildBigInt, default: false })

    const [ existing ] = await db
      .select()
      .from(starboardMessages)
      .where(eq(starboardMessages.originalMessageId, BigInt(fullMessage.id)))

    if (existing?.locked && !options?.emoji)
      return true

    const bestReaction = options?.emoji ? null : await getBestReaction(fullMessage, allowedEmoji, selfReactPenalty, countBotReactions)

    if (existing) {
      const activeEmoji = options?.emoji ?? bestReaction?.emojiIdentifier ?? existing.lastEmoji
      const activeCount = options?.emoji ? undefined : bestReaction?.count ?? 0

      await webhook.editMessage(String(existing.starboardMessageId), {
        components: [
          buildActionRow(activeEmoji, activeCount, fullMessage.url)
        ],
        ...(targetChannel.isThread() ? { threadId: targetChannel.id } : {})
      }).catch(() => null)

      if (activeEmoji !== existing.lastEmoji || options?.emoji) {
        await db
          .update(starboardMessages)
          .set({ lastEmoji: activeEmoji, locked: !!options?.emoji })
          .where(eq(starboardMessages.originalMessageId, BigInt(fullMessage.id)))
          .catch(() => null)
      }
      return true
    }

    const emojiToUse = options?.emoji ?? bestReaction?.emojiIdentifier
    const countToUse = options?.emoji ? undefined : bestReaction?.count

    if (!emojiToUse || (!options?.emoji && (countToUse === undefined || countToUse < minReactions)))
      return false

    const content = buildMessageContent(fullMessage)
    if (!content)
      return false

    const sent = await webhook.send({
      content,
      avatarURL: fullMessage.author.displayAvatarURL(),
      username: fullMessage.member?.nickname || fullMessage.author.username,
      allowedMentions: { parse: [] },
      components: [
        buildActionRow(emojiToUse, countToUse, fullMessage.url)
      ],
      ...(targetChannel.isThread() ? { threadId: targetChannel.id } : {})
    }).catch(() => null)

    if (!sent)
      return false

    await db.insert(starboardMessages).values({
      originalMessageId: BigInt(fullMessage.id),
      originalChannelId: BigInt(fullMessage.channelId),
      starboardMessageId: BigInt(sent.id),
      starboardChannelId: BigInt(targetChannel.id),
      guildId: guildBigInt,
      lastEmoji: emojiToUse,
      locked: !!options?.emoji
    }).catch(() => null)

    return true
  })
}

export const starMessage = async (
  message: Message,
  options?: StarMessageOptions
): Promise<boolean> => {
  const client = options?.client ?? discordClient ?? message.client
  if (!client)
    return false

  return syncStarboardMessage(message, client, options)
}

export default defineModule({
  onInit: ({ client }) => {
    discordClient = client
  },
  listeners: {
    [Events.MessageReactionAdd]: async (reaction) => {
      if (!discordClient)
        return
      const fullReaction = reaction.partial ? await reaction.fetch().catch(() => null) : reaction
      if (!fullReaction?.message)
        return
      await syncStarboardMessage(fullReaction.message as Message, discordClient)
    },
    [Events.MessageReactionRemove]: async (reaction) => {
      if (!discordClient)
        return
      const fullReaction = reaction.partial ? await reaction.fetch().catch(() => null) : reaction
      if (!fullReaction?.message)
        return
      await syncStarboardMessage(fullReaction.message as Message, discordClient)
    }
  }
})

