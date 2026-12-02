'use strict';

// Auto-update.
//
// Updates come from the public downloads-only repo below (the source repo is
// private, and no key or token is ever built into the app). Nothing here
// touches game traffic: it only fetches the release files.
//
//  - Windows, installed with Setup: electron-updater downloads the new
//    installer in the background (verified by its sha512), then the client
//    shows "Update ready - Restart". It also installs on quit.
//  - Mac: the app isn't signed with an Apple developer ID, so macOS's own
//    updater won't run. Instead the right zip (Apple Silicon / Intel) is
//    downloaded, checked against the sha512 in latest-mac.yml, unpacked, and on
//    "Restart" the old .app is swapped for the new one and relaunched. If the
//    app's folder isn't writable, it shows a Download button instead.
//  - Portable Windows .exe: can't replace itself; shows a Download button.

const { app, net, shell, ipcMain } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

// One place to point the updater at.
const RELEASES_REPO = '21XDneverloses/moomoo-client-releases';
const FEED_URL = process.env.MMC_UPDATE_FEED || `https://github.com/${RELEASES_REPO}/releases/latest/download`;
const RELEASES_PAGE = process.env.MMC_UPDATE_PAGE || `https://github.com/${RELEASES_REPO}/releases/latest`;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;

const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const IS_PORTABLE = IS_WIN && !!process.env.PORTABLE_EXECUTABLE_DIR;

// state: idle | checking | none | downloading | ready | available | error
let state = { state: 'idle', version: app.getVersion() };
let send = () => {};
let log = () => {};
let macReady = null;   // { appPath } of the unpacked new app
let winUpdater = null;
let busy = false;

function setState(s) {
  const prev = state.state;
  state = { version: app.getVersion(), ...s };
  if (state.state !== prev) log(`update ${state.state}${state.latest ? ' ' + state.latest : ''}${state.error ? ' ' + state.error : ''}`);
  send(state);
}

// "1.2.10" > "1.2.9"
function newer(a, b) {
  const pa = String(a).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}

// Minimal reader for electron-builder's latest*.yml (version + files list).
function parseYml(text) {
  const out = { files: [] };
  let cur = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    let m;
    if ((m = line.match(/^version:\s*'?([^']+?)'?$/))) out.version = m[1];
    else if ((m = line.match(/^\s*-\s*url:\s*(.+)$/))) { cur = { url: m[1].trim() }; out.files.push(cur); }
    else if (cur && (m = line.match(/^\s+sha512:\s*(.+)$/))) cur.sha512 = m[1].trim();
    else if (cur && (m = line.match(/^\s+size:\s*(\d+)$/))) cur.size = Number(m[1]);
    else if (/^\S/.test(line)) cur = null;
  }
  return out;
}

async function fetchText(url) {
  const r = await net.fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function download(url, dest, expectSha512, onProgress) {
  const r = await net.fetch(url, { cache: 'no-store' });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const total = Number(r.headers.get('content-length')) || 0;
  const hash = crypto.createHash('sha512');
  const out = fs.createWriteStream(dest);
  let got = 0;
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const buf = Buffer.from(value);
    hash.update(buf);
    got += buf.length;
    if (!out.write(buf)) await new Promise((res) => out.once('drain', res));
    if (total && onProgress) onProgress(got / total);
  }
  await new Promise((res, rej) => out.end((e) => (e ? rej(e) : res())));
  const sha = hash.digest('base64');
  if (expectSha512 && sha !== expectSha512) { fs.rmSync(dest, { force: true }); throw new Error('checksum mismatch'); }
}

// The .app bundle we are running from (Mac).
function currentAppPath() {
  const p = path.resolve(process.execPath, '..', '..', '..');
  return p.endsWith('.app') ? p : null;
}

