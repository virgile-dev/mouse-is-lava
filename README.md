# La souris, c’est de la lave

[English version](README.en.md)

Un jeu pour apprendre les raccourcis clavier de [Docs](https://github.com/suitenumerique/docs), joué dans le vrai éditeur de Docs (BlockNote 0.57, Mantine 9.8, React 19.3.1, dictionnaire français ou anglais, mêmes options de tableaux et même menu `/`).

La souris marche, mais chaque clic coûte 5 secondes. Le clavier, lui, est gratuit.

## Ce qu’il y a dedans

- **Deux parcours**, ouverts dès le départ, avec leurs niveaux débloqués dans l’ordre :
  - **Raccourcis génériques** (4 niveaux) : les raccourcis qui marchent dans presque tous les éditeurs (se déplacer, sélectionner, mettre en forme, corriger) ;
  - **Raccourcis dans Docs** (3 niveaux) : ceux propres à Docs et à BlockNote (structurer, blocs, commandes `/` et émojis).
- **Étoiles** par niveau : une pour finir, une sans clic de souris, une sous le temps de référence.
- **Défi aléatoire** : une mission tirée au sort dans chaque niveau, à chaque partie. Missions plus faciles sur les niveaux pas encore joués, plus difficiles sur ceux réussis à 3 étoiles. Résultat en grille 🟩 🟨 🟥 et record personnel.
- **Classement partagé**, proposé après le premier niveau : pseudo facultatif, e-mail facultatif pour recevoir les lots (jamais affiché), départage par niveaux terminés puis temps total. On peut le rejoindre, modifier son profil ou le quitter depuis l’accueil. Il ne marche que sur la page publiée (et `localhost`) ; ouvert en fichier local, le jeu garde ses scores dans le navigateur.
- **Statistiques anonymes** avec PostHog (projet 251482, hébergé en Europe) : pages vues, parties commencées, terminées ou abandonnées (niveau, temps, clics, étoiles), classement, partages. Sans cookie ni stockage dans le navigateur, sans enregistrement de session ; le pseudo des liens de défi (après `#`) est retiré des adresses. Actif seulement sur une page en `https` hors `localhost`, donc jamais pendant les tests.
- **En français et en anglais** : la langue du navigateur choisit (français pour tout `fr-*`, anglais sinon), le lien « English / Français » de l’en-tête la change et s’en souvient, `?lang=fr` ou `?lang=en` la force. Chaque événement PostHog porte la langue (`lang`).
- **Badge** image et **lien de défi** (`#defi-<prénom>-<niveau | tout>-<secondes>`) à partager. Le format du lien est le même dans les deux langues.

Chaque mission vérifie l’état de l’éditeur, pas la méthode : clavier, Markdown, menu `/` ou souris, tout compte, seul le temps change.

## Commandes

```bash
npm install
```

```bash
npm run build
```

`out/site/index.html` est la page publiée sur GitHub Pages : le workflow `.github/workflows/pages.yml` la construit et la publie à chaque push sur `main` (une seule fois : Settings → Pages → Source « GitHub Actions »).

`out/souris-lave.html` est la même page autonome (environ 2,5 Mo, tout est embarqué, polices comprises) à publier comme artifact claude.ai. Pour que les liens de défi pointent vers la page publiée, passez son adresse au build :

```bash
SHARE_URL=https://claude.ai/artifact/… npm run build
```

```bash
npm test
```

Les tests jouent tous les niveaux et le défi aléatoire au clavier dans Chromium (Playwright), en français puis en anglais. Il faut Node 20 ou plus.

```bash
node tests/leaderboard.cjs
```

Teste le classement contre la vraie fonction et le vrai document Grist (sert `out/site` sur `localhost:8000`) : premier niveau, inscription, classement, départ. Le test supprime ses lignes en partant.

## Organisation du code

| Fichier | Rôle |
|---|---|
| `src/levels.ts` | Niveaux et missions : contenu de départ, position du curseur, indice, vérification |
| `src/i18n.ts` | Langue de la page (français ou anglais) et `t(fr, en)`, qui choisit le texte |
| `src/main.tsx` | Écrans, chrono, pénalités, défi aléatoire, badges, éditeur BlockNote configuré comme Docs |
| `src/analytics.ts` | Statistiques anonymes PostHog : réglages et liste des événements |
| `src/leaderboard.tsx` | Classement partagé : proposition après le premier niveau, formulaire, tableau, appels à l’API |
| `api/` | API du classement : fonction Scaleway entre le jeu et Grist, qui garde la clé Grist (voir `api/README.md`) |
| `src/comments.ts` | Fils de commentaires en mémoire, gardés pour le niveau « Commenter », retiré pour l’instant |
| `build.mjs` | Bundle esbuild en une seule page HTML |

## Ce que le jeu a appris sur Docs

- Ouvrir un fil de commentaire ou en créer un demande la souris : BlockNote 0.57 n’ouvre un fil qu’au clic, et Docs ne crée un commentaire que depuis le bouton de la barre d’outils. Le niveau « Commenter » offrait ces deux clics.
- Avec le dictionnaire français, `:star` puis `Entrée` insère 🤩, pas ⭐.
- `Ctrl+→` s’arrête avant l’espace sous Linux (comme `⌥+→` sur Mac), après l’espace sous Windows.
