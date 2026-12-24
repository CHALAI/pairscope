'use strict';
// Read only a pinned judgment file. No prompts or model answers leave this process.
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const {analyzeOrder} = require('../../src/order.js');

const digest = 'd662c0b7d1d297f0494fcb4cc09fe8f054fa22d75deb4754a483a921984bc585';
const fit = {resamples: 2000, seed: 73129};
const compare = {resamples: 10000, seed: 73931};

function parse(path) {
  const raw = fs.readFileSync(path);
  assert.equal(createHash('sha256').update(raw).digest('hex'),digest);
  const rows = [], ids = new Set();
  for (const line of raw.toString('utf8').trimEnd().split('\n')) {
    const r = JSON.parse(line);
    assert.equal(r.model_2,'gpt-3.5-turbo');
    assert.equal(r.judge[0],'gpt-4');
    assert.ok(r.turn === 1 || r.turn === 2);
    const unit = String(r.question_id), key = unit+'|'+r.model_1;
    const id = key+'|'+r.turn;
    assert.ok(!ids.has(id));
    ids.add(id);
    let ambiguous = false;
    for (const game of ['g1','g2']) {
      const verdicts = [...r[game+'_judgment'].matchAll(/\[\[([ABC])\]\]/g)].map(m=>m[1]);
      const winner = r[game+'_winner'];
      if (!verdicts.length) assert.equal(winner,'error');
      else {
        if (verdicts.length>1) ambiguous = true;
        // FastChat maps A to model_2 in game two. Check the stored identity.
        const expected = game==='g1' ? ['model_1','model_2','tie'] : ['model_2','model_1','tie'];
        assert.equal(winner,expected['ABC'.indexOf(verdicts[0])]);
      }
    }
    rows.push({unit, key, turn:r.turn, a:r.model_1, b:r.model_2, ambiguous,
      first:r.g1_winner, second:r.g2_winner});
  }
  assert.equal(rows.length,4800);
  return rows;
}
const score = label => ({model_1:1, model_2:0, tie:.5})[label];
const credit = r => (score(r.first)+1-score(r.second))/2;
const valid = r => r.first!=='error' && r.second!=='error';

function ballots(rows) {
  return rows.flatMap((r,i) => [
    {id:'g1-'+i, prompt:r.unit, left:r.a, right:r.b, winner: ['right','tie','left'][score(r.first)*2]},
    {id:'g2-'+i, prompt:r.unit, left:r.b, right:r.a, winner: ['left','tie','right'][score(r.second)*2]}
  ]);
}

// Paired comparison over question × opponent cells with BOTH turns present.
// A prompt draw keeps all its opponents, turns and orientations together.
function paired(rows, options = compare) {
  const cells = new Map(), clusters = new Map();
  for (const r of rows) {
    if (!cells.has(r.key)) cells.set(r.key,{unit:r.unit});
    cells.get(r.key)[r.turn] = credit(r);
  }
  let n = 0, sum = 0;
  for (const cell of cells.values()) {
    if (cell[1]===undefined || cell[2]===undefined) continue;
    if (!clusters.has(cell.unit)) clusters.set(cell.unit,[0,0]);
    const d = cell[1]-cell[2], g = clusters.get(cell.unit);
    sum+=d; n++;
    g[0]+=d; g[1]++;
  }
  assert.ok(n>0);
  const groups = [...clusters.keys()].sort().map(k=>clusters.get(k)), draws=[];
  let state = options.seed;
  for (let i=0; i<options.resamples; i++) {
    let d=0, count=0;
    for (let j=0; j<groups.length; j++) {
      state=state*16807%2147483647;
      const [delta,m]=groups[Math.floor(state*groups.length/2147483647)];
      d+=delta; count+=m;
    }
    draws.push(d/count);
  }
  draws.sort((a,b)=>a-b);
  return {cells:n, questions:groups.length, delta:sum/n,
    interval:groups.length>1 ? [.025,.975].map(p=>draws[Math.ceil(p*draws.length)-1]) : null};
}

// Keep both turns for every question × opponent cell or neither.
// Bounds across omitted units quantify sensitivity to any single opponent or prompt.
function influence(rows, field) {
  const pairs = new Map();
  for (const row of rows) {
    if (!pairs.has(row.key)) pairs.set(row.key, {group:row[field]});
    pairs.get(row.key)[row.turn] = credit(row);
  }
  let n=0, sum=0;
  const groups=new Map();
  for (const cell of pairs.values()) {
    if (cell[1]===undefined || cell[2]===undefined) continue;
    const delta=cell[1]-cell[2];
    sum+=delta; n++;
    if (!groups.has(cell.group)) groups.set(cell.group,[0,0]);
    const record=groups.get(cell.group);
    record[0]+=delta; record[1]++;
  }
  const values=[...groups.values()].map(([x,k])=>(sum-x)/(n-k));
  return {groups:groups.size, min:Math.min(...values), max:Math.max(...values)};
}

function run(source, dest) {
  const rows = parse(source), retained = rows.filter(valid);
  const clean = retained.filter(r=>!r.ambiguous);
  const out = {sha256:digest, fit, compare, rows:rows.length, errors:rows.length-retained.length,
    ambiguous:retained.length-clean.length, turns:[], difference:paired(retained),
    withoutAmbiguous:paired(clean), omitOneQuestion:influence(retained,'unit'), omitOneOpponent:influence(retained,'a')};
  if (dest) fs.mkdirSync(dest);
  for (const turn of [1,2]) {
    const cells=retained.filter(r=>r.turn===turn), votes=ballots(cells);
    if (dest) fs.writeFileSync(dest+'/turn'+turn+'.jsonl',votes.map(r=>JSON.stringify(r)+'\n').join(''),{flag:'wx'});
    const r=analyzeOrder(votes,fit), [group]=r.components;
    const share = subset=>subset.reduce((s,v)=>s+credit(v),0)/subset.length;
    assert.equal(r.matched.leftShare,share(cells));
    assert.equal(group.overlap,1);
    out.turns.push({turn, matched:r.matched, parity:group.leftAtParity, parityInterval:group.leftAtParityInterval,
      maxShift:group.maxShift, reversed:group.reversedPairs, distinctModels:group.models.length,
      decisiveOnly:share(cells.filter(v=>v.first!=='tie' && v.second!=='tie')),
      withoutAmbiguous:share(cells.filter(v=>!v.ambiguous))});
  }
  return out;
}

if (require.main===module) console.log(JSON.stringify(run(process.argv[2],process.argv[3]),null,2));
module.exports={paired,ballots,credit,influence};
