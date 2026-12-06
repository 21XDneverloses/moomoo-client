# MooMoo Client

A small desktop app (Mac and Windows) that opens moomoo.io with **uncapped FPS that does not freeze the app**.

## Why the browser froze

The old userscript ran the game loop through a `MessageChannel`. That calls the game again
immediately, thousands of times a second, and never gives the browser a turn to draw
the screen or read your keyboard and mouse. The FPS counter says 16k, but the screen
and the rest of the browser lock up.

This app removes the limit inside the browser engine instead (`--disable-frame-rate-limit`,
`--disable-gpu-vsync`). The game keeps using normal `requestAnimationFrame`, which now
runs as fast as frames can really be drawn, and between every frame the app still gets
its turn for input, networking and painting. You get high real FPS and a responsive window.

## Settings

Open **Client Settings** with Cmd/Ctrl + , (or the gear on the main menu, or the Escape menu in a match).
Everything applies right away, except Render Scaling and Grid, which the game reads when the page
loads: those show a small **Reload** button after you change them.

| Setting | Default | Notes |
|---|---|---|
| Render Scaling | 100 | % of your screen's resolution. Lower = blurrier but faster. Applies after reload |
| Match FPS Cap | 120 | while playing. 120 is a healthy middle (an exact multiple of a 60 Hz screen); No Limit finds your computer's smooth maximum and stays under it |
| Lobby FPS Cap | 60 | main menu and death screen |
| F8 FPS Cap | 60 | F8 switches to it and back |
| Grid | hidden | applies after reload |
| Lighter UI | on | removes animations, shadows, blur and transitions from the menus |
| Show FPS in title bar | on | |
| Network Readout | on | ping, server updates per second, and a red warning when the server stalls (match only) |
| Ad Blocker | on | Brave-style filter lists (EasyList + EasyPrivacy), plus hiding ad boxes |
| Stats Box | off | F3. Draggable box: FPS, cap / pacer, frame time, longest task, mouse moves/s and button held, ping, server updates/s, client / page / GPU process CPU, system CPU, memory, power. Each row has its own switch. Repaints twice a second |

**New in 1.0.11** (each its own setting, all live unless noted):

| Setting | Default | Notes |
|---|---|---|
| Zoom | 100% | presets 67 / 80 / 90 / 100 / 110 / 125 / 150 % or any number 25-300. Cmd/Ctrl + / - / 0 too. Same part of the map is shown at any zoom; reload for the sharpest picture |
| Start With 100 Resources | on | sets the game's own follow-unlock flag (localStorage `moofoll`); the game reports it at spawn |
| Edit HUD Layout | - | Esc menu or Client Settings. Drag / resize (corner or wheel) the Stats box, Network readout and each Keystrokes part; snaps to edges, centre lines and other modules (Alt = free); double-click = put back; Reset All. Saved as fractions of the window, so it holds at any size / zoom |
| Snap While Editing | on | |
| Hide Leaderboard | off | CSS only |
| Dedicated GPU | on | `force_high_performance_gpu` (restart). On Windows Optimus laptops, if it still uses Intel: Settings > System > Display > Graphics > MooMoo Client > High performance |
| Graphics Backend | - | removed in 1.0.12: always Chromium's default (Direct3D 11 on Windows, Metal on macOS); a saved Vulkan / OpenGL choice moves back to Auto |
| Stats box: Graphics Card | on | the GPU and backend in use (also `gpu(...)` in diagnostics.log) |
| SHOP: Transparent Shop, Hide Hat Names, 4-Hat Pages, Click-Through Shop, Lock Aim Over Shop, Middle-Click Unequip | off | from the user's "Invisible Hat Shop v8.4" script, each its own switch. Middle-click presses the game's own Unequip button |

The Escape menu now has Resume / Edit HUD Layout / Game Settings / Client Settings / Quit Match (reloads to the main
menu, confirmed) / Quit to Desktop (confirmed), and Client Settings uses the MooMoo look with section tabs.

