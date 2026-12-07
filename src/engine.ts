import { StoryStorage } from './storage';
import { CommandResult, GuildConfig, IncomingMessage, Messenger, StoryEmbed } from './types';

const NEW_STORY_INTRO =
  "📖 **Nouvelle histoire collaborative!**\nEnvoyez un mot à la fois pour créer une histoire ensemble. Terminez avec un point (.) !";

export class StoryEngine {
  private readonly configs = new Map<string, GuildConfig>();

  constructor(
    private readonly storage: StoryStorage,
    private readonly messenger: Messenger,
  ) {}

  async load(): Promise<void> {
    for (const config of await this.storage.loadConfigs()) {
      this.configs.set(config.guildId, config);
    }
  }

  private getOrCreateConfig(guildId: string): GuildConfig {
    let config = this.configs.get(guildId);
    if (!config) {
      config = { guildId, storyChannelId: null, currentStory: null };
      this.configs.set(guildId, config);
    }
    return config;
  }

  async setup(guildId: string, channelId: string): Promise<CommandResult> {
    const config = this.getOrCreateConfig(guildId);
    config.storyChannelId = channelId;
    config.currentStory = { channelId, words: [], isActive: true };
    await this.storage.saveConfig(config);
    await this.messenger.send(channelId, NEW_STORY_INTRO);
    return {
      ok: true,
      message: `✅ Le channel <#${channelId}> est maintenant configuré pour les histoires collaboratives!\n\n**Comment ça marche?**\n• Chaque membre peut envoyer **un mot** à la fois\n• L'histoire se termine automatiquement quand quelqu'un met un point (.)`,
    };
  }

  async end(guildId: string): Promise<CommandResult> {
    const config = this.getOrCreateConfig(guildId);
    if (!config.currentStory || config.currentStory.words.length === 0) {
      return { ok: false, message: '❌ Aucune histoire en cours.' };
    }
    await this.completeStory(config);
    return { ok: true, message: '✅ Histoire terminée et sauvegardée!' };
  }

  async reset(guildId: string): Promise<CommandResult> {
    const config = this.getOrCreateConfig(guildId);
    if (!config.currentStory || !config.storyChannelId) {
      return { ok: false, message: '❌ Aucune histoire en cours.' };
    }
    config.currentStory.words = [];
    await this.storage.saveConfig(config);
    await this.messenger.send(
      config.storyChannelId,
      "🔄 **Histoire réinitialisée par un administrateur.**\nUne nouvelle histoire commence maintenant!",
    );
    return { ok: true, message: '✅ Histoire réinitialisée!' };
  }

  async disable(guildId: string): Promise<CommandResult> {
    const config = this.getOrCreateConfig(guildId);
    if (!config.storyChannelId) {
      return { ok: false, message: "❌ Aucun channel d'histoire configuré." };
    }
    const channelId = config.storyChannelId;
    config.storyChannelId = null;
    config.currentStory = null;
    await this.storage.saveConfig(config);
    try {
      await this.messenger.send(channelId, "🛑 **Le système d'histoires collaboratives a été désactivé.**");
    } catch (error) {
      console.error("Erreur lors de l'envoi du message de désactivation:", error);
    }
    return { ok: true, message: "✅ Le channel d'histoires a été désactivé." };
  }

  async status(guildId: string): Promise<CommandResult> {
    const config = this.getOrCreateConfig(guildId);
    if (!config.currentStory || config.currentStory.words.length === 0) {
      return { ok: true, message: '📖 Aucune histoire en cours.' };
    }
    const story = config.currentStory.words.map((w) => w.word).join(' ');
    const participants = new Set(config.currentStory.words.map((w) => w.userId)).size;
    const recent = await this.storage.getCompletedStories(guildId, 3);
    const recentText =
      recent.length > 0
        ? '\n\n**Dernières histoires :**\n' +
          recent
            .reverse()
            .map((s, i) => `${i + 1}. ${s.wordCount} mots — <t:${Math.floor(new Date(s.completedAt).getTime() / 1000)}:R>`)
            .join('\n')
        : '';
    return {
      ok: true,
      message: `📖 **Histoire en cours** (${config.currentStory.words.length} mots, ${participants} participants)\n\n${story}${recentText}`,
    };
  }

  async handleMessage(message: IncomingMessage): Promise<void> {
    const config = this.getOrCreateConfig(message.guildId);
    if (!config.storyChannelId || message.channelId !== config.storyChannelId) return;
    if (!config.currentStory || !config.currentStory.isActive) return;

    const content = message.content.trim();
    if (!content) {
      await this.messenger.delete(message.channelId, message.id).catch(() => {});
      return;
    }

    const words = content.split(/\s+/);
    if (words.length > 1) {
      await this.messenger.reply(message.channelId, message.id, "❌ Tu ne peux envoyer qu'**un seul mot** à la fois!");
      await this.messenger.delete(message.channelId, message.id).catch(() => {});
      return;
    }

    const word = words[0]!;
    const hasEndingPunctuation = word.endsWith('.') || word.endsWith('!') || word.endsWith('?');

    config.currentStory.words.push({ word, userId: message.authorId, timestamp: Date.now() });
    await this.messenger.react(message.channelId, message.id, '✅').catch(() => {});

    if (hasEndingPunctuation) {
      await this.completeStory(config);
    } else {
      await this.storage.saveConfig(config);
    }
  }

  private async completeStory(config: GuildConfig): Promise<void> {
    if (!config.currentStory || config.currentStory.words.length === 0 || !config.storyChannelId) return;

    const story = config.currentStory.words.map((w) => w.word).join(' ');
    const participants = [...new Set(config.currentStory.words.map((w) => w.userId))];
    const completedAt = new Date();
    const wordCount = config.currentStory.words.length;

    await this.storage.appendCompletedStory(config.guildId, {
      content: story,
      completedAt: completedAt.toISOString(),
      participants,
      wordCount,
    });

    const embed: StoryEmbed = {
      color: 0x808080,
      title: '📖 Histoire Terminée',
      description: `\`\`\`${story}\`\`\``,
      fields: [
        { name: '👥 Participants', value: `${participants.length} personnes`, inline: true },
        { name: '📝 Mots', value: `${wordCount}`, inline: true },
        { name: '🕐 Heure', value: `<t:${Math.floor(completedAt.getTime() / 1000)}:T>`, inline: true },
      ],
      timestamp: completedAt.toISOString(),
    };

    const channelId = config.storyChannelId;
    config.currentStory = { channelId, words: [], isActive: true };
    await this.storage.saveConfig(config);

    await this.messenger.sendEmbed(channelId, embed);
    await this.messenger.send(channelId, "📖 **Nouvelle histoire!** C'est reparti pour une nouvelle aventure collaborative!");
  }
}
