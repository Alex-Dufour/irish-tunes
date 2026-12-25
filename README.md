# Mes tunes

Application web installable (PWA) pour iPhone : entretenir un répertoire de musique irlandaise et composer des sets. Pas de serveur : tout est stocké sur le téléphone.

## Installer sur l'iPhone (iOS 18.4 ou plus)
1. Ouvrir l'adresse du site dans Safari, puis « Partager » → « Sur l'écran d'accueil ».
2. Lancer l'application depuis son icône, puis saisir la clé d'API Claude dans « Réglages ».
3. « Bibliothèque » → « Importer le dossier », et choisir le dossier iCloud des partitions.

La clé reste sur le téléphone. Elle n'est ni dans le code ni dans les sauvegardes. Utiliser une clé dédiée, avec un plafond de dépense.

## Où sont les règles
- `src/music.ts` : tonalités, armures, enchaînements courants en session
- `src/srs.ts` : échéances et choix des 3 morceaux du jour
- `src/sets.ts` : sets et remplaçants
- `src/analyze.ts` : prompt et contrôle de l'analyse par IA

## Développer
```bash
npm install
npm run dev
npm test          # règles
npm run e2e       # parcours complet, WebKit au format iPhone, API simulée
```
Pour tester l'extraction réelle, mettre `ANTHROPIC_API_KEY=…` dans `.env.local` (ignoré par git), puis `npm run extract -- partition.pdf`.

Un push sur `main` lance les tests et met le site à jour.
