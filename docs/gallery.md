# Texture pack Gallery

Launcher > Textures > Gallery. Code: `src/gallery.js` (list, downloads, installs),
`src/launcher/gallery-ui.js` (the page), `src/texmain.js` (`mmc:gal`).

Packs come from `src/gallery/` (ship with the client) and from the online list,
`gallery/` on the main branch of moomoo-client-releases. Both have the same files:
`index.json`, `packs/<id>-<version>.zip`, `covers/<id>-<version>.png`. The online
folder is live since 2027-01-02.

## Adding or updating a pack
1. Make a folder per pack: the textures under the game's names (`hats/hat_7.png`) and a
   `pack.json` with id, name, author, license, about, version (1, 2, 3 ...), date.
2. `python3 scripts/gallery/build.py <folder with all packs> <output folder>`
3. Put the output in `gallery/` of moomoo-client-releases.

Only add packs whose maker allows sharing, and name them. No `world/` textures: trees,
bushes and rocks decide who you can see (the client drops them too).
The bundled packs are made by `scripts/gallery/make-starter.py`.

Tests: `node test/gallery-test.js`, and `test/gallery-app.js` for the real app.

## Players' packs
Gallery > Share a pack. Packs go to a small server, `server/gallery/worker.js` (Cloudflare Worker,
free plan: D1 for the list, KV for the files). Nobody sees a pack before the owner approves it
(Share a pack > I check packs > checker code, then the "To check" filter).
No accounts: the client makes a random maker code (`texture-packs/.gallery/me.json`); losing it
means the maker can't update or take down old packs themselves.

Sharing is off until `gallery/index.json` in moomoo-client-releases has
`"players": "https://<server>/"` next to `"v": 1`. Removing it switches sharing off for everyone,
without a client update. `scripts/gallery/build.py` writes a new index.json: put the line back after it.

Setting up the server (once, in `server/gallery/`):
1. `npx wrangler login`
2. `npx wrangler kv namespace create FILES` and `npx wrangler d1 create moomoo-gallery`; put both ids in wrangler.toml
3. `npx wrangler d1 execute moomoo-gallery --remote --file schema.sql`
4. `npx wrangler deploy`, then `npx wrangler secret put ADMIN_KEY` (32 random characters or more: the checker code; never in the repo)
5. Add the `players` line.

Limits: 8 MB a pack, 5 uploads a day per address, 3 waiting per maker, 800 MB in all.
Tests: `test/players-server.js` (the real server code, locally) and `test/players-app.js`.
