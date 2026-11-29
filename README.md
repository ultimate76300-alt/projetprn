# BurnHubs (local)

Agrégateur vidéo style tube — **lancement local sur ton PC** (plus de VPS).

- fond noir / accent bleu + logos
- inscription / connexion (logs dans `logs/auth.log`)
- catégories + filtres à gauche
- catalogue en **scroll infini**

## Windows (rapide)

1. Installe [Node.js LTS](https://nodejs.org)
2. Clone / ouvre ce repo
3. Double-clique `start.bat`

Par défaut il lit les vidéos dans :

`C:\Users\<toi>\Desktop\fichier pornhub`

Puis ouvre : **http://127.0.0.1:3015/**

### Manuellement

```bat
cd projetprn
npm install
set VIDEOS_DIR=%USERPROFILE%\Desktop\fichier pornhub
set SKIP_DEMO=1
npm run seed
npm start
```

## Linux / Mac

```bash
chmod +x start.sh
./start.sh
# ou
VIDEOS_DIR="/chemin/vers/videos" SKIP_DEMO=1 npm run local
```

## Variables utiles

| Variable     | Défaut                         | Rôle                          |
|--------------|--------------------------------|-------------------------------|
| `VIDEOS_DIR` | `./videos`                     | Dossier des fichiers vidéo    |
| `PORT`       | `3015`                         | Port HTTP                     |
| `HOST`       | `127.0.0.1`                    | Interface d’écoute            |
| `SKIP_DEMO`  | `0` (`1` dans `start.bat`)     | Ne pas générer les clips démo |

Formats : `.mp4` `.webm` `.mkv` `.mov`

## Logs

- `logs/auth.log` — register / login / logout
- `logs/access.log` — requêtes HTTP
