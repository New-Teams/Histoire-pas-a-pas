export interface WordEntry {
  word: string;
  userId: string;
  timestamp: number;
}

export interface StoryData {
  channelId: string;
  words: WordEntry[];
  isActive: boolean;
}

export interface GuildConfig {
  guildId: string;
  storyChannelId: string | null;
  currentStory: StoryData | null;
}

export interface CompletedStory {
  content: string;
  completedAt: string;
  participants: string[];
  wordCount: number;
}

export interface StoryEmbed {
  color: number;
  title: string;
  description: string;
  fields: Array<{ name: string; value: string; inline: boolean }>;
  timestamp: string;
}

export interface Messenger {
  send(channelId: string, content: string): Promise<void>;
  sendEmbed(channelId: string, embed: StoryEmbed): Promise<void>;
  reply(channelId: string, messageId: string, content: string): Promise<void>;
  delete(channelId: string, messageId: string): Promise<void>;
  react(channelId: string, messageId: string, emoji: string): Promise<void>;
}

export interface IncomingMessage {
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  content: string;
}

export interface CommandResult {
  ok: boolean;
  message: string;
}
