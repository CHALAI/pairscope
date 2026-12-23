#!/usr/bin/env node
'use strict';

// Read only explicitly listed regular files. Buffer the report until every
// session checks out, so a failed batch has no partial JSON on stdout.
const { statSync, readFileSync } = require('node:fs');
const panel = require('../src/panel.js');
const { MAX_FILE } = require('../src/session.js');

function load(paths) {
  if (paths.length < 2 || paths.length > panel.MAX_SESSIONS)
    throw new Error('Supply 2–20 downloaded JSON session files.');
  let bytes = 0;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const sessions = paths.map((path, i) => {
    const info = statSync(path);
    if (!info.isFile()) throw new Error('R' + (i + 1) + ' requires a regular session file.');
    if (info.size > MAX_FILE) throw new Error('One session exceeds 16 MiB.');
    bytes += info.size;
    if (bytes > panel.MAX_BYTES) throw new Error('Together the files must be at most 32 MiB.');
    return decoder.decode(readFileSync(path));
  });
  return panel.report(panel.analyze(sessions));
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Usage: node scripts/panel.js alice.json bob.json [more sessions...]');
    console.log('Writes a panel JSON report to stdout. It includes model names, IDs and reviewer decisions.');
  } else {
    try {
      process.stdout.write(JSON.stringify(load(args), null, 2) + '\n');
    } catch (error) {
      console.error('PairScope panel: ' + error.message);
      process.exitCode = 1;
    }
  }
}
module.exports = { load };
