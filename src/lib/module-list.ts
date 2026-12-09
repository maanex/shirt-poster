import avatarEmojis from '../modules/avatar-emojis'
import chatHistory from '../modules/chat-history'
import chessRating from '../modules/chess-rating'
import dailyPoll from '../modules/daily-poll'
import directTalk from '../modules/direct-talk'
import starboard from '../modules/starboard'
import wordReactions from '../modules/word-reactions'
import type { Module } from './module'


export const moduleList = [
  wordReactions,
  chatHistory,
  dailyPoll,
  directTalk,
  chessRating,
  starboard,
  avatarEmojis,
] satisfies Module[]
