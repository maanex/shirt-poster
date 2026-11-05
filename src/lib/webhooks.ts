import type { Client, GuildTextBasedChannel, Webhook } from 'discord.js'


export namespace Webhooks {

  const webhookCache = new Map<string, Webhook>()

  export async function allocateWebhook(
    channel: GuildTextBasedChannel,
    client?: Client
  ): Promise<Webhook | null> {
    const parentChannel = channel.isThread() ? channel.parent : channel
    if (!parentChannel || !('fetchWebhooks' in parentChannel))
      return null

    const cached = webhookCache.get(parentChannel.id)
    if (cached)
      return cached

    const webhooks = await parentChannel.fetchWebhooks().catch(() => null)
    if (!webhooks)
      return null

    const botUserId = client?.user?.id
    const existing = webhooks.find(hook => {
      if (botUserId && hook.owner?.id === botUserId)
        return true

      return hook.name.toLowerCase().includes('shirt poster')
    })

    if (existing) {
      webhookCache.set(parentChannel.id, existing)
      return existing
    }

    const created = await parentChannel.createWebhook({
      name: client?.user?.username ? `${client.user.username} Webhook` : 'Shirt Poster Webhook'
    }).catch(() => null)

    if (created)
      webhookCache.set(parentChannel.id, created)

    return created
  }

}
