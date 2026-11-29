# BurnHubs

Agrégateur vidéo style tube (fond noir, accent bleu), avec:

- inscription / connexion (sessions + logs VPS dans `logs/auth.log`)
- catégories + filtres à gauche
- catalogue en **scroll infini** (pas de pages 1-2-3)
- lecture vidéo + suggestions

## URL

`http://85.121.5.206/burnhubs/`

## Stack

- Node.js + Express
- SQLite (`data/burnhubs.db`)
- PM2 process `burnhubs` (port `3015`)
- Nginx location `/burnhubs/`

## Déployer / mettre à jour

Les autres projets (`phantom`, `chatterie`, …) ne sont **pas** touchés.

```bash
# sur le VPS
cd /var/www/burnhubs
npm install --omit=dev
node scripts/seed.js   # catégories + démos; importe aussi les fichiers déjà dans videos/
pm2 startOrReload ecosystem.config.js
```

## Ajouter tes vidéos

Copie ton dossier Windows `fichier pornhub` vers le VPS:

```bash
scp -r "/chemin/vers/fichier pornhub/"* root@85.121.5.206:/var/www/burnhubs/videos/
ssh root@85.121.5.206 'cd /var/www/burnhubs && node scripts/seed.js'
```

Formats: `.mp4`, `.webm`, `.mkv`, `.mov`

## Logs auth

`/var/www/burnhubs/logs/auth.log` — register / login / logout / échecs  
`/var/www/burnhubs/logs/access.log` — requêtes HTTP
