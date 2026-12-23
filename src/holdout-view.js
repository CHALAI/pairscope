'use strict';

// Static HTML. Only aggregate model names and diagnostics can enter the page.
const names = {ranking:'Bradley–Terry', flat:'Even split', pooled:'Pooled odds', direct:'Head to head'};
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const frac = n => (100*n).toFixed(1)+'%';
const num = n => n.toLocaleString('en-US');
const signed = n => (n < 0 ? '−' : '+') + Math.abs(n).toFixed(6);

function render(report) {
  const {training:t, holdout:h, settings:s, mse, rankingMinus:diff, warnings} = report;
  const reach = Math.max(1e-8, ...Object.values(diff).flatMap(c => [c.delta,...(c.interval||[])]).map(Math.abs));
  const x = v => (50 + v/reach*47).toFixed(3)+'%';
  const rows = Object.entries(diff).map(([id,{delta,interval}]) => {
    const bar = interval ? '<i style="left:'+x(interval[0])+';right:'+x(-interval[1])+'"></i>' : '';
    return '<div class="row"><div><b>'+names[id]+'</b><br><small>MSE '+mse[id].toFixed(6)+'</small></div>'+
      '<div class="axis">'+bar+'<em style="left:'+x(delta)+'"></em></div>'+
      '<div class="result"><b>'+signed(delta)+'</b><br><small>'+
      (interval ? interval.map(signed).join(' to ') : 'Interval unavailable')+'</small></div></div>';
  }).join('');
  const pairs = [...report.pairs].sort((a,b) => b.test-a.test).map(p =>
    '<tr><th scope="row">'+esc(p.a)+'<span>vs '+esc(p.b)+'</span></th><td>'+num(p.train)+'</td><td>'+
    num(p.test)+'</td><td>'+frac(p.expected.ranking)+'</td><td>'+frac(p.actual)+'</td><td>'+
    p.mse.ranking.toFixed(5)+'</td></tr>').join('');
  const e = h.excluded;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Held-out predictions · PairScope</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f7fa;color:#172742;font:16px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:990px;margin:auto;padding:4vw 20px}header{font-weight:700;color:#4d4ebe;letter-spacing:.1em;text-transform:uppercase;font-size:.81rem}
h1,h2{line-height:1.18;letter-spacing:-.035em;margin:14px 0}h1{font-size:clamp(2rem,5vw,3.5rem)}h2{font-size:1.52rem}
p,small,span{color:#4e6179}p{max-width:78ch}section{border:1px solid #d9dfe9;border-radius:16px;padding:10px 3% 20px;margin-top:22px;background:white}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}strong{display:block;font-size:clamp(1.35rem,3vw,2rem);color:#393da3;letter-spacing:-.04em}
.row{display:grid;grid-template-columns:145px auto 226px;align-items:center;border-top:1px solid #e1e6ef;padding:17px 0;gap:10px}
.axis{height:34px;position:relative;background:linear-gradient(90deg,#e6f6f5 50%,#f2f0fb 50%);border-radius:6px}
.axis:before{content:"";position:absolute;height:100%;left:50%;border-left:1px dashed #6e7a91}
i,em{position:absolute;top:50%;background:#3d409f}i{height:4px;margin-top:-2px}em{width:12px;height:12px;transform:translate(-50%,-50%);border-radius:100%}
.result{text-align:right}.wide{overflow:auto}table{width:100%;border-collapse:collapse;text-align:right;font-size:.91rem}td,th{padding:10px 6px;border-top:1px solid #e0e5ef}
th:first-child{text-align:left;overflow-wrap:anywhere;min-width:165px}span{display:block;font-weight:400}footer{margin:20px 0;color:#51637a}
@media(max-width:725px){main{padding:24px 12px}.stats{grid-template-columns:repeat(2,1fr)}.row{grid-template-columns:1fr 1fr}.axis{grid-column:1/-1;grid-row:2}.row small{font-size:.76rem}th,td{min-width:80px}}
</style></head><body><main>
<header>PairScope &nbsp; / &nbsp; Validation</header>
<h1>Held-out predictions</h1>
<p>The ranking was fit on ${num(t.used)} of ${num(t.rows)} training judgments. All four methods predict the same held-out ballots. A lower mean squared error (MSE) is better.</p>
<div class="stats"><div><strong>${mse.ranking.toFixed(6)}</strong>Ranking MSE</div>
<div><strong>${num(h.scored)}</strong>of ${num(h.rows)} scored</div><div><strong>${num(h.prompts)}</strong>Test prompts</div><div><strong>${num(h.matchups)}</strong>Model pairs</div></div>
<section><h2>How much does ranking help?</h2>
<p>Ranking MSE minus baseline MSE. Left of zero favors the ranking. Each line spans a paired 95% interval. A line crossing the center leaves the direction uncertain.</p>
${rows}
<small>Each draw resamples held-out prompts with their judgments together. Training is fixed. These intervals make no adjustment for testing multiple baselines.</small></section>
<section><h2>Coverage and exclusions</h2>
<p>Excluded ${num(e.repeatedPrompt)} judgments for prompts seen in training, ${num(e.tiePolicy)} by tie policy, ${num(e.unseenModel)} for unseen models and ${num(e.disconnected)} for disconnected opponents. Each exclusion counts once.</p>
${warnings.map(w=>'<div>'+esc(w)+'</div>').join('')}</section>
<section><h2>Check each matchup</h2>
<p>Shares are for the first model in each pair. Each row shows the ranking prediction and observed test credit. The error uses individual votes. Scarce direct votes can make a pair look unusually strong or weak.</p>
<div class="wide" tabindex="0" role="region" aria-label="Model pair results"><table><thead><tr><th>Models</th><th>Train</th><th>Test</th><th>Fitted</th><th>Observed</th><th>MSE</th></tr></thead><tbody>${pairs}</tbody></table></div></section>
<footer>${s.reservedFraction ? 'Reserved '+frac(s.reservedFraction)+' of prompts' : 'Separate input files'} · ${esc(s.ties)} tie policy · ${num(s.resamples)} resamples · Seed ${s.seed} · Penalty ${s.trainingPenalty}</footer>
</main></body></html>\n`;
}

module.exports = {render};
