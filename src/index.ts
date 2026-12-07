import 'dotenv/config';
import { withTokenVault } from '@token-vault/sdk/discord';
import { createClient, runBot } from './bot';
import { StoryStorage } from './storage';

const fail = (message: string): never => {
  console.error(`❌ ${message}`);
  process.exit(1);
};

async function main(): Promise<void> {
  const storage = new StoryStorage(process.env.REDIS_URL ?? 'redis://localhost:6379');
  const client = createClient();
  const vaultUrl = process.env.TOKEN_VAULT_URL?.trim();

  if (!vaultUrl) {
    const token = process.env.DISCORD_TOKEN ?? fail("DISCORD_TOKEN ou TOKEN_VAULT_URL manquant dans les variables d'environnement");
    await runBot(client, storage, { label: 'token Discord', guildCommands: false, login: () => client.login(token) });
    return;
  }

  if (process.env.DISCORD_TOKEN) {
    console.warn('⚠️ DISCORD_TOKEN est ignoré quand TOKEN_VAULT_URL est défini : retirez-le de l’environnement.');
    delete process.env.DISCORD_TOKEN;
  }
  const vault = withTokenVault(client, {
    bot: process.env.VAULT_BOT_ID ?? fail('VAULT_BOT_ID est requis avec Token Vault'),
    baseUrl: vaultUrl,
    allowInsecureHttp: process.env.TOKEN_VAULT_ALLOW_INSECURE_HTTP === 'true',
    onEvent: (event) => {
      if (event.type === 'enrolled') console.log('🔐 Appareil inscrit auprès de Token Vault');
      if (event.type === 'superseded') console.warn('⚠️ Session Token Vault remplacée par une autre : vérifiez que la clé de cet appareil n’a pas été copiée');
      if (event.type === 'frozen') console.error(`❌ Appareil gelé par Token Vault : ${event.message}`);
    },
  });
  const label = vault.tokenVault.device ? 'Token Vault, appareil signé' : 'Token Vault, clé API';
  await runBot(client, storage, { label, guildCommands: true, login: () => client.login() });
}

main().catch((error) => {
  console.error('❌ Erreur fatale:', error instanceof Error ? error.message : error);
  process.exit(1);
});
