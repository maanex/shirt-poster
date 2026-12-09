import { sql } from 'drizzle-orm'
import { bigint, boolean, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import type { ChessRating } from '../modules/chess-rating/types'


export const configKv = pgTable('config_kv', {
  key: text('key').notNull(),
  guild: bigint('guild', { mode: 'bigint' }),
  value: text('value')
}, table => [
  uniqueIndex('config_kv_key_guild_uq').on(table.key, table.guild),
  uniqueIndex('config_kv_global_key_uq').on(table.key).where(sql`${table.guild} is null`)
])

export const chessRatings = pgTable('chess_ratings', {
  timestamp: timestamp('timestamp', { withTimezone: true }).defaultNow().notNull(),
  userId: bigint('user_id', { mode: 'bigint' }).notNull(),
  chessRating: text('chess_rating').$type<ChessRating>().notNull(),
})

export const avatarEmojis = pgTable('avatar_emojis', {
  userId: bigint('user_id', { mode: 'bigint' }).primaryKey(),
  emojiId: bigint('emoji_id', { mode: 'bigint' }).notNull(),
  avatarHash: text('avatar_hash').notNull(),
  lastUsed: timestamp('last_used', { withTimezone: true }).defaultNow().notNull(),
})

export const starboardMessages = pgTable('starboard_messages', {
  originalMessageId: bigint('original_message_id', { mode: 'bigint' }).primaryKey(),
  originalChannelId: bigint('original_channel_id', { mode: 'bigint' }).notNull(),
  starboardMessageId: bigint('starboard_message_id', { mode: 'bigint' }).notNull(),
  starboardChannelId: bigint('starboard_channel_id', { mode: 'bigint' }).notNull(),
  guildId: bigint('guild_id', { mode: 'bigint' }).notNull(),
  lastEmoji: text('last_emoji').notNull(),
  /** set when the emoji was given explicitly (e.g. by a chess rating): reactions can't override it and no count is shown */
  locked: boolean('locked').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})
