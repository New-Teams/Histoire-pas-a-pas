# Histoire pas a pas bot


A modern Discord bot built with TypeScript for scalable and maintainable bot development.
## Features
- 🤖 Discord.js v14 framework
- 📘 TypeScript for type safety
- ⚡ Slash commands support
- 🛠️ Development tools configured
- 🔧 Environment configuration

## Prerequisites
- Node.js (version 18 or higher)
- npm or yarn
- Discord Bot Token (mode `token`) ou clé API Token Vault (mode `vault`)
- Redis

## Installation
Clone this repository and install dependencies:
```bash
git clone https://github.com/Under-scape/discordbot-ts-template
cd discordbot-ts-template
npm install
```

## Configuration

Le bot fonctionne dans l'un des deux modes suivants, choisi par `BOT_MODE` :

| Mode | Valeur | Secret détenu par le bot | Réception des messages | Commandes |
|---|---|---|---|---|
| Token direct | `token` | Token Discord (`DISCORD_TOKEN`) | Gateway Discord (temps réel) | Slash commands `/story-*` |
| Token Vault | `vault` | Clé API Token Vault uniquement | Polling REST via Token Vault | Commandes texte `!story-*` |

Sans `BOT_MODE`, le mode `vault` est utilisé si `VAULT_API_KEY` est défini, sinon `token`.

Copiez `.env.example` en `.env` puis renseignez les variables du mode choisi.

### Mode `token`

```env
BOT_MODE=token
DISCORD_TOKEN=your_bot_token_here
REDIS_URL=redis://localhost:6379
```

Fonctionnement identique à la version historique : Gateway, slash commands `/story-setup`, `/story-end`, `/story-reset`, `/story-disable` (administrateurs) et `/story-status`.

### Mode `vault`

Le bot ne possède **aucun token Discord** : il passe par [Token Vault](https://github.com/RedSavant/TokenVault) avec une clé API `tvk_...`.

```env
BOT_MODE=vault
TOKEN_VAULT_URL=https://vault.example.com
VAULT_API_KEY=tvk_...
VAULT_BOT_ID=histoire
STORY_CHANNEL_IDS=123456789012345678,223456789012345678
STORY_ADMIN_IDS=234567890123456789
VAULT_POLL_INTERVAL_MS=2000
REDIS_URL=redis://localhost:6379
```

| Variable | Description |
|---|---|
| `TOKEN_VAULT_URL` | URL de l'API client Token Vault (HTTPS obligatoire hors `localhost`) |
| `VAULT_API_KEY` | Clé API Token Vault |
| `VAULT_BOT_ID` | Identifiant du bot dans Token Vault |
| `STORY_CHANNEL_IDS` | Salons surveillés, séparés par des virgules |
| `STORY_ADMIN_IDS` | IDs des utilisateurs autorisés à utiliser les commandes d'administration |
| `VAULT_POLL_INTERVAL_MS` | Intervalle de polling (défaut `2000`, minimum `500`) |
| `TOKEN_VAULT_ALLOW_INSECURE_HTTP` | `true` pour autoriser HTTP vers un vault sur un réseau privé de confiance |

Commandes, à taper dans un salon surveillé :

| Commande | Accès |
|---|---|
| `!story-setup` ou `!story-setup #salon` | Admins |
| `!story-end` | Admins |
| `!story-reset` | Admins |
| `!story-disable` | Admins |
| `!story-status` | Tout le monde |

Côté Token Vault, enregistrez le bot puis créez une clé limitée à ses salons :

```bash
curl -X POST $U/bots -H "$A" -H "$J" -d '{"id":"histoire","name":"Histoire pas à pas","token":"<token>"}'
curl -X POST $U/keys -H "$A" -H "$J" -d '{
  "name": "histoire-pas-a-pas",
  "rate_limit_per_minute": 300,
  "grants": [{
    "bot": "histoire",
    "permissions": ["messages:send", "messages:read", "messages:manage", "messages:react", "channels:read"],
    "guild_ids": ["<guild_id>"],
    "channel_ids": ["<story_channel_id>"]
  }]
}'
```

- Chaque salon surveillé coûte une requête par intervalle de polling (30/min à 2 s) : ajustez `rate_limit_per_minute` au nombre de salons.
- L'intent privilégié **Message Content** doit être activé pour l'application Discord, sinon le contenu des messages lus par REST est vide.
- Le dernier message traité par salon est conservé dans Redis : les messages antérieurs au premier démarrage sont ignorés et aucun message n'est traité deux fois après un redémarrage.

### SDK Token Vault

Le SDK `@token-vault/sdk` n'est pas publié sur npm : il est fourni sous forme d'archive dans `vendor/token-vault-sdk-0.1.0.tgz` et référencé par `package.json` (`file:vendor/...`). Pour le mettre à jour :

```bash
cd TokenVault/packages/sdk-js && pnpm build && npm pack
cp token-vault-sdk-*.tgz ../../../Histoire-pas-a-pas/vendor/
cd ../../../Histoire-pas-a-pas && npm install
```

## Available Scripts
### Development
```bash
npm run start
```
Start the bot.

### Build
```bash
npm run build
```
Compile TypeScript to JavaScript for production.

### Production
```bash
npm run start
```
Start the production bot (requires build first).

### Deploy Commands
```bash
npm run register
```
Deploy slash commands to Discord.

## Getting Started
1. Install dependencies: `npm install`
2. Configure your `.env` file with bot credentials
3. For start `npm run start`

## Scripts Workflow
For development:
```bash
npm run start
```
For production:
```bash
npm run start
```

## Docker Production Deployment

### Build and Deploy
Build the Docker image and run the container:
```bash
docker buildx build -t discord-bot . && docker run -d --restart unless-stopped --name discord-bot discord-bot
```

### Container Management

**Stop the container:**
```bash
docker stop discord-bot
```

**Start the container (after stop):**
```bash
docker start discord-bot
```

**View container logs:**
```bash
docker logs -f discord-bot
```

**Remove the container:**
```bash
docker rm discord-bot
```

### Complete Rebuild
Stop, remove, rebuild and redeploy:
```bash
docker stop discord-bot && docker rm discord-bot && docker buildx build -t discord-bot . && docker run -d --restart unless-stopped --name discord-bot discord-bot
```

---
**Note**: This template is based on community best practices and has been customized for Discord bot development.
