// ==UserScript==
// @name         Open MooMoo server links in MooMoo Client
// @namespace    local.moomoo.client
// @version      1.1
// @description  When you open a moomoo.io link that points at a server (?server=... or an Invite link #region:name), hand it to the MooMoo Client app instead.
// @match        *://moomoo.io/*
// @match        *://*.moomoo.io/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(function () {
  'use strict';
  // Two link forms: ?server=region:name, and the game's own Invite links,
  // which put the server in the hash: https://moomoo.io/#region:name
  let server = new URLSearchParams(location.search).get('server');
  if (!server) {
    try { server = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { server = ''; }
    if (!/^[\w-]+:[\w.-]+$/.test(server)) return;
  }
  if (!server || !/^[\w:.-]+$/.test(server)) return;
  location.href = 'moomooclient://join?server=' + encodeURIComponent(server);
})();