async function checkMac(manual) {
  const info = parseYml(await fetchText(`${FEED_URL}/latest-mac.yml`));
  if (!info.version || !newer(info.version, app.getVersion())) { setState({ state: 'none', latest: info.version }); return; }
  const arm = process.arch === 'arm64';
  const zip = info.files.find((f) => /\.zip$/i.test(f.url) && (arm ? /arm64/i.test(f.url) : !/arm64/i.test(f.url)));
  const dmg = info.files.find((f) => /\.dmg$/i.test(f.url) && (arm ? /arm64/i.test(f.url) : !/arm64/i.test(f.url)));
  const here = currentAppPath();
  let writable = false;
  try { if (here) { fs.accessSync(path.dirname(here), fs.constants.W_OK); fs.accessSync(here, fs.constants.W_OK); writable = true; } } catch { /* not writable */ }
  if (!zip || !zip.sha512 || !writable || !app.isPackaged) {
    setState({ state: 'available', latest: info.version, url: dmg ? `${FEED_URL}/${dmg.url}` : RELEASES_PAGE });
    return;
  }
  if (macReady && macReady.version === info.version) { setState({ state: 'ready', latest: info.version }); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-update-'));
  try { await fetchUnpack(info, zip, dir); } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
}

async function fetchUnpack(info, zip, dir) {
  const zipPath = path.join(dir, 'update.zip');
  setState({ state: 'downloading', latest: info.version, progress: 0 });
  let lastPct = -1;
  await download(`${FEED_URL}/${zip.url}`, zipPath, zip.sha512, (p) => {
    const pct = Math.floor(p * 100);
    if (pct !== lastPct && pct % 5 === 0) { lastPct = pct; setState({ state: 'downloading', latest: info.version, progress: p }); }
  });
  const unpack = path.join(dir, 'app');
  fs.mkdirSync(unpack);
  execFileSync('/usr/bin/ditto', ['-x', '-k', zipPath, unpack]);
  fs.rmSync(zipPath, { force: true });
  const name = fs.readdirSync(unpack).find((n) => n.endsWith('.app'));
  if (!name) throw new Error('no app in the update');
  macReady = { version: info.version, appPath: path.join(unpack, name), dir };
  setState({ state: 'ready', latest: info.version });
  if (process.env.MMC_UPDATE_TEST_INSTALL) setTimeout(installMac, 500);   // automated test only
}

// Swap the .app and relaunch, after this process has exited.
function installMac() {
  const here = currentAppPath();
  if (!macReady || !here) return;
  const script = [
    'pid="$1"; here="$2"; new="$3"; dir="$4"',
    'while kill -0 "$pid" 2>/dev/null; do sleep 0.2; done',
    'rm -rf "$here.old"',
    'if mv "$here" "$here.old" && /usr/bin/ditto "$new" "$here"; then rm -rf "$here.old"; else rm -rf "$here"; mv "$here.old" "$here"; fi',
    // Our own downloaded copy: clear the "downloaded from the internet" flag so it opens.
    '/usr/bin/xattr -dr com.apple.quarantine "$here" 2>/dev/null',
    'rm -rf "$dir"',
    'open "$here"',
  ].join('\n');
  const child = spawn('/bin/sh', ['-c', script, 'mmc-update', String(process.pid), here, macReady.appPath, macReady.dir], { detached: true, stdio: 'ignore' });
  child.unref();
  app.quit();
}

// Portable .exe: download the new portable exe next to the old one (checked
// against the sha512 in latest-portable.yml), and on Restart delete the old
// exe and start the new one, so only the newest is left in that folder.
let portableReady = null;   // { file, version }
async function checkPortable() {
  const info = parseYml(await fetchText(`${FEED_URL}/latest-portable.yml`));
  if (!info.version || !newer(info.version, app.getVersion())) { setState({ state: 'none', latest: info.version }); return; }
  const f = info.files[0];
  const oldExe = process.env.PORTABLE_EXECUTABLE_FILE;
  if (!f || !f.sha512 || !oldExe) { setState({ state: 'available', latest: info.version, url: RELEASES_PAGE }); return; }
  if (portableReady && portableReady.version === info.version) { setState({ state: 'ready', latest: info.version }); return; }
  const dest = path.join(path.dirname(oldExe), path.basename(f.url));
  const part = dest + '.download';
  setState({ state: 'downloading', latest: info.version, progress: 0 });
  try {
    await download(`${FEED_URL}/${f.url}`, part, f.sha512, (p) => setState({ state: 'downloading', latest: info.version, progress: p }));
    fs.rmSync(dest, { force: true });
    fs.renameSync(part, dest);
  } catch (e) {
    fs.rmSync(part, { force: true });
    // e.g. the folder isn't writable: offer the download instead
    setState({ state: 'available', latest: info.version, url: RELEASES_PAGE });
    return;
  }
  portableReady = { file: dest, version: info.version, old: oldExe };
  setState({ state: 'ready', latest: info.version });
}

function installPortable() {
  if (!portableReady) return;
  const { file, old } = portableReady;
  const cmd = path.join(os.tmpdir(), `mmc-update-${process.pid}.cmd`);
  // Wait until the old exe is no longer in use, delete it, start the new one.
  // (paths are written into the script; a Windows path can't contain a double quote)
  fs.writeFileSync(cmd, [
    '@echo off',
    'chcp 65001 >nul',
    'set n=0',
    ':wait',
    'set /a n+=1',
    'if %n% gtr 120 goto start',
    'ping -n 2 127.0.0.1 >nul',   // wait ~1 s (timeout.exe needs a console)
    `if exist "${old}" del /f /q "${old}" >nul 2>&1`,
    `if exist "${old}" goto wait`,
    ':start',
    `start "" "${file}"`,
    '(goto) 2>nul & del "%~f0"',
  ].join('\r\n'));
  if (path.resolve(old) !== path.resolve(file)) {
    spawn('cmd.exe', ['/d', '/c', cmd], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else {
    spawn(file, [], { detached: true, stdio: 'ignore' }).unref();
  }
  app.quit();
}

function setupWinUpdater() {
  const { autoUpdater } = require('electron-updater');
  autoUpdater.setFeedURL({ provider: 'generic', url: FEED_URL });
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;
  autoUpdater.on('checking-for-update', () => setState({ state: 'checking' }));
  autoUpdater.on('update-not-available', (i) => setState({ state: 'none', latest: i && i.version }));
  autoUpdater.on('update-available', (i) => setState({ state: 'downloading', latest: i && i.version, progress: 0 }));
  autoUpdater.on('download-progress', (p) => setState({ state: 'downloading', latest: state.latest, progress: (p.percent || 0) / 100 }));
  autoUpdater.on('update-downloaded', (i) => setState({ state: 'ready', latest: i && i.version }));
  autoUpdater.on('error', (e) => setState({ state: 'error', error: String((e && e.message) || e).slice(0, 120) }));
  return autoUpdater;
}

async function check(manual) {
  if (busy) return;
  if (state.state === 'ready') { send(state); return; }
  busy = true;
  try {
    if (IS_WIN && !IS_PORTABLE) {
      if (!app.isPackaged) { setState({ state: 'none' }); return; }
      if (!winUpdater) winUpdater = setupWinUpdater();
      await winUpdater.checkForUpdates();
    } else {
      setState({ state: 'checking' });
      if (IS_MAC) await checkMac(manual);
      else if (IS_PORTABLE) await checkPortable();
      else setState({ state: 'none' });
    }
  } catch (e) {
    setState({ state: 'error', error: String((e && e.message) || e).slice(0, 120) });
  } finally {
    busy = false;
  }
}

function install() {
  if (state.state === 'available' && state.url) { shell.openExternal(state.url); return; }
  if (state.state !== 'ready') return;
  if (IS_WIN && winUpdater) {
    // Close everything first so no process of ours is left for the installer.
    const { BrowserWindow } = require('electron');
    for (const w of BrowserWindow.getAllWindows()) { try { w.destroy(); } catch (e) { /* ignore */ } }
    winUpdater.quitAndInstall(true, true);   // silent install, then start the new version
    return;
  }
  if (IS_MAC) installMac();
  else if (IS_PORTABLE) installPortable();
}

// opts: { enabled: () => bool, send: (state) => void, log: (line) => void }
function start(opts) {
  send = opts.send || send;
  log = opts.log || log;
  ipcMain.on('mmc:update-state', (e) => { e.returnValue = state; });
  ipcMain.on('mmc:update-check', () => check(true));
  ipcMain.on('mmc:update-install', () => install());
  const auto = () => { if (opts.enabled()) check(false); };
  setTimeout(auto, Number(process.env.MMC_UPDATE_DELAY) || 8000);
  setInterval(auto, CHECK_EVERY_MS);
}

module.exports = { start, check, newer, parseYml, FEED_URL };
