import 'dotenv/config';
import { runGatewayMode } from './modes/gateway';
import { runVaultMode } from './modes/vault';
import { StoryStorage } from './storage';

type BotMode = 'token' | 'vault';

const fail = (message: string): never => {
  console.error(`❌ ${message}`);
  process.exit(1);
};

const list = (value: string | undefined) =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v.length > 0);

const resolveMode = (): BotMode => {
  const raw = process.env.BOT_MODE?.trim().toLowerCase();
  if (!raw) return process.env.VAULT_API_KEY ? 'vault' : 'token';
  if (raw === 'token' || raw === 'vault') return raw;
  return fail(`BOT_MODE invalide : "${raw}" (valeurs acceptées : token, vault)`);
};

async function main(): Promise<void> {
  const mode = resolveMode();
  const storage = new StoryStorage(process.env.REDIS_URL ?? 'redis://localhost:6379');

  if (mode === 'token') {
    const token = process.env.DISCORD_TOKEN ?? fail("DISCORD_TOKEN manquant dans les variables d'environnement");
    await runGatewayMode(token, storage);
    return;
  }

  if (process.env.DISCORD_TOKEN) {
    console.warn('⚠️ DISCORD_TOKEN est défini mais ignoré en mode vault : retirez-le de l’environnement.');
  }
  const channelIds = list(process.env.STORY_CHANNEL_IDS);
  if (channelIds.length === 0) fail('STORY_CHANNEL_IDS est requis en mode vault');
  if (channelIds.some((id) => !/^\d{17,20}$/.test(id))) fail('STORY_CHANNEL_IDS doit contenir des IDs Discord séparés par des virgules');
  const pollIntervalMs = Number(process.env.VAULT_POLL_INTERVAL_MS ?? 2000);
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 500) fail('VAULT_POLL_INTERVAL_MS doit être un entier ≥ 500');

  await runVaultMode(
    {
      apiKey: process.env.VAULT_API_KEY ?? fail('VAULT_API_KEY est requis en mode vault'),
      baseUrl: process.env.TOKEN_VAULT_URL ?? fail('TOKEN_VAULT_URL est requis en mode vault'),
      botId: process.env.VAULT_BOT_ID ?? fail('VAULT_BOT_ID est requis en mode vault'),
      channelIds,
      adminIds: list(process.env.STORY_ADMIN_IDS),
      pollIntervalMs,
      allowInsecureHttp: process.env.TOKEN_VAULT_ALLOW_INSECURE_HTTP === 'true',
    },
    storage,
  );
}

main().catch((error) => {
  console.error('❌ Erreur fatale:', error instanceof Error ? error.message : error);
  process.exit(1);
});
