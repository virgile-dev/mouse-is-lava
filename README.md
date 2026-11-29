# La souris, c’est de la lave

Un jeu pour apprendre les raccourcis clavier de [Docs](https://github.com/suitenumerique/docs), joué dans le vrai éditeur de Docs (BlockNote 0.57, Mantine 9.8, React 19.3.1, dictionnaire français, mêmes options de tableaux et même menu `/`).

La souris marche, mais chaque clic coûte 5 secondes. Le clavier, lui, est gratuit.

## Ce qu’il y a dedans

- **7 niveaux**, débloqués dans l’ordre : se déplacer, sélectionner, mettre en forme, structurer, réorganiser, commandes (`/`, émojis, tableaux, code), commenter.
- **Étoiles** par niveau : une pour finir, une sans clic de souris, une sous le temps de référence.
- **Défi du jour** : 6 missions tirées au sort à partir de la date, les mêmes pour tout le monde, sans serveur. Seule la première partie du jour compte. Résultat en grille 🟩 🟨 🟥 et série de jours.
- **Classement partagé** (défi du jour, général, par niveau), sur la base de données de l’artifact claude.ai.
- **Badge** image et **lien de défi** (`#defi-<prénom>-<niveau | tout | j<jour>>-<secondes>`) à partager.

Chaque mission vérifie l’état de l’éditeur, pas la méthode : clavier, Markdown, menu `/` ou souris, tout compte, seul le temps change.

## Commandes

```bash
npm install
```

```bash
npm run build
```

`out/souris-lave.html` est une page autonome (environ 1,9 Mo, tout est embarqué) à publier comme artifact claude.ai. Pour que les liens de défi pointent vers la page publiée, passez son adresse au build :

```bash
SHARE_URL=https://claude.ai/artifact/… npm run build
```

```bash
npm test
```

Les tests jouent tous les niveaux et le défi du jour au clavier dans Chromium (Playwright), puis vérifient le classement avec une base simulée.

## Publication et classement

Le classement utilise la capacité `db` de l’artifact, avec ces règles : tout le monde lit, chacun n’écrit que sa ligne, la personne propriétaire peut modérer.

```json
{
  "db": { "rules": [
    { "path": "scores", "read": "view", "write": "owner" },
    { "path": "scores/{self}", "write": "interact" }
  ] },
  "user": {}
}
```

Pour figurer au classement, il faut un accès **Contributeur** à l’artifact. Un accès Lecteur permet seulement de le consulter. Hors de claude.ai (fichier local), le jeu marche sans classement.

## Organisation du code

| Fichier | Rôle |
|---|---|
| `src/levels.ts` | Niveaux et missions : contenu de départ, position du curseur, indice, vérification |
| `src/main.tsx` | Écrans, chrono, pénalités, défi du jour, badges, éditeur BlockNote configuré comme Docs |
| `src/comments.ts` | Fils de commentaires en mémoire pour le niveau « Commenter » |
| `src/leaderboard.tsx` | Lecture et écriture du classement partagé |
| `build.mjs` | Bundle esbuild en une seule page HTML |

## Ce que le jeu a appris sur Docs

- Ouvrir un fil de commentaire ou en créer un demande la souris : BlockNote 0.57 n’ouvre un fil qu’au clic, et Docs ne crée un commentaire que depuis le bouton de la barre d’outils. Le niveau « Commenter » offre ces deux clics.
- Avec le dictionnaire français, `:star` puis `Entrée` insère 🤩, pas ⭐.
- `Ctrl+→` s’arrête avant l’espace sous Linux (comme `⌥+→` sur Mac), après l’espace sous Windows.
