// A pretend match for test/browser-harness.js (window.__mmcFake): plays server
// messages into the game's own handlers, about nine updates a second. Nothing
// is sent anywhere. From the console: __fake.start(), then e.g.
//   __fake.hit(7, 45)  __fake.kill(7)  __fake.place(6, 120, 0, 7)  __fake.at(x, y)
// (a hidden tab gets no animation frames: 30 a second from a timer instead)
window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 33);
window.cancelAnimationFrame = (n) => clearTimeout(n);
window.__fake = (() => {
  const ME = 5, F = { errs: [], me: { x: 7000, y: 6300 }, inv: [3, 6, 0], tick: 0, unit: {}, sid: 1000, hp: { 5: 100, 7: 100, 9: 100, 11: 100 } };
  const run = (k, ...a) => { try { window.__fakeGame.h[k].apply(undefined, a); } catch (e) { if (F.errs.length < 20) F.errs.push(k + ': ' + (e && e.stack || e).toString().slice(0, 300)); } };
  F.run = run;
  F.units = [   // sid, name, dx, dy, build, weapon, variant, team, hat, tail
    [5, '21xd', 0, 0, -1, 5, 0, 'MOO', 0, 0], [7, 'enemy', 190, -40, -1, 4, 2, null, 7, 0],
    [9, 'friend', -220, 120, -1, 9, 1, 'MOO', 0, 11], [11, 'archer', 420, 230, -1, 12, 3, null, 53, 0]];
  F.objects = (list) => run('H', list.flat());
  F.place = (item, dx, dy, owner = ME, dir = 0) => { const sid = F.sid++; F.objects([[sid, F.me.x + dx, F.me.y + dy, dir, F.scales[item] || 50, null, item, owner]]); return sid; };
  F.scales = { 3: 50, 4: 50, 5: 52, 6: 49, 7: 52, 8: 52, 9: 52, 10: 45, 11: 47, 12: 47, 13: 65, 14: 110, 15: 50, 16: 45, 17: 43, 18: 43, 19: 45, 20: 45, 21: 100, 22: 45 };
  F.move = () => {
    const mv = [], inf = [];
    for (const u of F.units) { if (u.gone) continue; mv.push(u[0], F.me.x + u[2], F.me.y + u[3], u.dir == null ? (u[0] === ME ? 0 : 314) : u.dir); inf.push(u[0], u[4], u[5], u[6], u[7], u[0] === 5 ? 1 : 0, u[8], u[9], 0, 0); }
    run('a', mv, inf, []);
    if (F.animals.length) run('I', F.animals.flatMap((a) => [a[0], a[1], F.me.x + a[2], F.me.y + a[3], 0, a[4], 0, 0]), []);
    if (F.walk) F.me.x += F.walk;
    F.tick++;
  };
  F.kinds = [[0, 'cow_1', 'Cow', 72, 500], [1, 'pig_1', 'Pig', 72, 500], [2, 'bull_2', 'Bull', 78, 1800], [3, 'wolf_1', 'Wolf', 84, 300], [4, 'chicken_1', 'Quack', 70, 300], [6, 'enemy', 'MOOSTAFA', 50, 18000, true]]
    .map(([id, src, name, scale, health, boss]) => ({ id, src, name, scale, health, boss: !!boss, spriteMlt: boss ? 1.8 : 1 }));
  F.sleep = (ms) => new Promise((r) => { const c = new MessageChannel(), t = performance.now(); c.port1.onmessage = () => (performance.now() - t >= ms ? r() : c.port2.postMessage(0)); c.port2.postMessage(0); });
  F.animals = [[1, 0, -360, -190, 300], [2, 3, 330, -240, 200]];
  F.start = () => {
    if (!window.__fakeGame || !document.getElementById('actionBarItem3')) return 'not ready';
    run('A', { teams: [{ sid: 'MOO', owner: 5 }], animals: F.kinds });
    run('C', ME);
    for (const u of F.units) run('D', ['id' + u[0], u[0], u[1], F.me.x + u[2], F.me.y + u[3], 0, 100, 100, 35, u[0] % 6], u[0] === ME);
    run('3', 'MOO', 1); run('4', [5, '21xd', 9, 'friend']);
    run('V', [5, 9], true); run('V', [0, 3, 6, 10, 15, 17]);
    for (const [k, v] of [['wood', 1200], ['food', 800], ['stone', 640], ['points', 5210], ['kills', 3]]) run('N', k, v, 1);
    run('T', 60, 100, 12); run('S', 3, 2); run('S', 1, 6);
    run('G', [5, '21xd', 5210, 7, 'enemy', 3300, 9, 'friend', 900, 11, 'archer', 120], [], [], [], [], [], []);
    // nature: tree, bush, rock, gold; buildings of all kinds around, three owners
    F.objects([[1, 6700, 6000, 0, 150, 0, null, -1], [2, 7300, 6620, 0, 85, 1, null, -1], [3, 6600, 6560, 0, 90, 2, null, -1], [4, 7420, 6010, 0, 90, 3, null, -1]]);
    [[3, -120, -160, 5], [6, 0, -180, 5], [9, 110, -170, 7], [10, -150, 260, 5], [12, 0, 270, 9], [15, 150, 230, 7], [16, 260, 150, 5], [17, -330, 20, 5], [17, 330, 90, 7], [18, -420, 170, 9], [19, -300, -90, 5], [21, 560, -60, 5], [22, -520, -40, 9]].forEach(([i, x, y, o]) => F.place(i, x, y, o));
    document.getElementById('mainMenu').style.display = 'none'; document.getElementById('menuCardHolder') && (document.getElementById('menuCardHolder').style.display = 'none');
    F.move(); clearInterval(F.timer); F.timer = setInterval(F.move, 111);
    return 'started';
  };
  F.hit = (sid, n) => { F.hp[sid] = Math.max(0, F.hp[sid] - n); const u = F.units.find((x) => x[0] === sid); run('K', ME, 1, 5); run('8', F.me.x + u[2], F.me.y + u[3], n, 1); run('O', sid, F.hp[sid]); };
  F.hurt = (n) => { F.hp[ME] = Math.max(1, F.hp[ME] - n); run('O', ME, F.hp[ME]); };
  F.heal = (n) => { F.hp[ME] = Math.min(100, F.hp[ME] + n); run('8', F.me.x, F.me.y, -n, 1); run('O', ME, F.hp[ME]); };
  F.kill = (sid) => { F.kills = (F.kills || 3) + 1; F.hit(sid, 100); run('N', 'kills', F.kills, 1); const u = F.units.find((x) => x[0] === sid); u.gone = true; run('a', [], [], [sid]); run('E', 'id' + sid); };
  F.chat = (sid, t) => run('6', sid, t);
  F.swing = (sid) => { const u = F.units.find((x) => x[0] === sid); run('K', sid, 0, u[5]); };
  F.set = (o) => { for (const k in o) window.__mmcSet(k, o[k]); };
  F.at = (x, y) => { F.me.x = x; F.me.y = y; };
  return F;
})();
