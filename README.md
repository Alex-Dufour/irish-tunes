# Mes tunes

Application web installable (PWA) pour iPhone : entretenir un répertoire de musique irlandaise et composer des sets. Pas de serveur : tout est stocké sur le téléphone.

Installation et utilisation : voir le [mode d'emploi](MODE-D-EMPLOI.md).

Le tri des morceaux (titre, type, tonalité) passe par l'app Claude de l'utilisateur, avec son abonnement : l'application prépare un PDF et une consigne, puis lit la réponse collée. Aucune clé d'API, aucun appel réseau.

## Où sont les règles
- `src/music.ts` : tonalités, armures, enchaînements courants en session
- `src/srs.ts` : échéances et choix des 3 morceaux du jour
- `src/sets.ts` : sets et remplaçants
- `src/analyze.ts` : consigne donnée à Claude, lecture et contrôle de sa réponse
- `src/batch.ts`, `src/pdf.ts` : préparation des lots

## Développer
```bash
npm install
npm run dev
npm test          # règles
npm run e2e       # parcours complet, WebKit au format iPhone, réponses de Claude simulées
```
Un push sur `main` lance les tests et met le site à jour.
