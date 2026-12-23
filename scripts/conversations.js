#!/usr/bin/env node
'use strict';

const { statSync, readFileSync } = require('node:fs');
const { MAX_FILE } = require('../src/session.js');
const { convert, MAX_SESSIONS, MAX_BYTES } = require('../src/conversations.js');

function load(paths) {
  if (paths.length < 2 || paths.length > MAX_SESSIONS)
    throw new Error('Supply 2–100 downloaded JSON session files.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  const texts = paths.map((path, i) => {
    let info;
    try { info = statSync(path); }
    catch { throw new Error('Cannot read file ' + (i + 1) + '.'); }
    if (!info.isFile()) throw new Error('File ' + (i + 1) + ' must be a regular file.');
    if (info.size > MAX_FILE) throw new Error('One session exceeds 16 MiB.');
    bytes += info.size;
    if (bytes > MAX_BYTES) throw new Error('Together the files must be at most 32 MiB.');
    try { return decoder.decode(readFileSync(path)); }
    catch { throw new Error('Cannot read file ' + (i + 1) + ' as UTF-8.'); }
  });
  return convert(texts);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log('Usage: node scripts/conversations.js first.json second.json [more sessions...]');
    console.log('Writes blind judgments as JSONL on stdout and one counts object on stderr.');
  } else {
    try {
      const { rows, summary } = load(args);
      process.stdout.write(rows.map(row => JSON.stringify(row)).join('\n') + '\n');
      console.error(JSON.stringify(summary));
    } catch (error) {
      console.error('PairScope conversion failed. ' + error.message);
      process.exitCode = 1;
    }
  }
}
module.exports = { load };
