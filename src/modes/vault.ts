import { Message, TokenVault, TokenVaultError } from '@token-vault/sdk';
import { StoryEngine } from '../engine';
import { StoryStorage } from '../storage';
import { CommandResult, Messenger, StoryEmbed } from '../types';

export interface VaultModeOptions {
  apiKey: string;
  baseUrl: string;
  botId: string;
  channelIds: string[];
  adminIds: string[];
  pollIntervalMs: number;
  allowInsecureHttp: boolean;
}

const COMMAND_PREFIX = '!story-';
const PAGE_SIZE = 100;
const MAX_BACKOFF_MS = 60_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const byIdAscending = (a: Message, b: Message) => {
  const x = BigInt(a.id);
  const y = BigInt(b.id);
  return x < y ? -1 : x > y ? 1 : 0;
};

class VaultMessenger implements Messenger {
  constructor(
    private readonly vault: TokenVault,
    private readonly botId: string,
  ) {}

  async send(channelId: string, content: string): Promise<void> {
    await this.vault.messages.send({ botId: this.botId, channelId, content });
  }

  async sendEmbed(channelId: string, embed: StoryEmbed): Promise<void> {
    await this.vault.messages.send({ botId: this.botId, channelId, embeds: [embed] });
  }

  async reply(channelId: string, messageId: string, content: string): Promise<void> {
    await this.vault.messages.send({ botId: this.botId, channelId, content, replyToMessageId: messageId });
  }

  async delete(channelId: string, messageId: string): Promise<void> {
    await this.vault.messages.delete({ botId: this.botId, channelId, messageId });
  }

  async react(channelId: string, messageId: string, emoji: string): Promise<void> {
    await this.vault.messages.react({ botId: this.botId, channelId, messageId, emoji });
  }
}

