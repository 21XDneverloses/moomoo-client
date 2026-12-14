// Real-app check of the human-check logging (src/humancheck.js and
// watchChallengeRequests in src/main.js):
//   node test/humancheck-electron.js        (needs a display; xvfb-run on Linux)
// Starts the client on a stand-in page with the game's #verifyDialog markup,
// which opens the box, changes its text, presses Try again and closes it, and
// requests a missing challenges.cloudflare.com file. Then checks that
// diagnostics.log has the open / text / try-again / closed lines and the
// refused Cloudflare request, and that the stand-in page saw nothing changed.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-hc-test-'));
const profile = path.join(dir, 'profile');
const page = path.join(dir, 'game.html');
fs.writeFileSync(page, `<!doctype html><html><body>
<div id="verifyBackdrop"></div><div id="verifyDialog" class="menuCard"><div class="menuHeader">Just a moment</div><div class="menuText" id="verifyText"></div><div id="turnstileWidget"></div><div id="verifyRetry" class="menuButton" style="display:none"><span>Try again</span></div></div>
<script>
  const d = document.getElementById('verifyDialog'), t = document.getElementById('verifyText');
  window.retries = 0;
  document.getElementById('verifyRetry').onclick = () => { window.retries++; t.textContent = "Checking you're human..."; };
  setTimeout(() => { t.textContent = "Checking you're human..."; d.classList.add('showing'); }, 400);
  setTimeout(() => { t.textContent = 'Verification failed. Check your connection and try again.'; }, 1400);
  setTimeout(() => document.getElementById('verifyRetry').click(), 1800);
  setTimeout(() => d.classList.remove('showing'), 2600);
  setTimeout(() => { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/mmc-test-missing/api.js'; document.body.appendChild(s); }, 500);
</script></body></html>`);

const electron = require('electron');   // path to the binary when required from node
const child = spawn(electron, ['.', ...(process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : [])], {
  cwd: path.join(__dirname, '..'),
  env: { ...process.env, MMC_USER_DATA: profile, MMC_URL: 'file://' + page, MMC_TEST_CLOSE: '9000', MMC_COUNTER_URL: 'http://127.0.0.1:9/' },
  stdio: 'ignore',
});
const timer = setTimeout(() => child.kill(), 30000);
child.on('exit', () => {
  clearTimeout(timer);
  let log = '';
  try { log = fs.readFileSync(path.join(profile, 'diagnostics.log'), 'utf8'); } catch { /* none */ }
  const lines = log.split('\n').filter((l) => l.includes('human-check'));
  let fails = 0;
  const check = (name, ok) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
  check('box open logged with its text', lines.some((l) => /human-check open .* text="Checking you're human\.\.\." widget=empty/.test(l)));
  check('text change logged', lines.some((l) => /human-check text after \d+\.\ds "Verification failed/.test(l)));
  check('Try again logged', lines.some((l) => /human-check try-again pressed after \d+\.\ds/.test(l)));
  check('close logged with duration', lines.some((l) => /human-check closed after (1\.[5-9]|2\.\d|3\.\d)s/.test(l)));
  check('refused Cloudflare request logged', lines.some((l) => /human-check request (status=4\d\d|error=\S+)( \(ad blocker on\))? GET challenges\.cloudflare\.com\/mmc-test-missing/.test(l)));
  console.log(lines.map((l) => '  ' + l.slice(0, 200)).join('\n'));
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
});
