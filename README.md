# agent-IA

Chat web qui répond aux questions sur la formation « Vends tes produits digitaux ».

- `prompt-agent.md` : ce que l'agent sait et comment il répond. C'est le fichier à modifier.
- `public/` : la page de chat.
- `src/worker.js` : le serveur (Cloudflare Pages + Workers AI).

`npm test` lance les tests, `npm run build` prépare `dist/`.
Après une modification, il faut republier `dist/` sur Cloudflare Pages.
