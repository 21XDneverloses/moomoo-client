// First start only: copy your normal client's settings into the test copy,
// turn Match Replay and Killclipper on, and keep the test copy from updating itself.
const fs = require('fs'), path = require('path');
const data = process.env.MMC_USER_DATA;
const mine = path.join(process.env.APPDATA || '', 'MooMoo Client', 'config.json');
const out = path.join(data, 'config.json');
fs.mkdirSync(data, { recursive: true });
if (!fs.existsSync(out)) {
  let c = {};
  try { c = JSON.parse(fs.readFileSync(mine, 'utf8')); } catch {}
  c.replayOn = true;
  c.killclipper = true;
  c.autoUpdate = false;
  fs.writeFileSync(out, JSON.stringify(c, null, 2));
}
// ...and copies of your newest clips that have match data (10 at most), so there is something to edit. Yours aren't touched.
for (const lib of ['killclipper', 'saved']) {
  const from = path.join(path.dirname(mine), 'clips', lib), to = path.join(data, 'clips', lib);
  if (fs.existsSync(path.join(to, 'index.json'))) continue;
  let list = [];
  try { list = JSON.parse(fs.readFileSync(path.join(from, 'index.json'), 'utf8')).clips.filter((c) => c.match && c.file === path.basename(c.file) && /^[a-z0-9]{8,32}$/.test(c.id)).sort((a, b) => b.at - a.at).slice(0, 10); } catch { continue; }
  fs.mkdirSync(to, { recursive: true });
  const got = [];
  for (const c of list) try { fs.copyFileSync(path.join(from, c.file), path.join(to, c.file)); for (const x of ['.mmr', '.jpg']) try { fs.copyFileSync(path.join(from, c.id + x), path.join(to, c.id + x)); } catch {} got.push(c); } catch {}
  fs.writeFileSync(path.join(to, 'index.json'), JSON.stringify({ version: 1, clips: got }, null, 1));
}
// ...and of your newest replays (10 at most), for the automatic markers.
try {
  const from = path.join(path.dirname(mine), 'replays'), to = path.join(data, 'replays');
  if (!fs.existsSync(to)) {
    const ids = fs.readdirSync(from).filter((f) => /^[a-z0-9]{8,24}\.json$/.test(f)).map((f) => [f.slice(0, -5), fs.statSync(path.join(from, f)).mtimeMs]).sort((a, b) => b[1] - a[1]).slice(0, 10);
    fs.mkdirSync(to, { recursive: true });
    for (const [id] of ids) try { fs.copyFileSync(path.join(from, id + '.mmr'), path.join(to, id + '.mmr')); fs.copyFileSync(path.join(from, id + '.json'), path.join(to, id + '.json')); } catch {}
  }
} catch {}