Hidden-window UI test: `scripts/ui-test.sh <out-dir> '{"zoom":125}'` (screenshots + result.json; `MMC_UI_FPS_SECS=20` adds an FPS run).

**Visuals** (from the "MooMoo.io Performance + Visuals v3" userscript, `extras/user-perf-visuals-v3.user.js`).
Each one is its own switch and applies live; F1 hides/shows all of them in game.

| Setting | Default | Notes |
|---|---|---|
| HP | % | None / Numbers / %. **Numbers** = exact HP (players and animals), from the user's MERKED.io script (src/gamedata.js): it reads game data by replacing Function.prototype.apply and sends nothing; switch to % if the game lags or freezes. **%** = measured off the screen (no game data): only shapes that are a real bar count, so hats, weapons, spikes and heal numbers are ignored. Reload after switching to or from Numbers |
| Keystrokes: Key Grid, Modifier Keys, Mouse Buttons, FPS / CPS, Scroll Counter, Aim Dial, Input History | on | the user's keystrokes overlay (src/keystrokes.js), each part its own live setting; passive input listeners only. F2 hides / shows it alone; only shown in a match |
| Reload Dots | off | your weapons' reload dots above your bar (game data, same script) |
| Damage Numbers | off | floating damage / heal numbers (game data, same script) |
| HP Label Offset | 18 | px below the bar |
| HP Scan Rate | 3 | scan every N ticks (about 60 ticks a second) |
| River Reflections | on | strength 45%, speed 1x |
| Vignette | 60% | darker screen edges |
| Aim Line | on | short line from your player towards the mouse |
| Autohit Label | on | "Autohit" under your player, red while auto-gather (E) is on |
| Hat Names | on | short names and colours for hats in the store |
| Title | always | main menu title shows "MooMoo Client" |


Measured on an M5 Mac at a fixed 1000 FPS cap: reflections + HP scan cost about 25% FPS.

**Always automatic** (since 1.0.10, no settings): frame pacing, the render-scaling override, and a strict
input-first scheduler:

* *Task turns*: the FPS unlock's empty frames hand the main thread to waiting tasks (network messages, timers)
  once after every drawn frame and at least every 8 ms (4 / 2 ms after a stall), only where the turn will be back
  before the next game frame is due. After a real stall the turns are taken even then, unless the game is already
  at or below the screen's refresh rate (the pacer never goes below the refresh rate either).
* *Clicks and keys first*: when Chromium reports a click or key waiting (isInputPending), the loop yields at once.
* *Mouse batching*: while a button is held over the game and moves arrive faster than frames, the game gets the
  first move after each drawn frame (later levels: also at least 2 / 4 ms apart, never more than 8 ms). The game
  only stores the pointer from a move, so what it sends is unchanged; the position it reads is at most one frame
  older. Clicks, presses, releases, moves without a button and moves over menus are never touched.
* *Strict levels*: raised at once on any task that waited 20 ms+, any long task (> 50 ms), or held moves faster than
  frames; lowered one step after 5 calm seconds.
* *Stall guard*: a fixed Match FPS Cap above the refresh rate (and 120) also backs off when frames pile up.

The Stats box's "Auto" row and the log's `yield=` / `batch=` / `autoWhy=` show what it chose. Old manual values of
Frame Pacing and Render Scaling Override are dropped on update.

**Troubleshooting** (Client Settings → OTHER / TROUBLESHOOTING):

| Setting | Default | Applies | What it does |
|---|---|---|---|
| Plain Mode | off | app restart | plays exactly like the browser: nothing is added to the game page, normal browser frame rate, no ad blocker, no network monitor, no Escape menu. Overrides everything below |
| FPS Unlock | on | app restart | the engine switches that lift the 60 Hz / screen-refresh limit |
| Visuals | on | reload | all VISUALS layers at once |
| Network Monitor | on | live | counts server messages (from outside the page) for the Network Readout and the log |

