'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parse } = require('../src/arena.js');
const example = require('../src/arena-demo.js');
const { analyzeOrder } = require('../src/order.js');
const { renderOrderHtml } = require('../src/order-html.js');
const { view } = require('../src/order-view.js');
const { load } = require('../scripts/order.js');

const contents = node => typeof node === 'string' ? node : node.children.map(contents).join('');
function sections(node, name) {
  if (typeof node === 'string') return [];
  return node.attrs.class === name ? [contents(node)] : node.children.flatMap(child => sections(child, name));
}

test('the example distinguishes raw wins, assigned credit, fitted parity and same-prompt evidence', () => {
  const report = analyzeOrder(parse(example()));
  const page = view({ ...report, source:{type:'example'} }, new Map());
  assert.match(contents(page), /45\.2%95% interval · 41\.5% to 48\.8%/);
  assert.match(contents(page), /neither side a bonus/);
  assert.match(contents(page), /15 of 15 model pairs/);
  assert.match(contents(page), /44\.2%Left wins/);
  assert.match(contents(page), /45\.5%Left credit/);
  assert.match(contents(page), /No pair was shown both ways on the same prompt/);
  const all = sections(page, 'orderPair');
  assert.equal(all.length, 15);
  assert.match(all[0], /Orchid vs VelaStandard51\.19%Balanced51\.88%Change\+0\.69 pp/);
  assert.match(all[0], /20 on the left · 17 on the right/);
  assert.match(all[0], /−0\.15 to \+2\.05 pp/);
  const reverse = sections(view(report, new Map([[1, 'Vela']])), 'orderPair');
  assert.equal(reverse.length, 5);
  assert.ok(reverse.every(row => row.startsWith('Vela vs ')));
  assert.match(reverse[0], /Vela vs OrchidStandard48\.81%Balanced48\.12%Change−0\.69 pp/);
  assert.match(reverse[0], /17 on the left · 20 on the right/);
  assert.match(reverse[0], /−2\.05 to \+0\.15 pp/);
});

test('static HTML preserves matched results, escapes labels and embeds only its own stylesheet', () => {
  const evil = '</bdi><script>alert("x")</script>&';
  const rows = Array.from({ length:24 }, (_,i) => ({
    left:i%2 ? 'Peer' : evil, right:i%2 ? evil : 'Peer', prompt:'private-prompt-' + Math.floor(i/2),
    id:'private-id-' + i, winner:i%2 ? 'right' : 'left',
  }));
  const html = renderOrderHtml({ ...analyzeOrder(rows), source:{group:evil, file:'private-filename'} });
  assert.match(html, /12 of 12 matchups/);
  assert.match(html, /12 same model/);
  assert.match(html, /Group · &lt;\/bdi&gt;&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;&amp;/);
  assert.match(html, /<bdi>&lt;\/bdi&gt;&lt;script&gt;/);
  assert.doesNotMatch(html, /private-|<script|<select|unsafe-inline|unsafe-eval|\s(?:href|src|style)=/i);
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const hash = createHash('sha256').update(style).digest('base64');
  assert.ok(html.includes("default-src 'none'; style-src 'sha256-" + hash + "'"));
  const script = readFileSync(join(__dirname, '../src/order-view.js'), 'utf8');
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|sessionStorage|localStorage/);
});

test('component boundaries and missing estimates stay visible without false zero shares', () => {
  const rows = [
    {left:'A', right:'B', winner:'left'},
    {left:'C', right:'D', winner:'tie'},
    {left:'E', right:'F', winner:'left'},
    {left:'F', right:'E', winner:'right'},
    {left:'E', right:'G', winner:'left'},
  ].map((row, i) => ({...row, id:String(i), prompt:String(i)}));
  const page = view(analyzeOrder(rows, {ties:'decisive',resamples:0}));
  assert.equal(sections(page, 'orderGroup').length, 4);
  assert.match(contents(page), /Cannot separate position from model/);
  assert.match(contents(page), /No retained judgments/);
  assert.match(contents(page), /Resampling off/);
  assert.match(contents(page), /Indirect estimate only/);
  assert.equal(sections(page, 'orderIndirect').length, 1);
  assert.match(sections(page, 'orderPair')[0], /Balanced—Change—/);
  assert.doesNotMatch(contents(page), /undefined|NaN|null|Infinity/);
});

test('the CLI report respects filters, seed, tie policy and resampling', () => {
  const args = [join(__dirname, '../examples/ranking.jsonl'), '--group','Code','--ties','decisive','--seed','82','--resamples','0'];
  const html = load([...args, '--html']);
  assert.equal(html, renderOrderHtml(load(args)));
  assert.match(html, /Group · Code<\/bdi> · 142 of 180/);
  assert.match(html, /Tie policy decisive · 0 prompt resamples · Seed 82/);
  assert.doesNotMatch(html, /neither side a bonus|ranking\.jsonl/);
});
