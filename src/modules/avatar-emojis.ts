import consola from 'consola'
import type { Client, User } from 'discord.js'
import { asc, count, eq, inArray } from 'drizzle-orm'
import sharp from 'sharp'
import { db } from '../db/postgres'
import { avatarEmojis } from '../db/schema'
import { defineModule } from '../lib/module'


const MaxTrackedUsers = 1000
const EmojiSize = 128
const CircleMask = Buffer.from(`<svg width="${EmojiSize}" height="${EmojiSize}"><circle cx="${EmojiSize / 2}" cy="${EmojiSize / 2}" r="${EmojiSize / 2}"/></svg>`)

const log = consola.withTag('avatar-emojis')
const pending = new Map<string, Promise<string | null>>()
let discordClient: Client | null = null
/** emoji syncs run one at a time, so two users can't claim the same free name at once */
let syncQueue: Promise<unknown> = Promise.resolve()

/**
 * emoji names only allow letters, digits and underscores, so e.g. dots in usernames become underscores.
 * if another emoji already has that name (e.g. `a.b` and `a_b`), a counter is appended: `a_b_2`
 */
function emojiName(client: Client<true>, user: User, ownEmojiId?: string) {
  const base = user.username.replace(/\W/g, '_')
  const taken = new Set(client.application.emojis.cache
    .filter(emoji => emoji.id !== ownEmojiId)
    .map(emoji => emoji.name))

  let name = base.slice(0, 32)
  for (let i = 2; taken.has(name); i++)
    name = base.slice(0, 32 - `_${i}`.length) + `_${i}`

  return name
}

/** discord.js doesn't evict deleted app emojis from its cache, which would keep their names taken */
async function deleteEmoji(client: Client<true>, emojiId: bigint | string) {
  await client.application.emojis.delete(String(emojiId)).catch(() => null)
  client.application.emojis.cache.delete(String(emojiId))
}

function formatEmoji(name: string, emojiId: bigint | string) {
  return `<:${name}:${emojiId}>`
}

async function renderRoundAvatar(user: User) {
  const res = await fetch(user.displayAvatarURL({ extension: 'png', size: EmojiSize, forceStatic: true }))
  if (!res.ok)
    throw new Error(`Avatar download failed with status ${res.status}`)

  return sharp(Buffer.from(await res.arrayBuffer()))
    .resize(EmojiSize, EmojiSize)
    .composite([ { input: CircleMask, blend: 'dest-in' } ])
    .png()
    .toBuffer()
}

/** drops the least recently used emojis once more than MaxTrackedUsers are stored */
async function evictLeastRecentlyUsed(client: Client<true>) {
  const [ row ] = await db.select({ total: count() }).from(avatarEmojis)
  const excess = (row?.total ?? 0) - MaxTrackedUsers
  if (excess <= 0)
    return

  const stale = await db
    .select()
    .from(avatarEmojis)
    .orderBy(asc(avatarEmojis.lastUsed))
    .limit(excess)

  for (const entry of stale)
    await deleteEmoji(client, entry.emojiId)

  await db.delete(avatarEmojis).where(inArray(avatarEmojis.userId, stale.map(entry => entry.userId)))
}

async function syncAvatarEmoji(client: Client<true>, user: User) {
  const avatarHash = user.avatar ?? 'default'
  const [ existing ] = await db
    .select()
    .from(avatarEmojis)
    .where(eq(avatarEmojis.userId, BigInt(user.id)))

  const name = emojiName(client, user, existing && String(existing.emojiId))

  if (existing?.avatarHash === avatarHash) {
    await db
      .update(avatarEmojis)
      .set({ lastUsed: new Date() })
      .where(eq(avatarEmojis.userId, existing.userId))

    const cached = client.application.emojis.cache.get(String(existing.emojiId))
    if (cached && cached.name !== name)
      await cached.edit({ name })

    return formatEmoji(name, existing.emojiId)
  }

  if (existing)
    await deleteEmoji(client, existing.emojiId)

  const emoji = await client.application.emojis.create({
    attachment: await renderRoundAvatar(user),
    name
  })

  const values = { emojiId: BigInt(emoji.id), avatarHash, lastUsed: new Date() }
  await db
    .insert(avatarEmojis)
    .values({ userId: BigInt(user.id), ...values })
    .onConflictDoUpdate({ target: avatarEmojis.userId, set: values })

  if (!existing)
    await evictLeastRecentlyUsed(client)

  return formatEmoji(name, emoji.id)
}

/** removes app emojis without a db entry (all app emojis are avatars) and db entries whose emoji is gone */
async function pruneOrphans(client: Client<true>) {
  const emojis = await client.application.emojis.fetch()
  const rows = await db.select().from(avatarEmojis)
  const trackedIds = new Set(rows.map(row => String(row.emojiId)))

  for (const emoji of emojis.values()) {
    if (!trackedIds.has(emoji.id))
      await deleteEmoji(client, emoji.id)
  }

  const missing = rows.filter(row => !emojis.has(String(row.emojiId)))
  if (missing.length > 0)
    await db.delete(avatarEmojis).where(inArray(avatarEmojis.userId, missing.map(row => row.userId)))
}

/** returns the user's avatar as an emoji string (`<:name:id>`), or null if it couldn't be created */
export async function getAvatarEmoji(user: User | string): Promise<string | null> {
  const client = discordClient
  if (!client?.isReady())
    return null

  const userId = typeof user === 'string' ? user : user.id
  const inFlight = pending.get(userId)
  if (inFlight)
    return inFlight

  const task = syncQueue
    .then(() => typeof user === 'string' ? client.users.fetch(user) : user)
    .then(resolved => syncAvatarEmoji(client, resolved))
    .catch(err => {
      log.error(`Failed to get avatar emoji for ${userId}`, err)
      return null
    })
    .finally(() => pending.delete(userId))

  pending.set(userId, task)
  syncQueue = task
  return task
}

export default defineModule({
  onInit: ({ client }) => {
    discordClient = client
  },
  onReady: ({ client }) => pruneOrphans(client)
    .catch(err => log.error('Failed to prune avatar emojis', err))
})
