'use strict';

const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { view } = require('./order-view.js');

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

function render(node) {
  if (typeof node === 'string') return escape(node);
  const attrs = Object.entries(node.attrs).map(([key, value]) => ' ' + key + '="' + escape(value) + '"').join('');
  return '<' + node.tag + attrs + '>' + node.children.map(render).join('') + '</' + node.tag + '>';
}

function renderOrderHtml(report) {
  const { source = {}, settings, summary:s } = report;
  const group = Object.hasOwn(source, 'group') ? (source.group === null ? 'No group assigned' : 'Group · ' + source.group) : 'All groups';
  const totals = `${s.used} of ${s.rows} judgments used · ${s.prompts} prompts · ${s.models} models · ${s.ties} ties · ${s.bothBad} both bad`;
  const parameters = `Tie policy ${settings.ties} · ${settings.resamples} prompt resamples · Seed ${settings.seed}`;
  const css = `
:root{--serif:"Iowan Old Style",Georgia,"Times New Roman",serif;--ink:#171b25;--ink2:#1d3058;--grey:#535867;--edge:#deded9;--deep:#1538c5;--blue:#254ae4}
*{box-sizing:border-box}body{background:#f8f8f4;color:var(--ink);font:16px/1.5 Inter,"Segoe UI",Arial,sans-serif;margin:0}
main{width:min(92%,1120px);margin:4vw auto}header{color:var(--deep);font:bold 13px monospace;text-transform:uppercase;letter-spacing:.06em}
h1{margin:10px 0;font:500 clamp(34px,5vw,56px)/1.05 var(--serif);letter-spacing:-.045em}
main>p,footer{font-size:14px;color:var(--grey);margin:16px 0;overflow-wrap:anywhere}
:focus-visible{outline:3px solid #d47918;outline-offset:3px}
` + readFileSync(join(__dirname, 'order.css'), 'utf8').replace(/\r\n?/g, '\n');
  const hash = createHash('sha256').update(css).digest('base64');
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'">
<title>Position check · PairScope</title><style>${css}</style></head>
<body><main>
<header>PairScope / Rankings</header>
<h1>Position check</h1>
<p><bdi>${escape(group)}</bdi> · ${escape(totals)}</p>
<div class="orderReport">${render(view(report))}</div>
<footer>${escape(parameters)}</footer>
</main></body></html>`;
}

module.exports = { renderOrderHtml };
