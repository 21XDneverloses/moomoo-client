'use strict';

// Game-script patches. The game's script is rewritten as it loads (main.js
// hands it to this file); each patch looks for specific code and, if it is not
// found (the game was updated), changes nothing and the client keeps working
// normally. Since 1.0.56 every hook is put in whatever the settings are, and
// each one asks a live switch, so turning a feature on or off never needs a
// reload or restart (only Direct to Screen, which changes how the game's
// canvas is made, applies at the next page load).
//
//  native  Render Scaling / Zoom live: window.__mmcNative(on) runs the game's
//          own resolution function again (it re-reads devicePixelRatio).
//  grid    the grid switch (hideGrid) live, through the game's own flag.
//
//  hp      "Labels in the game's canvas": the HP labels (%, or numbers) are
//          drawn inside the game's own frame with its own text renderer, right
//          after it fills a health bar. Players and mobs / animals share one
//          bar loop; bosses have their own big bar at the top (applied.boss).
//  fx      "Reload dots and damage numbers in the game's canvas": your weapon
//          reload dots (drawn with the game's own circle drawing, beside your
//          bar) and the floating damage numbers (drawn with its text renderer
//          after its own floating text), from the numbers the client reads.
//  skip    "Skip redraws when idle": the game's loop skips drawing a frame
//          while nothing has changed (no input, no server message for 300 ms),
//          at most 100 ms in a row. Time is not lost (the game's clock only
//          moves when it draws).
//  smooth  "Smooth over server pauses": other players and mobs are moved
//          between server updates over 260 ms instead of 170 ms, and keep
//          gliding up to 1.5x as long before stopping, so a late server update
//          is a glide and not a freeze-and-jump. You are not delayed.
//  names   Focus Mode: before the game draws a player's (or animal's) name
//          it asks window.__mmcNameAs(player, isMe) (focus.js): undefined =
//          draw as usual, '' = draw no name / clan tag / crown / icon, any
//          other text = draw that instead of the name, without the clan tag.
//          Chat bubbles: window.__mmcHideChat(player, isMe) true = not drawn
//          (the message still times out as usual). Health bars are not
//          touched. Applied with the canvas labels (hp / fx).
//  spin    Structure Animation Speed (1.0.26): the game turns windmills and
//          spinning spikes by their turnSpeed each frame
//          (this.turnSpeed&&(this.dir+=this.turnSpeed*dt)); this multiplies
//          that by window.__mmcSpin(object) (1 = as the game does it). Only
//          the picture turns: the server has no turning for these and
//          collisions don't use it. Applied with the canvas labels (hp / fx).
//  world   Hitboxes / Ownership Rings / Turret Reload (1.0.26): right after
//          the game has drawn the world and the health bars (just before its
//          floating text), it calls window.__mmcWorldDraw(ctx, camX, camY,
//          players, animals, objectLayers) (hudmods.js), so those are drawn
//          in its own canvas with its own camera and positions. Only draws.
//          Applied with the canvas labels (hp / fx).
//  chatColor  Custom Chat Colours (1.0.37): the game draws a chat bubble's
//          text with renderer.text(player.chatMessage, x, y, size, options);
//          that one call asks window.__mmcChatText(renderer, player) for the
//          renderer to use, and the client's (hudmods.js) only changes the
//          text colour by who said it. Off = the game's own renderer, as is.
//          Applied with the canvas labels (hp / fx); only if that call is
//          found exactly once.
//  nameColor  Custom Name Colours (1.0.39): the game draws a player's name
//          as one part of a label, T(player.name||"", size, colour), with
//          white (or the clan colour). That colour asks
//          window.__mmcNameColor(player) first (hudmods.js): undefined = the
//          game's own colour. Only the name part; the clan tag, crown and
//          health bar are drawn as the game does. Applied with the canvas
//          labels (hp / fx); only if the name call is found exactly once.
//  bars    Health Bar Size (1.0.39): the game draws each player's / mob's
//          health bar with two ctx.fillRoundRect calls (the dark box, then
//          the green / red fill). Both become
//          window.__mmcBarRR(ctx, unit, config, 0 = box | 1 = fill, ...the
//          same arguments), which (hudmods.js) draws them as the game would,
//          or longer / thicker / upright when the Health Bar Size card is on.
//          Only changes where the bar is drawn. Applied with the canvas
//          labels (hp / fx); both calls or neither.
//  clean   Clean video (1.0.70): just before names, health bars and the
//          client's own drawings, the game calls window.__mmcClean(renderer)
//          (killclipper/clean.js), which copies the picture for the clip
//          editor. Only reads; does nothing unless Killclipper records.
//  light   Lighting (1.0.71, lighting.js): the game's fixed night tint asks
//          window.__mmcNightTint() for its colour (null = the game's own), and
//          right after it the game calls window.__mmcLight(renderer, players,
//          camX, camY, width, height), which draws day and night, glows and
//          weather under the names and health bars. Both or neither.
//  effects Kill, swing, break and place effects (1.0.71): at the same spot,
//          just before the clean copy, the game calls
//          window.__mmcEffects(ctx, camX, camY, players) (effects.js). Before
//          the copy, so clips keep the effects whatever mods are picked. Only
//          draws.
//  tex     Texture Packs (1.0.48): images, world sprites and building
//          sprites ask window.__mmcTex* (texpage.js) first, see texpatch.js.
//          Applied whenever the script is patched (Plain Mode off); does
//          nothing until a pack replaces something.
//  motion  Motion Blur (1.0.31, its own setting, default off; live since
//          1.0.56): the MoomooVisuals per-sprite blur in the game's own
//          WebGL renderer, see motionblur.js. Only changes how sprites are
//          drawn. All of the renderer changes or none.
//
// These change the game's code. The game checks its own functions and reports
// changes to its server, which can then stop sending you updates (freeze).
// That is why every one is an off-by-default setting, and nothing here
// pretends to be unmodified.

