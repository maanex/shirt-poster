// Load env vars from files if *_FILE vars are present
for (const [ key, value ] of Object.entries(process.env)) {
  if (!key.endsWith('_FILE'))
    continue

  const actualKey = key.slice(0, -'_FILE'.length)
  if (actualKey in process.env) {
    console.warn(`Both ${key} and ${actualKey} are set. Ignoring ${key}.`)
    continue
  }

  try {
    const fileContent = await Bun.file(value).text()
    process.env[actualKey] = fileContent.trim()
  } catch (err) {
    console.error(`Error reading file for ${key}:`, err)
  }
}


import { Cordo } from 'cordo/core'
import { Client, Events, GatewayIntentBits, Partials } from 'discord.js'
import { runMigrations } from './db/postgres'
import { KV } from './lib/kv'
import { moduleList } from './lib/module-list'


// Apply pending SQL migrations on startup
await runMigrations()


// Load KV config
await KV.load()

// Mount cordo
await Cordo.mountCordo({
  client: {
    id: process.env.DISCORD_CLIENT_ID as string,
    token: process.env.DISCORD_API_KEY as string,
  },
})
await Cordo.syncCommands()

// Create Discord Client
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
  ],
  partials: [
    Partials.Message,
    Partials.Channel,
    Partials.Reaction,
  ]
})

client.on(Events.Raw, event => {
  if (event.t === 'INTERACTION_CREATE')
    Cordo.triggerInteraction(event.d)
})

moduleList.forEach(module => {
  module.onInit?.({ client })
  for (const [ event, listener ] of Object.entries(module.listeners ?? {}))
    client.on(event, listener as any)
})

client.once(Events.ClientReady, () => {
  console.log(`Logged in as ${client.user?.tag}`)
  moduleList.forEach(module => module.onReady?.({ client: client as Client<true> }))
})

client.login(process.env.DISCORD_API_KEY)

