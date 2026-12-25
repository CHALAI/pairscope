const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { build } = require('../scripts/build.js');

test('portable page embeds its assets, attribution, and exact script and style hashes', () => {
  const page = build();
  assert.equal(page, build());
  const readme = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'README.md'), 'utf8');
  const release = readme.match(/Download PairScope (\d+\.\d+\.\d+)/);
  assert.ok(release, 'the download link must identify a release');
  assert.ok(readme.includes('/download/v' + release[1] + '/pairscope-' + release[1] + '.html'));
  assert.ok(page.includes('PairScope ' + release[1] + '\nMIT License'));
  assert.match(page, /data:image\/svg\+xml;base64,/);
  assert.match(page, /data:application\/x-ndjson;base64,/);
  assert.doesNotMatch(page, /unsafe-inline|unsafe-eval|<script [^>]*src=/);
  const policy = page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(policy.includes("connect-src 'none'"));
  const blocks = [...page.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/g)];
  assert.deepEqual(blocks.map(match => match[1]), ['style', ...Array(14).fill('script')]);
  for (const [, kind, code] of blocks) {
    const hash = createHash('sha256').update(code).digest('base64');
    const directive = policy.split('; ').find(rule => rule.startsWith(kind + '-src '));
    assert.ok(directive.includes("'sha256-" + hash + "'"));
  }
});
