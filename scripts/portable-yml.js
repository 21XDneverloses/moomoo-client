'use strict';
// Writes dist/latest-portable.yml (version, file, sha512, size) for the
// portable exe, which electron-builder doesn't describe in latest.yml.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { version } = require('../package.json');
const name = `MooMoo-Client-${version}-portable.exe`;
const file = path.join(__dirname, '..', 'dist', name);
const buf = fs.readFileSync(file);
const sha512 = crypto.createHash('sha512').update(buf).digest('base64');
fs.writeFileSync(path.join(__dirname, '..', 'dist', 'latest-portable.yml'),
  `version: ${version}\nfiles:\n  - url: ${name}\n    sha512: ${sha512}\n    size: ${buf.length}\npath: ${name}\nsha512: ${sha512}\nreleaseDate: '${new Date().toISOString()}'\n`);
console.log('wrote latest-portable.yml for', name);
