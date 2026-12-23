'use strict';

const assert = require('node:assert/strict');
const { settings } = require('./study.js');
const ink = '#141E35', muted = '#485975', rule = '#D6DEEA', blue = '#2743CA', orange = '#A54309';

function escape(label) {
  return String(label).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}

function draw(results) {
  assert.deepEqual(results.settings, settings);
  const { overall, single, multi, decisive } = results.analyses;
  const models = overall.models;
  assert.equal(models.length,8);
  const rows = models.map(m => {
    const ranks = [decisive,single,multi].map(
      analysis => analysis.models.find(other => other.model === m.model).rank
    );
    return { ...m, ranks };
  });
  const spread = Math.ceil(Math.max(...rows.flatMap(r => r.interval.map(Math.abs)))/50) * 50;
  const x = value => 492 + 146 * value/spread;

  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="615" viewBox="0 0 1120 615" role="img" aria-labelledby="title desc">',
    '<title id="title">Historical preference scores and rank sensitivity</title>',
    '<desc id="desc">Points and prompt bootstrap intervals for the full cohort. The columns show ranks when ties are omitted or when turn counts are restricted. Orange marks a change of rank.</desc>',
    '<rect x="1" y="1" width="1118" height="613" rx="16" fill="white" stroke="' + rule + '"/>',
    '<g font-family="Arial, sans-serif" fill="' + ink + '">',
  ];
  function text(x,y,label,color=ink,weight=400,size=16,align='start') {
    svg.push('<text x="'+x+'" y="'+y+'" fill="'+color+'" font-weight="'+weight+
      '" font-size="'+size+'" text-anchor="'+align+'">'+escape(label)+'</text>');
  }
  function line(x,y,u,v,color=rule,width=1) {
    svg.push('<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="'+color+
      '" stroke-width="'+width+'" stroke-linecap="round"/>');
  }

  text(35,46,'Which ranks change with ties or conversation length?',ink,700,27);
  const totals = overall.summary;
  text(35,78,'Arena 55k subset    /    '+totals.rows.toLocaleString('en-US')+
    ' votes    /    '+totals.prompts.toLocaleString('en-US')+' distinct first questions    /    Eight historical models',muted);
  line(34,100,1086,100);
  text(36,132,'Rank',ink,700);
  text(95,132,'Model',ink,700);
  text(346,132,'Centered rating',ink,700);
  text(667,132,'Estimate',ink,700);
  const cols = [810,920,1026];
  ['Decisive','1 turn','2+ turns'].forEach((s,i) => text(cols[i],132,s,ink,700,16,'middle'));
  [decisive,single,multi].forEach((a,i) => {
    text(cols[i],158,a.summary.used.toLocaleString('en-US')+' votes',muted,400,14,'middle');
  });
  for (const v of [-spread,-spread/2,0,spread/2,spread]) {
    line(x(v),171,x(v),533,v === 0 ? '#8995AD' : rule);
    text(x(v),158,v,muted,400,14,'middle');
  }
  line(755,116,755,533);
  rows.forEach((m,i) => {
    const y = 192 + i*46;
    text(53,y+6,m.rank,blue,700,18,'middle');
    text(95,y+6,m.model,ink,500,16);
    line(x(m.interval[0]),y,x(m.interval[1]),y,blue,3);
    svg.push('<circle cx="'+x(m.score)+'" cy="'+y+'" r="6" fill="'+blue+'" stroke="white" stroke-width="1.25"/>');
    text(699,y+6,m.score.toFixed(1),ink,600,16,'middle');
    m.ranks.forEach((rank,j) => {
      const changed = rank !== m.rank;
      if (changed) svg.push('<rect x="'+(cols[j]-25)+'" y="'+(y-16)+'" width="50" height="32" rx="6" fill="#FFF0E2"/>');
      text(cols[j],y+6,rank,changed ? orange : muted,changed ? 700 : 400,17,'middle');
    });
  });
  line(34,544,1086,544);
  text(35,573,'Blue bars show the middle 95% of 2,000 bootstrap ratings. Orange cells mark changes from the full ranking.',muted);
  text(35,596,'Each sensitivity column refits the same eight models. The turn-count columns include ties at half credit.',muted);
  return [...svg,'</g>','</svg>',''].join('\n');
}

if (require.main === module) process.stdout.write(draw(require('./results.json')));
module.exports = { draw };
