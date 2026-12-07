import Redis from 'ioredis';
import { CompletedStory, GuildConfig } from './types';

const configKey = (guildId: string) => `guild:${guildId}:config`;
const storiesKey = (guildId: string) => `guild:${guildId}:stories`;
const cursorKey = (channelId: string) => `vault:channel:${channelId}:last_message_id`;

export class StoryStorage {
  readonly redis: Redis;

  constructor(url: string) {
    this.redis = new Redis(url);
    this.redis.on('error', (err) => console.error('❌ Erreur Redis:', err));
    this.redis.on('connect', () => console.log('✅ Redis connecté'));
  }

  async loadConfigs(): Promise<GuildConfig[]> {
    const configs: GuildConfig[] = [];
    try {
      let cursor = '0';
      const keys: string[] = [];
      do {
        const [nextCursor, batch] = await this.redis.scan(cursor, 'MATCH', 'guild:*:config', 'COUNT', 100);
        cursor = nextCursor;
        keys.push(...batch);
      } while (cursor !== '0');

      for (const key of keys) {
        const raw = await this.redis.get(key);
        if (raw) configs.push(JSON.parse(raw) as GuildConfig);
      }
      console.log(`✅ ${configs.length} configuration(s) chargée(s) depuis Redis`);
    } catch (err) {
      console.error('❌ Impossible de charger les configurations depuis Redis:', err);
    }
    return configs;
  }

  async saveConfig(config: GuildConfig): Promise<void> {
    try {
      await this.redis.set(configKey(config.guildId), JSON.stringify(config));
    } catch (err) {
      console.error(`❌ Impossible de sauvegarder la config pour ${config.guildId}:`, err);
    }
  }

  async appendCompletedStory(guildId: string, story: CompletedStory): Promise<void> {
    try {
      await this.redis.rpush(storiesKey(guildId), JSON.stringify(story));
    } catch (err) {
      console.error(`❌ Impossible de sauvegarder l'histoire pour ${guildId}:`, err);
    }
  }

  async getCompletedStories(guildId: string, last = 5): Promise<CompletedStory[]> {
    try {
      const raws = await this.redis.lrange(storiesKey(guildId), -last, -1);
      return raws.map((r) => JSON.parse(r) as CompletedStory);
    } catch {
      return [];
    }
  }

  async getLastMessageId(channelId: string): Promise<string | null> {
    return this.redis.get(cursorKey(channelId));
  }

  async setLastMessageId(channelId: string, messageId: string): Promise<void> {
    await this.redis.set(cursorKey(channelId), messageId);
  }

  async close(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}