const BAR_FILL = /(\w+)\.fillRoundRect\((\w+)\.x-(\w+)-(\w+)\.healthBarWidth,\2\.y-(\w+)\+\2\.scale\+\4\.nameY\+\4\.healthBarPad,\4\.healthBarWidth\*2\*\(\2\.health\/\2\.maxHealth\),17-\4\.healthBarPad\*2,7\)/g;
const TEXT_API = /(\w+)\.text\(\w+\.chatMessage,/;
// The boss bar: function X(ctx, boss, width, outline, boxes, renderer) {... ctx.fillRoundRect(left, top, max(0, w * (boss.health / boss.maxHealth)), 18, 9)}
const BOSS_FILL = /function \w+\((\w+),(\w+),\w+,\w+,\w+,(\w+)\)\{[^]{0,1400}?\1\.fillRoundRect\((\w+),(\w+),Math\.max\(0,(\w+)\*\(\2\.health\/\2\.maxHealth\)\),18,9\)/g;
const LOOP = /function (\w+)\(\)\{(\w+)=Date\.now\(\),(\w+)=\2-(\w+),\4=\2,(\w+)\(\),(\w+)\(\),requestAnimFrame\(\1\)\}/g;
const CIRCLE = /function (\w+)\(\w+,\w+,\w+,(\w+),\w+,\w+\)\{if\(\2=\2\|\|(\w+),\2===\3\)\{\3\.circle\(/;
const FLOAT_UPDATE = /(\w+)\.update\((\w+),(\w+),(\w+),(\w+)\);for\(var \w+=0;\w+<\w+\.length;\+\+\w+\)if\(\w+=\w+\[\w+\],\w+\.visible&&\w+\.chatCountdown>0\)/;
// const d = ...; if (d.text != "" || (p.name || "") != "") { ...draw name... }  (y = you)
const NAMES = /(\w+)==(\w+)&&\w+\(\)\?null:\1\.clan\);if\((\w+)\.text!=""\|\|\(\1\.name\|\|""\)!=""\)/g;
// window.onblur=function(){F=!1} ... function X(...){F&&(list.addProjectile(...
// The game drops every new projectile the server sends while its window is
// not focused (another app clicked). `shots` lets them through while
// window.__mmcKeepShots is true. Nothing is sent; the game's own blur/focus
// handlers are left exactly as they are.
const BLUR_FLAG = /window\.onblur=function\(\)\{(\w+)=!1\}/g;
// the ground fill at the top of the draw loop (Map Colours)
const MAP_GROUND = /([\w$]+)\.snowBiomeTop-([\w$]+)<=0&&\1\.mapScale-\1\.snowBiomeTop-\2>=/g;
const CHAT = /(\w+)\.chatCountdown<=0&&\(\1\.chatCountdown=0\);/g;
// the chat bubble's text: renderer.text(player.chatMessage, ...
const CHAT_TEXT = /([\w$]+)\.text\(([\w$]+)\.chatMessage,/g;
const INTERP = /(\w+)\.settle\?1:1\.7,\1\.dt\/170/g;
// for(var t=0;t<players.length+animals.length;++t)if(p=players[t]||animals[t-players.length],p.visible&&p.isBoss)
const UNITS = /for\(var \w+=0;\w+<([\w$]+)\.length\+([\w$]+)\.length;\+\+\w+\)if\(\w+=\1\[\w+\]\|\|\2\[\w+-\1\.length\],\w+\.visible&&\w+\.isBoss\)/g;
// const layers={};function X(a,b){for(const n in layers)layers[n].length=0;  (the objects in view, by layer)
const LAYERS = /const ([\w$]+)=\{\};function [\w$]+\([\w$]+,[\w$]+\)\{for\(const [\w$]+ in \1\)\1\[[\w$]+\]\.length=0;/g;
// the night tint, the last thing drawn of the world, right before UNITS
const CLEAN_CTX = /([\w$]+)\.fillStyle="rgba\(0, 0, 70, 0\.35\)",\1\.fillRect\(0,0,[\w$]+,[\w$]+\);let [\w$=,]+;$/;
// the same tint with its size, for `light`
const TINT = /([\w$]+)\.fillStyle=("rgba\(0, 0, 70, 0\.35\)"),\1\.fillRect\(0,0,([\w$]+),([\w$]+)\);let [\w$=,]+;$/;
const SPIN = /this\.turnSpeed&&\(this\.dir\+=this\.turnSpeed\*([\w$]+)\)/g;
// The game's resolution option: function X(on){flag=on,density=on?Math.min(2,window.devicePixelRatio||1):1,
const NATIVE = /function ([\w$]+)\(([\w$]+)\)\{([\w$]+)=\2,([\w$]+)=\2\?Math\.min\(2,window\.devicePixelRatio\|\|1\):1,/g;
// The game's grid option: G=readStorage("show_grid")!="false",box.checked=G
const GRID = /([\w$]+)=[\w$]+\("show_grid"\)!="false",([\w$]+)\.checked=\1/g;

function preamble(o, applied) {
  let s = '(function(){';
  if (applied.hp) {
    s += 'window.__mmcHpHooked=true;window.__mmcHpMode=' + JSON.stringify(o.mode || 'none') + ';' +
      "addEventListener('message',function(e){var d=e.data;if(e.source===window&&d&&d.__mmc==='cfg'&&d.key==='hpMode')window.__mmcHpMode=d.value;});" +
      'window.__mmcHpDraw=function(r,p,x,y){var m=window.__mmcHpMode,t=null,g=window.__mmcBarLabel&&window.__mmcBarLabel(p);if(g){x=g.x;y=g.y;}' +
      "if(m==='percent')t=p.maxHealth>0?Math.round(p.health/p.maxHealth*100)+'%':null;else if(m==='numbers')t=String(Math.round(p.health));" +
      "if(t!=null)r.text(t,x,y,20,{color:'#fff'});};";
  }
  if (applied.fx) {
    s += 'window.__mmcFxHooked=true;window.__mmcRel=' + (o.reloadDots ? 'true' : 'false') + ';window.__mmcDmg=' + (o.damageNumbers ? 'true' : 'false') + ';' +
      "addEventListener('message',function(e){var d=e.data;if(e.source!==window||!d||d.__mmc!=='cfg')return;if(d.key==='reloadDots')window.__mmcRel=!!d.value;else if(d.key==='damageNumbers')window.__mmcDmg=!!d.value;});" +
      // reload dots beside your own bar: dark while that weapon reloads
      // Reload Bars (1.0.58, hudmods.js): bars / clocks, other players' reload,
      // colours, position: when it draws, it has done the whole job for this unit
      'window.__mmcDotsDraw=function(A,ue,p,x,y){if(window.__mmcReloadDraw&&window.__mmcReloadDraw(A,ue,p,x,y))return;var s=window.__mmcSelf;if(!s||!s.alive||p.sid!==s.sid||!p.isPlayer)return;' +
      'var n=performance.now();if(window.__mmcRel&&s.weapons)for(var i=0;i<2;i++){var w=s.weapons[i];if(w==null)continue;' +
      'var left=(s.reloads[w]||0)-((w===s.weaponIndex&&s.buildIndex<0)?Math.max(0,n-s.reloadAt):0);' +
      "A.strokeStyle='#3d3f42';A.lineWidth=2;A.fillStyle=left>0?'#3d3f42':(i===0?'#3399ff':'#ff69b4');ue(x+(i===0?-12:12),y-10,5);}" +
      // Turret Gear (Turret Reload card, Style = Circle): a third dot, dark and
      // filling up like a clock while the hat recharges, coloured when ready
      // (the game's renderer is WebGL behind a 2D-like API: only its own circle
      // drawing ue(x, y, r, ctx, noStroke, noFill) is used here, no paths)
      'var t=window.__mmcTurretDot&&window.__mmcTurretDot();if(t){var ga=A.globalAlpha;A.globalAlpha=t.worn?1:.45;' +
      "A.strokeStyle='#3d3f42';A.lineWidth=2;A.fillStyle=t.f>=1?t.color:'#3d3f42';ue(x+36,y-10,5);" +
      'if(t.f<1&&t.f>0){A.fillStyle=t.color;ue(x+36,y-10,Math.max(1,4*t.f),void 0,true);}A.globalAlpha=ga;}};' +
      // floating damage / heal numbers (the client keeps the list)
      // (size, colour, rise, outline and bold come from the Damage Numbers
      // card's settings, through gamedata.js; its font has no bold, so bold
      // draws the number twice, 1.5 px apart)
      'window.__mmcMute={text:function(){}};window.__mmcFloatDraw=function(r,c,l){if(!window.__mmcDmg)return;var f=window.__mmcFloating,ds=window.__mmcDmgStyle;if(!f||!f.length||!ds)return;var n=performance.now();' +
      // (1.0.58: Effect / Fade / Spread / +- signs: dmgStyle also gives a
      // sideways offset, an alpha, a turn and the text to draw)
      'for(var i=0;i<f.length;i++){var t=f[i],s=ds(t,n);if(!s||s.alpha<=0)continue;var x=t.x+(s.dx||0)-c,y=t.y-s.rise-l,v=s.text!=null&&s.text!==""?s.text:t.value,o=s.outline?{color:s.color,outline:\'#3d3f42\',outlineWidth:10}:{color:s.color};' +
      'var ga=r.globalAlpha,a=s.alpha==null?1:s.alpha,rt=s.rot&&r.save&&r.rotate;if(a<1)r.globalAlpha=ga*a;if(rt){r.save();r.translate(x,y);r.rotate(s.rot);x=0;y=0;}' +
      'if(s.bold){r.text(v,x-.75,y,s.size,o);r.text(v,x+.75,y,s.size,{color:s.color});}else r.text(v,x,y,s.size,o);' +
      'if(rt)r.restore();if(a<1)r.globalAlpha=ga;}};';
  }
  if (applied.skip) {
    // live switch (Skip Redraws When Idle): off = the game draws every frame as usual
    s += 'window.__mmcSkipOn=' + (o.skipOn ? 'true' : 'false') + ';' +
      "addEventListener('message',function(e){var d=e.data;if(e.source===window&&d&&d.__mmc==='cfg'&&d.key==='skipIdle')window.__mmcSkipOn=!!d.value;});";
    // anything the player does, or the server sends, counts as activity
    s += 'var act=performance.now(),st=window.__mmcSkipStats={skipped:0,drawn:0};' +
      "var bump=function(){act=performance.now();};['keydown','keyup','mousedown','mouseup','mousemove','wheel','touchstart','touchmove'].forEach(function(t){addEventListener(t,bump,{capture:true,passive:true});});" +
      "addEventListener('message',function(e){var d=e.data;if(e.source===window&&d&&d.__mmc==='net'&&d.count>0)bump();});" +
      'window.__mmcSkip=function(ve){if(!window.__mmcSkipOn)return false;var n=performance.now();' +
      // (falling rain or snow is something that changes: lighting.js)
      "if(ve>=100||n-act<300||window.__mmcMoving||!document.body||!document.body.classList.contains('hud')){st.drawn++;return false;}" +
      'st.skipped++;return true;};';
  }
  if (applied.shots) {
    s += 'window.__mmcKeepShots=' + (o.keepShots === false ? 'false' : 'true') + ';' +
      "addEventListener('message',function(e){var d=e.data;if(e.source===window&&d&&d.__mmc==='cfg'&&d.key==='keepShots')window.__mmcKeepShots=!!d.value;});";
  }
  if (applied.spin) {
    // window.__mmcSpin(object): the speed multiplier for that structure kind
    // (Structure Animation Speed card, live). Off = 1 (the game's own speed).
    // The game reuses object slots (a broken spike's slot can become a windmill),
    // so the group is looked up again whenever the object's name changes.
    const keys = ['structAnim', 'spinMills', 'spinMillsSpeed', 'spinSpikes', 'spinSpikesSpeed', 'spinTurrets', 'spinTurretsSpeed', 'spinOther', 'spinOtherSpeed'];
    const c = {};
    for (const k of keys) c[k] = o[k];
    s += 'var sc=window.__mmcSpinCfg=' + JSON.stringify(c) + ';' +
      "addEventListener('message',function(e){var d=e.data;if(e.source===window&&d&&d.__mmc==='cfg'&&d.key in sc)sc[d.key]=d.value;});" +
      "var grp=function(n){n=String(n||'');return /windmill|power mill/.test(n)?'Mills':n==='spinning spikes'?'Spikes':n==='turret'?'Turrets':'Other';};" +
      'window.__mmcSpin=function(o){if(!sc.structAnim)return 1;var g=o.__mmcSn===o.name?o.__mmcSg:(o.__mmcSn=o.name,o.__mmcSg=grp(o.name));if(!sc["spin"+g])return 1;var v=+sc["spin"+g+"Speed"];return v>=0&&v<=5?v:1;};';
  }
  if (applied.world) s += 'window.__mmcWorldHooked=true;';
  if (applied.bars) {
    // the client's page script (hudmods.js) sets __mmcBarRR; without it, the game's own drawing
    s += 'window.__mmcBarsHooked=true;window.__mmcBarRR=window.__mmcBarRR||function(A,p,E,k,x,y,w,h,r){return A.fillRoundRect(x,y,w,h,r)};';
  }
  if (applied.motion) s += require('./motionblur').motionPreamble(o);
  if (applied.smooth) {
    // live switch (Smooth Over Server Pauses): off = the game's own 170 ms / 1.7x
    s += 'window.__mmcSelfSid=null;var sm=function(on){window.__mmcWin=on?260:170;window.__mmcExt=on?1.5:1.7;};sm(' + (o.smoothOn ? 'true' : 'false') + ');' +
      "addEventListener('message',function(e){var d=e.data;if(e.source===window&&d&&d.__mmc==='cfg'&&d.key==='smoothNet')sm(!!d.value);});";
  }
  if (applied.native) {
    // Render Scaling / Zoom live: the game reads devicePixelRatio only when it
    // sets its resolution option (page load, or its own checkbox); the client
    // calls this after a change so the game redoes that with the new value.
    s += 'window.__mmcNativeHooked=true;';
  }
  return s + '})();\n';
}

// The dark box under a health bar: the start of the last `A.fillRoundRect(`
// call within 500 characters before the fill (at `fillAt`), if its arguments
// (brackets balanced, call closed before the fill) use healthBarWidth and
// healthBarPad and not the unit's health. -1 if not found.
function findBox(text, A, fillAt) {
  const open = A + '.fillRoundRect(';
  const from = Math.max(0, fillAt - 500);
  const at = text.lastIndexOf(open, fillAt - 1);
  if (at < from) return -1;
  if (/[\w$.]/.test(text[at - 1] || '')) return -1;
  let d = 0, j = at + open.length - 1;
  for (; j < fillAt; j++) { if (text[j] === '(') d++; else if (text[j] === ')' && --d === 0) break; }
  if (j >= fillAt) return -1;
  const args = text.slice(at + open.length, j);
  if (args.indexOf('healthBarWidth') < 0 || args.indexOf('healthBarPad') < 0 || /\.health\b/.test(args)) return -1;
  return at;
}

// o: { hp, mode, fx, reloadDots, damageNumbers, skip, smooth, names, chatColor, nameColor, shots, spin (+ the spin settings), motion (+ the motionBlur* settings) } -> { text, patched, applied: {hp, boss, fx, skip, smooth, names, chat, shots, spin} }
// Direct to Screen (1.0.46, opt-in, restart): the game's WebGL renderer
// factory asks for its context with
//   o=e.getContext("webgl",{alpha:!!t.overlay,antialias:!1,...})
// (t = its options; t.overlay is the see-through text layer). Adding
// desynchronized:!t.overlay makes Chromium hand the world canvas straight to
// the screen (low-latency canvas) instead of combining it with the page
// first. Only the game's own options object is edited: no browser function
// is wrapped or replaced.
const DIRECT = /([\w$]+)=([\w$]+)\.getContext\("webgl",\{(?=alpha:!!([\w$]+)\.overlay,)/g;

function patchBundle(text, o) {
  const applied = { native: false, grid: false, tex: false, direct: false, hp: false, boss: false, fx: false, skip: false, smooth: false, names: false, chat: false, chatColor: false, nameColor: false, nameAlpha: false, mapColor: false, shots: false, spin: false, world: false, bars: false, clean: false, light: false, effects: false, motion: false };
  if (typeof text !== 'string' || text.indexOf('healthBarWidth') < 0) return { text, patched: false, applied };
  o = o || {};
  // collect edits as [index, deleteLength, insertText], applied from the end
  const edits = [];
  if (o.hp) {
    const t = TEXT_API.exec(text), m = [...text.matchAll(BAR_FILL)];
    if (t && m.length === 1) {
      const [full, , p, c, E, l] = m[0];
      edits.push([m[0].index + full.length, 0, ',window.__mmcHpDraw(' + t[1] + ',' + p + ',' + p + '.x-' + c + ',' + p + '.y-' + l + '+' + p + '.scale+' + E + '.nameY+11.5)']);
      applied.hp = true;
      // the boss bar (label centred on it), only if that function is found exactly once
      const b = [...text.matchAll(BOSS_FILL)];
      if (b.length === 1) {
        const [full, ctx, boss, rend, left, top, w] = b[0];
        void ctx;
        edits.push([b[0].index + full.length, 0, ',' + rend + '&&window.__mmcHpDraw(' + rend + ',' + boss + ',' + left + '+' + w + '/2,' + top + '+9)']);
        applied.boss = true;
      }
    }
  }
  if (o.fx) {
    // 1) the dots, right after the bar fill (same spot as the HP label)
    const t = TEXT_API.exec(text), m = [...text.matchAll(BAR_FILL)], u = CIRCLE.exec(text), f = FLOAT_UPDATE.exec(text);
    if (t && m.length === 1 && u && f) {
      const [full, A, p, c, E, l] = m[0];
      edits.push([m[0].index + full.length, 0, ',window.__mmcDotsDraw(' + A + ',' + u[1] + ',' + p + ',' + p + '.x-' + c + ',' + p + '.y-' + l + '+' + p + '.scale+' + E + '.nameY)']);
      // 2) the damage numbers, right before the game updates its own floating text
      edits.push([f.index, 0, 'window.__mmcFloatDraw&&window.__mmcFloatDraw(' + t[1] + ',' + f[4] + ',' + f[5] + '),']);
      // 3) while Damage Numbers is on, the game's own floating text (the same
      //    numbers, drawn on top in its fixed white / green) still ages but is
      //    drawn with a renderer that draws nothing, so only the client's show
      const at = f.index + (f[1] + '.update(' + f[2] + ',').length;
      edits.push([at, f[3].length, '(window.__mmcDmg?window.__mmcMute:' + f[3] + ')']);
      applied.fx = true;
    }
  }
  if (o.skip) {
    const m = [...text.matchAll(LOOP)];
    if (m.length === 1) {
      const [full, fn, dt, ve, b0, draw, fps] = m[0];
      edits.push([m[0].index, full.length, 'function ' + fn + '(){' + dt + '=Date.now(),' + ve + '=' + dt + '-' + b0 + ',window.__mmcSkip&&window.__mmcSkip(' + ve + ')?0:(' + b0 + '=' + dt + ',' + draw + '()),' + fps + '(),requestAnimFrame(' + fn + ')}']);
      applied.skip = true;
    }
  }
  if (o.smooth) {
    const m = [...text.matchAll(INTERP)];
    if (m.length === 1) {
      const p = m[0][1];
      edits.push([m[0].index, m[0][0].length, p + '.settle?1:(' + p + '.sid===window.__mmcSelfSid?1.7:window.__mmcExt),' + p + '.dt/(' + p + '.sid===window.__mmcSelfSid?170:window.__mmcWin)']);
      applied.smooth = true;
    }
  }
  if (o.names) {
    // all three spots or none: the condition, the clan tag, the name text
    const m = [...text.matchAll(NAMES)];
    if (m.length === 1) {
      const [full, p, me, d] = m[0];
      const start = m[0].index, win = text.slice(start, start + 900);
      const clan = new RegExp(d + '\\.text&&\\(\\w+\\(' + d + '\\.before').exec(win);
      const name = new RegExp('(\\w+)\\(' + p + '\\.name\\|\\|"",\\w+,\\w+\\)').exec(win);
      if (clan && name) {
        const N = 'window.__mmcNm';
        const at = start + full.indexOf(';if(') + 4;
        const old = d + '.text!=""||(' + p + '.name||"")!=""';
        edits.push([at, old.length, '(' + N + '=window.__mmcNameAs?window.__mmcNameAs(' + p + ',' + p + '==' + me + '):void 0)!==""&&(' + old + ')']);
        edits.push([start + clan.index, 0, N + '===void 0&&']);
        const nameAt = start + name.index + name[1].length + 1, nameOld = p + '.name||""';
        edits.push([nameAt, nameOld.length, '(' + N + '===void 0?' + nameOld + ':' + N + ')']);
        applied.names = true;
      }
    }
    const c = [...text.matchAll(CHAT)];
    if (c.length === 1 && m.length === 1) {
      const p = c[0][1], me = m[0][2];
      edits.push([c[0].index + c[0][0].length, 0, 'if(window.__mmcHideChat&&window.__mmcHideChat(' + p + ',' + p + '==' + me + '))continue;']);
      applied.chat = true;
    }
  }
  if (o.chatColor) {
    const m = [...text.matchAll(CHAT_TEXT)];
    if (m.length === 1) {
      const [full, r, p] = m[0];
      edits.push([m[0].index, full.length, '(window.__mmcChatText?window.__mmcChatText(' + r + ',' + p + '):' + r + ').text(' + p + '.chatMessage,']);
      applied.chatColor = true;
    }
  }
  if (o.nameColor) {
    const m = [...text.matchAll(NAMES)];
    if (m.length === 1) {
      const p = m[0][1], start = m[0].index, win = text.slice(start, start + 900);
      const call = [...win.matchAll(new RegExp('[\\w$]+\\(' + p + '\\.name\\|\\|"",[\\w$]+,([\\w$]+)\\)', 'g'))];
      if (call.length === 1) {
        const c = call[0][1], at = start + call[0].index + call[0][0].length - 1 - c.length;
        edits.push([at, c.length, '(window.__mmcNameColor&&window.__mmcNameColor(' + p + ')||' + c + ')']);
        applied.nameColor = true;
      }
    }
  }
  if (o.nameAlpha) {
    // Name Opacity (1.0.55): the whole label (clan tag, name, crown, icon) is
    // drawn at window.__mmcNameAlpha(player, isMe) (hudmods.js) times the
    // canvas's own alpha; 1 = as the game draws it. Health bars are outside
    // that block and untouched. Only if the block's ctx and its end are found.
    const m = [...text.matchAll(NAMES)];
    if (m.length === 1) {
      const [full, p, me] = m[0], start = m[0].index, win = text.slice(start, start + 1400);
      const ctx = /([\w$]+)\.drawImage\([\w$]+\.crown,/.exec(win);
      // the text renderer: the world one, or the sharp text layer on hi-DPI screens
      const lab = /=([\w$]+)\.label\([\w$]+,/.exec(win);
      const end = win.indexOf('}' + p + '.health>0&&(');
      if (ctx && lab && end > full.length && win[full.length] === '{') {
        const A = ctx[1], L = lab[1];
        const set = (v) => A + '.globalAlpha=' + v + (L !== A ? ',' + L + '!==' + A + '&&(' + L + '.globalAlpha=' + v + ')' : '');
        edits.push([start + full.length + 1, 0, 'const __mmcNa=window.__mmcNameAlpha?window.__mmcNameAlpha(' + p + ',' + p + '==' + me + '):1,__mmcGa=' + A + '.globalAlpha;__mmcNa<1&&(' + set('__mmcGa*__mmcNa') + ');']);
        edits.push([start + end, 0, ';__mmcNa<1&&(' + set('__mmcGa') + ')']);
        applied.nameAlpha = true;
      }
    }
  }
  if (o.mapColor) {
    // Map Colours (1.0.55): the game fills the ground each frame with fixed
    // colours: grass #b6db66, desert #dbc666, snow #fff, then the river's
    // sand bank (#dbc666) and water (#91b2db). Each of those literals (only
    // in that one stretch of the draw loop) asks window.__mmcMapCol first
    // (hudmods.js): null / missing = the game's own colour. Only the ground
    // colour changes: trees, rocks, buildings, players and the river's shape
    // and current are drawn as before. All or nothing.
    const m = [...text.matchAll(MAP_GROUND)];
    if (m.length === 1) {
      const start = m[0].index, stop = text.indexOf('"#91b2db"', start);
      const seg = stop > start && stop - start < 2000 ? text.slice(start, stop + 9) : '';
      const want = { '"#b6db66"': 'grass', '"#dbc666"': 'desert', '"#fff"': 'snow', '"#91b2db"': 'river' };
      const hits = [...seg.matchAll(/"#(?:b6db66|dbc666|fff|91b2db)"/g)];
      const n = (c) => hits.filter((h) => h[0] === c).length;
      const bank = seg.lastIndexOf('"#dbc666"');
      if (n('"#b6db66"') === 3 && n('"#dbc666"') === 3 && n('"#fff"') === 2 && n('"#91b2db"') === 1 && /^"#dbc666",[\w$]+\(/.test(seg.slice(bank))) {
        for (const h of hits) {
          const k = h.index === bank ? 'bank' : want[h[0]];
          edits.push([start + h.index, h[0].length, '(window.__mmcMapCol&&window.__mmcMapCol.' + k + '||' + h[0] + ')']);
        }
        applied.mapColor = true;
      }
    }
  }
  if (o.shots) {
    const b = [...text.matchAll(BLUR_FLAG)];
    if (b.length === 1) {
      const F = b[0][1];
      const re = new RegExp('(function \\w+\\([^)]*\\)\\{)' + F + '&&\\((\\w+\\.addProjectile\\()', 'g');
      const m = [...text.matchAll(re)];
      if (m.length === 1) {
        edits.push([m[0].index + m[0][1].length, F.length, '(' + F + '||window.__mmcKeepShots)']);
        applied.shots = true;
      }
    }
  }
  if (o.spin) {
    // every copy (the game's own objects, and the sandbox's copy if there is one)
    const m = [...text.matchAll(SPIN)];
    if (m.length >= 1 && m.length <= 3) {
      for (const x of m) edits.push([x.index + x[0].length - 1, 0, '*(window.__mmcSpin?window.__mmcSpin(this):1)']);
      applied.spin = true;
    }
  }
  if (o.world) {
    const m = [...text.matchAll(BAR_FILL)], f = FLOAT_UPDATE.exec(text), u = [...text.matchAll(UNITS)], l = [...text.matchAll(LAYERS)];
    if (m.length === 1 && f && u.length === 1 && l.length === 1 && f.index > m[0].index) {
      const ctx = m[0][1], camX = f[4], camY = f[5];
      edits.push([f.index, 0, 'window.__mmcWorldDraw&&window.__mmcWorldDraw(' + [ctx, camX, camY, u[0][1], u[0][2], l[0][1]].join(',') + '),']);
      applied.world = true;
    }
  }
  if (o.clean) {
    // Clean video (Mod Choices in Clips): once a frame, after the ground, the
    // objects, players and the night tint, and before the first name, health
    // bar or client drawing, the game calls window.__mmcClean(renderer).
    const u = [...text.matchAll(UNITS)];
    if (u.length === 1) {
      const c = CLEAN_CTX.exec(text.slice(Math.max(0, u[0].index - 200), u[0].index));
      if (c) { edits.push([u[0].index, 0, 'window.__mmcClean&&window.__mmcClean(' + c[1] + ');']); applied.clean = true; }
    }
  }
  if (o.light) {
    // (after `clean` in this list, so at the same spot this one comes first:
    // the clean video has the lighting in it, like the recording)
    const u = [...text.matchAll(UNITS)], f = FLOAT_UPDATE.exec(text);
    if (u.length === 1 && f && f.index > u[0].index && f.index - u[0].index < 30000) {
      const from = Math.max(0, u[0].index - 200), c = TINT.exec(text.slice(from, u[0].index));
      if (c) {
        edits.push([from + c.index + c[0].indexOf(c[2]), c[2].length, '(window.__mmcNightTint&&window.__mmcNightTint()||' + c[2] + ')']);
        edits.push([u[0].index, 0, 'window.__mmcLight&&window.__mmcLight(' + [c[1], u[0][1], f[4], f[5], c[3], c[4]].join(',') + ');']);
        applied.light = true;
      }
    }
  }
  if (o.effects) {
    // (listed after 'clean': of two edits at one spot the later one ends up in front)
    const u = [...text.matchAll(UNITS)], f = FLOAT_UPDATE.exec(text);
    if (u.length === 1 && f && f.index > u[0].index) {
      const c = CLEAN_CTX.exec(text.slice(Math.max(0, u[0].index - 200), u[0].index));
      // the camera's left / top edge must already be set there: const l=...-w/2,t=...-h/2;
      const cam = new RegExp('const ' + f[4].replace(/\$/g, '\\$') + '=[^;]{1,80},' + f[5].replace(/\$/g, '\\$') + '=[^;]{1,80};');
      const from = Math.max(0, u[0].index - 30000);
      if (c && cam.test(text.slice(from, u[0].index))) { edits.push([u[0].index, 0, 'window.__mmcEffects&&window.__mmcEffects(' + [c[1], f[4], f[5], u[0][1]].join(',') + ');']); applied.effects = true; }
    }
  }
  if (o.bars) {
    // the fill (known exactly), and the dark box: the last ctx.fillRoundRect(...)
    // call shortly before it whose arguments use healthBarWidth and healthBarPad
    const m = [...text.matchAll(BAR_FILL)];
    if (m.length === 1) {
      const [, A, p, , E] = m[0];
      const box = findBox(text, A, m[0].index);
      if (box >= 0) {
        const open = A + '.fillRoundRect(', call = 'window.__mmcBarRR(' + A + ',' + p + ',' + E + ',';
        edits.push([box, open.length, call + '0,']);
        edits.push([m[0].index, open.length, call + '1,']);
        applied.bars = true;
      }
    }
  }
  if (o.native) {
    // Render Scaling / Zoom without a reload: window.__mmcNative(on) runs the
    // game's own resolution function again (on = the client wants it on; else
    // the player's own choice), which re-reads devicePixelRatio and resizes.
    const m = [...text.matchAll(NATIVE)];
    if (m.length === 1 && /[;}]/.test(text[m[0].index - 1] || '')) {
      const [, fn, , flag] = m[0];
      edits.push([m[0].index, 0, 'window.__mmcNative=function(on){' + fn + '(!!on||' + flag + ')};']);
      applied.native = true;
    }
  }
  if (o.grid) {
    // the grid switch (hideGrid) live: the game reads it once at load, so the
    // client's setting is handed to the game's own grid flag and checkbox
    const m = [...text.matchAll(GRID)];
    if (m.length === 1) {
      const [full, G, box] = m[0];
      edits.push([m[0].index + full.length, 0, ',addEventListener("message",function(e){var d=e.data;e.source===window&&d&&d.__mmc==="cfg"&&d.key==="hideGrid"&&(' + G + '=!d.value,' + box + '.checked=' + G + ')})']);
      applied.grid = true;
    }
  }
  if (o.direct) {
    // all or nothing: exactly one renderer factory
    const m = [...text.matchAll(DIRECT)];
    if (m.length === 1) {
      edits.push([m[0].index + m[0][0].length, 0, 'desynchronized:!' + m[0][3] + '.overlay,']);
      applied.direct = true;
    } else applied.directFound = m.length;
  }
  if (o.tex) {
    // Texture Packs (texpatch.js): only asks the client's page script first
    const r = require('./texpatch').texEdits(text);
    if (r.applied) { edits.push(...r.edits); applied.tex = true; applied.texParts = r.parts; }
  }
  if (o.motion) {
    const u = [...text.matchAll(UNITS)];
    if (u.length === 1) {
      const r = require('./motionblur').motionEdits(text, [u[0][1], u[0][2]]);
      if (r.applied) { edits.push(...r.edits); applied.motion = true; applied.motionParts = r.parts; }
    }
  }
  if (!edits.length) return { text, patched: false, applied };
  edits.sort((a, b) => b[0] - a[0]);
  let out = text;
  for (const [i, del, ins] of edits) out = out.slice(0, i) + ins + out.slice(i + del);
  // body = the edited script without the preamble: main.js keeps it and puts a
  // fresh preamble (today's settings) in front each time the page loads
  return { text: preamble(o, applied) + out, body: out, patched: true, applied };
}

// kept for the older name
const patchHpBundle = (text, mode) => patchBundle(text, { hp: true, mode });

module.exports = { patchBundle, patchHpBundle, findBox, preamble };
