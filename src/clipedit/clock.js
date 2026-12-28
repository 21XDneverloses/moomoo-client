'use strict';
// The stage's own clock. The overlay mods ask the page for the time; here it is
// the time in the clip, so a frame looks the same however long it took to draw.
(function () {
  let now = 1e6;
  const wall = Date.now() - now;
  performance.now = () => now;
  Date.now = () => Math.round(wall + now);
  window.stageClock = { get now() { return now; }, set(v) { now = v; } };
  // the mods are written as Node modules: each one is picked up by keep.js after its script
  window.module = { exports: null };
  window.stageMods = {};
})();