Each per-second line in `diagnostics.log` also has: `cap` / `pace` (the cap in use and what the pacer allows), `longTasks` / `longMax`
and `longFrame=<ms>@<script source>` (Long Animation Frames), `moves` / `downs` / `keys` / `wheel` / `heldMs` per second,
`batched` (moves not passed to the game), `yields` / `ipYields`, and `yield=<level> batch=<level> autoWhy=stall|longtask|input`, plus `appCores` / `pageCores` / `gpuCores` / `sysCpu` / `appMB` / `freeMB` / `power`.
The `match-start` line lists the caps in use.

Dev stress test (hidden window, its own data folder, never the one you play with):
`MMC_INPUT_SWEEP=1000,2000,16000,100000 scripts/input-test.sh out.json`.

`diagnostics.log` (in the app's data folder) gets an `app-start` and a `match-start` line listing which of these are active,
next to the per-second FPS / server-update lines, so sessions can be compared.

**Escape menu**: during a match, Escape opens RESUME / IN-GAME SETTINGS / CLIENT SETTINGS
(not while you type in chat or have the game's store, clan or chat open). IN-GAME SETTINGS shows the
game's own settings card (native resolution, ping, FPS, grid, camera lock...) over the match.

Other shortcuts: Cmd/Ctrl+R reload, F11 or Ctrl+Cmd+F fullscreen, Cmd/Ctrl+Alt+I dev tools.
On Windows the menu bar is hidden; press Alt to show it.

## Windows 10

Windows 10 (build < 22000) presents frames through an older path, and an uncapped, vsync-off setup with a
flood of mouse input (holding click and dragging with a 1000 Hz mouse) can make it jitter and freeze. So:

* On all Windows: the client no longer forces blocklisted GPU drivers (`ignore-gpu-blocklist`) or zero-copy
  uploads (`enable-zero-copy`); Chromium's own GPU choices are used. macOS keeps them.
* On Windows 10: Match FPS Cap starts at **240** (an existing "No Limit" setting is moved to 240 once; you
  can set it back), and "No Limit" never aims above 500 FPS.
* Everywhere: a burst of mouse input no longer makes "No Limit" lower its rate.

If it still jitters, try in this order: Match FPS Cap 240 or 144 → FPS Unlock off + Restart → Plain Mode.
`diagnostics.log` (in `%APPDATA%\MooMoo Client\`) lists the Windows build, GPU, FPS and input events per second.

## Open server links in the client

Clicking a moomoo.io server link (an Invite link like `https://moomoo.io/#na:CZ`, or one with `?server=...`) can open it in MooMoo Client instead of the browser:

1. Open MooMoo Client once, so your computer learns about its `moomooclient://` links.
2. In your browser, install the Tampermonkey extension, then add the userscript
   `extras/open-in-moomoo-client.user.js` (Tampermonkey: Dashboard, +, paste the file's contents, Save).
3. Click a server link. The first time, the browser asks whether to open MooMoo Client:
   tick **Always allow** and click **Open**.

The client then switches to that server in its single window (a running match is left).
Plain `https://moomoo.io/` links (no server) keep opening in the browser as usual.

## Run from source (Mac or Windows)

Needs Node.js 20 or newer (https://nodejs.org).

```sh
npm install
npm start
```

## Build the app

```sh
npm install
npm run dist:mac   # on a Mac  -> dist/MooMoo Client-1.0.0-arm64.dmg (+ x64 and .zip)
npm run dist:win   # on Windows -> dist/MooMoo Client Setup 1.0.0.exe, portable .exe and .zip
```

The Mac build is not signed with an Apple developer ID. The first time you open it,
right-click the app and choose **Open**, then **Open** again (or System Settings,
Privacy & Security, **Open Anyway**).

On Windows, SmartScreen may say "Windows protected your PC" for the same reason.
Click **More info**, then **Run anyway**.
