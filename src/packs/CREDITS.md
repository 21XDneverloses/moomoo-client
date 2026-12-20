# Built-in texture packs: where the art comes from

## MooMoo Client
Drawn for MooMoo Client (scripts/texgen).

## Existenz pack (added in 1.0.54)
Borrowed third-party art, not made for MooMoo Client. It comes from the
"Existenz" texture pack that players use through browser redirect rules
(Requestly-style rules named "Texture Pack - Ruby / Weapons / Hats / Animals"):
each game image (moomoo.io/img/...) is swapped for an image hosted on imgur.
The rule list does not name its author. The image addresses, one per game file,
are in scripts/existenz/map.json; the files were downloaded from those addresses
on 2026-12-20.

Left out on purpose:
- weapons/samurai_1_r.png: the imgur image was deleted ("no longer available" picture).
- hats/hat_11_top.png, hats/hat_14_top.png: empty (fully see-through) pictures that would make
  the spinning top of those hats invisible; the game's own tops are kept.
- animals/chicken_1.png, hats/hat_16.png: the game doesn't use these files.
- weapons/shield_1_d, shield_1_r, spear_1_r, sword_1_r: cover 1.2-1.4x the game's area; the game's own are kept.

Changed: hats 6, 7, 11 (and its shop icon), 14, 18, 20, 26, accessories/access_18 and
animals/bull_1 were shrunk (centred, 85-93%) so they cover no more than the game's own
picture; bull_1 is also on the game's 263x300 canvas. Everything else is as downloaded.
The pack only replaces hats, accessories, weapons and animals; trees, bushes, rocks,
buildings and food stay the game's, so nothing changes what you can see or any hitbox.
