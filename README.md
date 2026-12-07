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
- Un token Discord, ou un accès [Token Vault](https://github.com/RedSavant/TokenVault)
- Redis

## Installation
Clone this repository and install dependencies:
```bash
git clone https://github.com/Under-scape/discordbot-ts-template
cd discordbot-ts-template
npm install
```

## Configuration

Le bot est un bot discord.js classique : Gateway temps réel, slash commands `/story-setup`, `/story-end`, `/story-reset`, `/story-disable` (administrateurs) et `/story-status`. Seule la façon de se connecter à Discord change.

Copiez `.env.example` en `.env`.

### Avec un token Discord

```env
DISCORD_TOKEN=your_bot_token_here
REDIS_URL=redis://localhost:6379
```

### Avec Token Vault (recommandé)

Le bot ne détient **aucun token Discord**. discord.js parle à la façade Discord de [Token Vault](https://github.com/RedSavant/TokenVault), qui garde le token chiffré et relaie Gateway et REST en ne laissant passer que ce que la clé autorise.

```env
TOKEN_VAULT_URL=https://vault.example.com
VAULT_BOT_ID=histoire
VAULT_ENROLL=tve_...
REDIS_URL=redis://localhost:6379
```

Au premier démarrage, le bot génère une clé Ed25519, s'inscrit avec le code `VAULT_ENROLL` (à usage unique) et enregistre sa clé dans `VAULT_DEVICE_FILE` (défaut `.token-vault/device.json`). Ensuite le code n'est plus nécessaire : le bot ouvre des sessions de 5 minutes renouvelées automatiquement et signe chaque requête. Si la clé est copiée et utilisée ailleurs, Token Vault coupe la session concurrente, alerte et gèle l'appareil.

| Variable | Rôle |
|---|---|
| `TOKEN_VAULT_URL` | URL de Token Vault (HTTPS obligatoire hors `localhost`) ; si elle est définie, `DISCORD_TOKEN` est ignoré |
| `VAULT_BOT_ID` | Identifiant du bot dans Token Vault |
| `VAULT_ENROLL` | Code d'inscription `tve_...` (premier démarrage seulement) |
| `VAULT_DEVICE_FILE` | Fichier de la clé de l'appareil, à placer sur un volume persistant |
| `VAULT_API_KEY` | Alternative sans appareil : clé API `tvk_...` (moins protégée) |
| `TOKEN_VAULT_ALLOW_INSECURE_HTTP` | `true` pour autoriser HTTP vers un vault sur un réseau privé de confiance (par exemple `http://api:8080`) |

Côté Token Vault :

```bash
curl -X POST $U/bots -H "$A" -H "$J" -d '{"id":"histoire","name":"Histoire pas à pas","token":"<token>"}'
curl -X PATCH $U/bots/histoire -H "$A" -H "$J" -d '{"gateway_enabled":true,"gateway_intents":33281}'
curl -X POST $U/keys -H "$A" -H "$J" -d '{
  "name": "histoire-pas-a-pas",
  "auth_mode": "device",
  "grants": [{
    "bot": "histoire",
    "permissions": ["gateway:connect", "interactions:respond", "commands:manage", "messages:read", "messages:send", "messages:manage", "messages:react", "channels:read"],
    "guild_ids": ["<guild_id>"],
    "constraints": { "allowed_emojis": ["✅"] }
  }]
}'
```

La réponse contient `enrollment_code` : c'est la valeur de `VAULT_ENROLL`. Les slash commands sont enregistrées par guilde, ce qui ne demande pas l'accès à toutes les guildes du bot. L'intent privilégié **Message Content** doit être activé pour l'application Discord.

### Docker

```bash
docker run -d --name histoire --network token-vault-bots \
  -e TOKEN_VAULT_URL=http://api:8080 -e TOKEN_VAULT_ALLOW_INSECURE_HTTP=true \
  -e VAULT_BOT_ID=histoire -e VAULT_ENROLL=tve_... -e REDIS_URL=redis://redis:6379 \
  -v histoire-vault:/app/.token-vault histoire
```

Le volume `histoire-vault` conserve la clé de l'appareil entre les redéploiements.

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
