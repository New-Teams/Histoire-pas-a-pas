import {
  ChatInputCommandInteraction,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextChannel,
} from 'discord.js';
import { StoryEngine } from './engine';
import { StoryStorage } from './storage';
import { Messenger, StoryEmbed } from './types';

const COMMANDS = [
  new SlashCommandBuilder()
    .setName('story-setup')
    .setDescription('Définir le channel pour les histoires collaboratives')
    .addChannelOption((option) =>
      option.setName('channel').setDescription('Le channel pour les histoires').setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName('story-end')
    .setDescription("Terminer l'histoire en cours")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName('story-reset')
    .setDescription("Réinitialiser l'histoire en cours sans la sauvegarder")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName('story-disable')
    .setDescription("Désactiver le channel d'histoires")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder().setName('story-status').setDescription("Voir le statut actuel de l'histoire"),
];

class GatewayMessenger implements Messenger {
  constructor(private readonly client: Client) {}

  private async channel(channelId: string): Promise<TextChannel> {
    return (await this.client.channels.fetch(channelId)) as TextChannel;
  }

  async send(channelId: string, content: string): Promise<void> {
    await (await this.channel(channelId)).send(content);
  }

  async sendEmbed(channelId: string, embed: StoryEmbed): Promise<void> {
    const built = new EmbedBuilder()
      .setColor(embed.color)
      .setTitle(embed.title)
      .setDescription(embed.description)
      .addFields(embed.fields)
      .setTimestamp(new Date(embed.timestamp));
    await (await this.channel(channelId)).send({ embeds: [built] });
  }

  async reply(channelId: string, messageId: string, content: string): Promise<void> {
    const message = await (await this.channel(channelId)).messages.fetch(messageId);
    await message.reply(content);
  }

  async delete(channelId: string, messageId: string): Promise<void> {
    await (await this.channel(channelId)).messages.delete(messageId);
  }

  async react(channelId: string, messageId: string, emoji: string): Promise<void> {
    const message = await (await this.channel(channelId)).messages.fetch(messageId);
    await message.react(emoji);
  }
}

export function createClient(): Client {
  return new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  });
}

export interface RunOptions {
  label: string;
  guildCommands: boolean;
  login: () => Promise<unknown>;
}

export async function runBot(client: Client, storage: StoryStorage, options: RunOptions): Promise<void> {
  const engine = new StoryEngine(storage, new GatewayMessenger(client));
  let isReady = false;

  const handleCommand = async (interaction: ChatInputCommandInteraction) => {
    const guildId = interaction.guildId;
    if (!guildId) return;
    let result;
    switch (interaction.commandName) {
      case 'story-setup':
        result = await engine.setup(guildId, interaction.options.getChannel('channel', true).id);
        break;
      case 'story-end':
        result = await engine.end(guildId);
        break;
      case 'story-reset':
        result = await engine.reset(guildId);
        break;
      case 'story-disable':
        result = await engine.disable(guildId);
        break;
      case 'story-status':
        result = await engine.status(guildId);
        break;
      default:
        return;
    }
    await interaction.reply({ content: result.message, ephemeral: true });
  };

  client.once('clientReady', async () => {
    await engine.load();
    isReady = true;
    console.log(`✅ Bot connecté en tant que ${client.user?.tag} (${options.label})`);
    try {
      if (options.guildCommands) {
        for (const guild of client.guilds.cache.values()) await guild.commands.set(COMMANDS);
      } else {
        await client.application?.commands.set(COMMANDS);
      }
      console.log('✅ Commandes enregistrées');
    } catch (error) {
      console.error("❌ Erreur lors de l'enregistrement des commandes:", error);
    }
  });

  client.on('interactionCreate', async (interaction) => {
    if (!isReady || !interaction.isChatInputCommand()) return;
    try {
      await handleCommand(interaction);
    } catch (error) {
      console.error('❌ Erreur lors du traitement de la commande:', error);
    }
  });

  client.on('messageCreate', async (message) => {
    if (!isReady || message.author.bot || !message.guildId) return;
    try {
      await engine.handleMessage({
        id: message.id,
        guildId: message.guildId,
        channelId: message.channelId,
        authorId: message.author.id,
        content: message.content,
      });
    } catch (error) {
      console.error('❌ Erreur lors du traitement du message:', error);
    }
  });

  const shutdown = async () => {
    await client.destroy();
    await storage.close();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  try {
    await options.login();
  } catch (error) {
    console.error('❌ Erreur de connexion:', error);
    process.exit(1);
  }
}
