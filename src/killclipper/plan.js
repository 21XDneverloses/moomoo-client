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
// 0 = match the game's cap (No Limit: the screen's refresh rate, at least 60).
function clipFps(setting, cap, refresh) {
  const want = Number(setting) > 0 ? Number(setting) : cap > 0 ? cap : Math.max(60, refresh || 60);
  return Math.max(15, Math.min(MAX_FPS, Math.round(want)));
}
const MAX_FPS = 240;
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
// Rates to fall back to when the encoder can't do the wanted one.
const lowerFps = (fps) => [165, 144, 120, 90, 60, 30].find((f) => f < fps) || 0;

if (typeof module !== 'undefined') module.exports = { clipSize, clipFps, autoMbps, codecs, lowerFps, MAX_FPS };
