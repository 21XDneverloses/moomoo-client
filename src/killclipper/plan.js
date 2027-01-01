'use strict';
// Killclipper: turns the settings into what to ask the graphics card for.
const HEIGHTS = { native: 0, 2160: 2160, 1440: 1440, 1080: 1080, 720: 720, 480: 480 };
const even = (v) => Math.max(2, Math.floor(v / 2) * 2);

// Clip size: the game window's own pixels, scaled down to the chosen height (never up).
function clipSize(width, height, res) {
  const max = HEIGHTS[res] === undefined ? 1080 : HEIGHTS[res];
  const k = max && height > max ? max / height : 1;
  return { width: even(width * k), height: even(height * k) };
}
// The game picture's size for clips. A minimized window reports a few pixels, which
// no encoder takes: then the last real size counts, or 1080p before there was one.
const MIN_W = 320, MIN_H = 200;
const gameSize = (now, minimized, last) => (now && !minimized && now.width >= MIN_W && now.height >= MIN_H ? now : last || { width: 1920, height: 1080 });
// 0 = match the game's cap (No Limit: the screen's refresh rate, at least 60).
function clipFps(setting, cap, refresh) {
  const want = Number(setting) > 0 ? Number(setting) : cap > 0 ? cap : Math.max(60, refresh || 60);
  return Math.max(15, Math.min(MAX_FPS, Math.round(want)));
}
const MAX_FPS = 240;
// An even share of the game's frames: every frame, every 2nd, every 3rd... 60 of
// 144 would be an uneven 2-3-2-3 (judder), so it becomes 72. `below`: never more than asked.
function evenFps(fps, cap, below) {
  if (!(cap > 0) || fps >= cap) return cap > 0 ? cap : fps;
  const k = below ? Math.ceil(cap / fps) : Math.round(cap / fps);
  return cap / Math.max(1, k);
}
// What to ask the capture for: a little more than wanted. Asked for exactly the
// game's rate, a frame that comes a hair early is thrown away (measured: up to
// 1 in 5 game frames lost); with room to spare every game frame is taken.
// Clips slower than the game: the capture picks unevenly (measured: 1 to 5 game
// frames apart where 2 was wanted), so it is asked for up to twice the clip's rate
// and the recorder takes the evenly spaced ones (evenPicker).
const grabFps = (fps, cap) => 1.25 * (cap > 0 ? Math.min(cap, fps * 2) : fps * 2);
// Says for each frame time (microseconds) whether it is the one for the next slot.
function evenPicker(fps) {
  const step = 1e6 / fps;
  let next = -Infinity;
  return (ts) => {
    if (ts < next - step / 4) return false;
    next = ts > next + step ? ts + step : next + step;     // after a gap: start again from here
    return true;
  };
}
// Automatic bitrate, Mbps: 8 at 1080p60 in H.265, half as much again in H.264.
// More pixels and more frames need more, but less than in proportion.
function autoMbps(w, h, fps, hevc) {
  const v = 8 * Math.pow(w * h / (1920 * 1080), 0.8) * Math.pow(fps / 60, 0.6) * (hevc ? 1 : 1.5);
  return Math.max(2, Math.min(80, Math.round(v * 2) / 2));
}
// The codec strings to try, best first. The level has to allow the size and rate.
function codecs(pick, w, h, fps) {
  const rate = w * h * fps;
  const hevc = `hvc1.1.6.L${rate <= 133693440 && w * h <= 2228224 ? 123 : rate <= 267386880 ? 153 : rate <= 1069547520 ? 156 : 183}.B0`;
  const mbs = Math.ceil(w / 16) * Math.ceil(h / 16), l = mbs * fps <= 522240 && mbs <= 8704 ? '2a' : mbs * fps <= 983040 && mbs <= 36864 ? '33' : mbs * fps <= 2073600 ? '34' : '3e';
  const avc = ['avc1.6400' + l, 'avc1.4d00' + l];
  return pick === 'h264' ? avc : pick === 'hevc' ? [hevc] : [hevc, ...avc];
}
// Automatic format: which of the tested encoders to use. tests = one per format,
// [{ family: 'hvc1'|'avc1', fps, speed }], speed = frames a second it really made.
// H.265 looks better for the same size, so it wins if it has room to spare at the
// clip's rate; otherwise the format that can do the higher rate, then the faster one.
const FORMAT_ORDER = ['hvc1', 'avc1'], ROOM = 1.5;
function bestFormats(tests) {
  const top = Math.max(0, ...tests.map((t) => t.fps));
  const good = (t) => t.fps >= top && t.speed >= t.fps * ROOM;
  const real = (t) => Math.min(t.fps, t.speed / ROOM);
  return tests.filter((t) => t.speed > 0).sort((a, b) => (good(b) - good(a)) || (good(a)
    ? FORMAT_ORDER.indexOf(a.family) - FORMAT_ORDER.indexOf(b.family) : real(b) - real(a))).map((t) => t.family);
}
// The clip rate a tested encoder can hold with room to spare. Near its limit the
// game itself gets small stutters (RTX 3060: H.265 137-219 a second; 23 late
// frames in 10 s when recording 144, none at 72).
// Above FAST frames a second the test has to be twice as fast as the clip: it runs
// before the game loads the PC, and the same card's result moves a lot (that 3060
// later gave 258, recorded 144 and the game fell below 130 FPS seven times as often).
const FAST = 90, FAST_ROOM = 2;
const roomFps = (fps, cap, speed) => {
  const most = Math.max(Math.min(FAST, speed / ROOM), speed / FAST_ROOM);
  if (!(speed > 0) || fps <= most) return fps;
  return Math.max(30, cap > 0 ? evenFps(most, cap, true) : most);
};
// Rates to fall back to when the encoder can't do the wanted one.
const lowerFps = (fps) => [165, 144, 120, 90, 60, 30].find((f) => f < fps) || 0;

if (typeof module !== 'undefined') module.exports = { clipSize, gameSize, clipFps, evenFps, grabFps, evenPicker, autoMbps, codecs, bestFormats, roomFps, lowerFps, MAX_FPS };