export async function runVaultMode(options: VaultModeOptions, storage: StoryStorage): Promise<void> {
  const vault = new TokenVault({
    apiKey: options.apiKey,
    baseUrl: options.baseUrl,
    allowInsecureHttp: options.allowInsecureHttp,
  });
  const messenger = new VaultMessenger(vault, options.botId);
  const engine = new StoryEngine(storage, messenger);
  const guildByChannel = new Map<string, string>();
  const admins = new Set(options.adminIds);
  let running = true;

  const guildOf = async (channelId: string): Promise<string | null> => {
    const cached = guildByChannel.get(channelId);
    if (cached) return cached;
    const channel = await vault.channels.get({ botId: options.botId, channelId });
    if (!channel.guild_id) return null;
    guildByChannel.set(channelId, channel.guild_id);
    return channel.guild_id;
  };

  const runCommand = async (message: Message, guildId: string): Promise<void> => {
    const [name, arg] = message.content.trim().slice(COMMAND_PREFIX.length).split(/\s+/);
    const authorId = message.author?.id ?? '';
    if (name !== 'status' && !admins.has(authorId)) {
      await messenger.reply(message.channel_id, message.id, '❌ Cette commande est réservée aux administrateurs.');
      return;
    }
    let result: CommandResult;
    switch (name) {
      case 'setup': {
        const target = arg?.match(/^<#(\d{17,20})>$|^(\d{17,20})$/);
        const channelId = target ? (target[1] ?? target[2])! : message.channel_id;
        if (!options.channelIds.includes(channelId)) {
          result = { ok: false, message: `❌ Le channel <#${channelId}> n'est pas dans STORY_CHANNEL_IDS.` };
        } else if ((await guildOf(channelId)) !== guildId) {
          result = { ok: false, message: "❌ Ce channel n'appartient pas à ce serveur." };
        } else {
          result = await engine.setup(guildId, channelId);
        }
        break;
      }
      case 'end':
        result = await engine.end(guildId);
        break;
      case 'reset':
        result = await engine.reset(guildId);
        break;
      case 'disable':
        result = await engine.disable(guildId);
        break;
      case 'status':
        result = await engine.status(guildId);
        break;
      default:
        result = {
          ok: false,
          message: '❌ Commandes : `!story-setup [#channel]`, `!story-end`, `!story-reset`, `!story-disable`, `!story-status`.',
        };
    }
    await messenger.reply(message.channel_id, message.id, result.message);
  };

  const processMessage = async (message: Message): Promise<void> => {
    if (!message.author || message.author.bot) return;
    const guildId = await guildOf(message.channel_id);
    if (!guildId) return;
    if (message.content.trim().startsWith(COMMAND_PREFIX)) {
      await runCommand(message, guildId);
      return;
    }
    await engine.handleMessage({
      id: message.id,
      guildId,
      channelId: message.channel_id,
      authorId: message.author.id,
      content: message.content,
    });
  };

  const initCursor = async (channelId: string): Promise<string | null> => {
    const stored = await storage.getLastMessageId(channelId);
    if (stored) return stored;
    const [latest] = await vault.messages.list({ botId: options.botId, channelId, limit: 1 });
    if (latest) await storage.setLastMessageId(channelId, latest.id);
    return latest?.id ?? null;
  };

  const pollChannel = async (channelId: string): Promise<void> => {
    let after = await initCursor(channelId);
    for (;;) {
      const page = await vault.messages.list({
        botId: options.botId,
        channelId,
        limit: PAGE_SIZE,
        ...(after ? { after } : {}),
      });
      if (page.length === 0) return;
      page.sort(byIdAscending);
      for (const message of page) {
        try {
          await processMessage(message);
        } catch (error) {
          console.error(`❌ Erreur sur le message ${message.id}:`, describe(error));
        }
        after = message.id;
        await storage.setLastMessageId(channelId, message.id);
      }
      if (page.length < PAGE_SIZE || !after) return;
    }
  };

  const shutdown = () => {
    running = false;
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  const bot = await vault.bots.get(options.botId);
  if (bot.status !== 'active') {
    console.error(`❌ Le bot "${options.botId}" n'est pas actif dans Token Vault (statut : ${bot.status})`);
    process.exit(1);
  }
  const missing = ['messages:send', 'messages:read', 'messages:manage', 'messages:react', 'channels:read'].filter(
    (p) => !bot.permissions.includes(p as (typeof bot.permissions)[number]),
  );
  if (missing.length > 0) {
    console.warn(`⚠️ Permissions manquantes sur la clé API : ${missing.join(', ')}`);
  }

  await engine.load();
  console.log(
    `✅ Bot "${options.botId}" connecté via Token Vault (mode vault, ${options.channelIds.length} channel(s), polling ${options.pollIntervalMs} ms)`,
  );

  let backoff = 0;
  while (running) {
    const started = Date.now();
    let waitMs = options.pollIntervalMs;
    try {
      for (const channelId of options.channelIds) {
        if (!running) break;
        await pollChannel(channelId);
      }
      backoff = 0;
    } catch (error) {
      if (error instanceof TokenVaultError && error.retryAfter) {
        waitMs = Math.max(waitMs, Math.ceil(error.retryAfter * 1000));
      } else {
        backoff = Math.min(MAX_BACKOFF_MS, backoff ? backoff * 2 : options.pollIntervalMs * 2);
        waitMs = backoff;
      }
      console.error('❌ Erreur de polling:', describe(error));
      if (error instanceof TokenVaultError && (error.status === 401 || error.code === 'bot_token_invalid')) {
        console.error('❌ Accès Token Vault refusé : vérifiez VAULT_API_KEY et le statut du bot.');
      }
    }
    await sleep(Math.max(0, waitMs - (Date.now() - started)));
  }

  await storage.close();
  process.exit(0);
}

function describe(error: unknown): string {
  if (error instanceof TokenVaultError) {
    return `${error.status} ${error.code} ${error.message} (request ${error.requestId ?? '-'})`;
  }
  return error instanceof Error ? error.message : String(error);
}
