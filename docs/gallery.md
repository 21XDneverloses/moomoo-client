# Texture pack Gallery

Launcher > Textures > Gallery. Code: `src/gallery.js` (list, downloads, installs),
`src/launcher/gallery-ui.js` (the page), `src/texmain.js` (`mmc:gal`).

Packs come from `src/gallery/` (ship with the client) and from the online list,
`gallery/` on the main branch of moomoo-client-releases. Both have the same files:
`index.json`, `packs/<id>-<version>.zip`, `covers/<id>-<version>.png`. The online
folder doesn't exist until it is published; until then the page says so.

## Adding or updating a pack
1. Make a folder per pack: the textures under the game's names (`hats/hat_7.png`) and a
   `pack.json` with id, name, author, license, about, version (1, 2, 3 ...), date.
2. `python3 scripts/gallery/build.py <folder with all packs> <output folder>`
3. Put the output in `gallery/` of moomoo-client-releases.

Only add packs whose maker allows sharing, and name them. No `world/` textures: trees,
bushes and rocks decide who you can see (the client drops them too).
The bundled packs are made by `scripts/gallery/make-starter.py`.

Tests: `node test/gallery-test.js`, and `test/gallery-app.js` for the real app.
