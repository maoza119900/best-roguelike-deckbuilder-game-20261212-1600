import {CARDS, STARTER_DECK, DRAFT_POOL, ENEMIES, RELICS, NODE_INFO} from './data.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
let seed = Number(params.get('seed')) || (Date.now() % 2147483647);
function rng(){ seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const ri = (a,b) => a + Math.floor(rng()*(b-a+1));
const pick = a => a[Math.floor(rng()*a.length)];
function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(rng()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

let S; // whole run state
function newRun(){
  S = {screen:'title', hp:72, maxHp:72, gold:60, deck:STARTER_DECK.map(id=>({id,up:false})),
       relics:[], map:[], cur:null, done:new Set(), floor:0, drafted:0, kills:0,
       started:Date.now(), combat:null, reward:null, log:'', over:null, pickMode:null};
  genMap();
}
function genMap(){
  const rows = 8; S.map = [];
  for(let r=0;r<rows;r++){
    const n = r===rows-1 ? 2 : 3, row = [];
    for(let i=0;i<n;i++){
      let type = 'battle';
      if(r===2) type = pick(['battle','cache','shrine']);
      else if(r===3) type = pick(['battle','elite','battle']);
      else if(r===4) type = pick(['rest','battle','shrine']);
      else if(r===5) type = pick(['elite','battle','cache']);
      else if(r===6) type = pick(['battle','elite','rest']);
      else if(r===7) type = 'rest';
      row.push({id:r+'-'+i, row:r, i, type, next:[]});
    }
    S.map.push(row);
  }
  S.map.push([{id:'boss', row:8, i:0, type:'boss', next:[]}]);
  for(let r=0;r<8;r++) for(const node of S.map[r]){
    const next = S.map[r+1];
    const near = next.filter(m => Math.abs(m.i - node.i*(next.length-1)/Math.max(1,S.map[r].length-1)) <= 1.01);
    node.next = shuffle([...near]).slice(0, Math.min(near.length, rng()<.55?2:1)).map(m=>m.id);
    if(!node.next.length) node.next = [pick(next).id];
  }
  // guarantee every node is reachable from some parent
  for(let r=1;r<=8;r++) for(const m of S.map[r])
    if(!S.map[r-1].some(p=>p.next.includes(m.id))) pick(S.map[r-1]).next.push(m.id);
}
const nodeById = id => S.map.flat().find(n=>n.id===id);
function available(){
  if(!S.cur) return S.map[0].map(n=>n.id);
  return nodeById(S.cur).next;
}
const hasRelic = id => S.relics.some(r=>r.id===id);
function gainRelic(){
  const pool = RELICS.filter(r=>!hasRelic(r.id));
  if(!pool.length){ S.gold += 75; return 'a purse of 75 gold (no new relics remain)'; }
  const r = pick(pool); S.relics.push(r);
  if(r.id==='vial'){ S.maxHp += 12; S.hp = Math.min(S.maxHp, S.hp+12); }
  return `${r.icon} ${r.name} — ${r.text}`;
}

/* ---------- combat ---------- */
function foeFor(kind, row){
  const d = ENEMIES[kind];
  const hp = ri(d.hp[0], d.hp[1]) + (d.boss?0:row*3);
  return {kind, name:d.name, hue:d.hue, shape:d.shape, hp, maxHp:hp, block:0,
          str:0, weak:0, vuln:0, poison:0, intent:null, boss:!!d.boss, elite:!!d.elite, phase:1};
}
function chooseIntent(f){
  const moves = ENEMIES[f.kind].moves;
  let tot = moves.reduce((s,m)=>s+m[2],0), x = rng()*tot, m = moves[0];
  for(const mv of moves){ x -= mv[2]; if(x<=0){ m = mv; break; } }
  const scale = f.boss ? 0 : Math.floor(S.floor/3);
  f.intent = {kind:m[0], val:m[1] + (m[0].startsWith('atk')?scale:0)};
}
function intentText(f){
  const {kind,val} = f.intent;
  const dmg = Math.max(0, Math.floor((val+f.str) * (f.weak?0.75:1)));
  return {atk:`⚔ Attack ${dmg}`, atk2:`⚔ Attack ${dmg} ×2`, block:`⛨ Defend ${val}`,
          buff:`↑ Strength +${val}`, weak:`≋ Weak ${val}`, vuln:`◎ Vulnerable ${val}`,
          poisonP:`☠ Poison ${val}`}[kind];
}
function startCombat(node){
  const row = node.row; let kinds;
  if(node.type==='boss') kinds = ['king'];
  else if(node.type==='elite') kinds = [pick(['knight','widow'])];
  else if(row===0) kinds = [pick(['moth','sprite'])];
  else if(row<3) kinds = rng()<.5 ? [pick(['moth','golem','sprite'])] : ['moth','sprite'];
  else kinds = pick([['golem','sprite'],['warden'],['hound','moth'],['oracle','hound'],['warden','sprite']]);
  S.combat = {node, foes:kinds.map(k=>foeFor(k,row)), draw:shuffle(S.deck.map(c=>({...c}))),
    hand:[], discard:[], exhaust:[], energy:3, maxEnergy:3, block:hasRelic('plate')?8:0,
    str:hasRelic('nib2')?1:0, weak:0, vuln:0, poison:0, bramble:hasRelic('thorn')?3:0,
    mapPower:0, turn:0, sel:0, over:false};
  if(hasRelic('well')) S.combat.maxEnergy = 4;
  S.combat.foes.forEach(chooseIntent);
  S.screen = 'combat';
  S.log = node.type==='boss' ? 'The last page turns itself. The Unwritten King rises.'
        : node.type==='elite' ? 'An elite guardian bars the page!' : 'Ink stirs — something objects to being mapped.';
  startTurn(true);
}
function drawCards(n){
  const c = S.combat;
  for(let i=0;i<n;i++){
    if(!c.draw.length){ if(!c.discard.length) break; c.draw = shuffle(c.discard); c.discard = []; }
    if(c.hand.length < 10) c.hand.push(c.draw.pop());
  }
}
function startTurn(first=false){
  const c = S.combat; c.turn++;
  if(!first) c.block = 0;
  if(c.poison>0){ hurtPlayer(c.poison, true); c.poison--; if(checkDeath()) return; }
  c.energy = c.maxEnergy + (c.mapPower && c.turn%2===0 && c.mapPower===1 ? 1 : 0);
  drawCards(5 + (hasRelic('lens')?1:0) + (c.mapPower===2?2:c.mapPower===1?1:0));
  S.log = first ? S.log : `Turn ${c.turn}. The page is yours.`;
  render();
}
function hurtPlayer(amount, pierce=false){
  const c = S.combat; let dmg = amount;
  if(!pierce){ const blocked = Math.min(c.block, dmg); c.block -= blocked; dmg -= blocked; }
  S.hp -= dmg; return dmg;
}
function hurtFoe(f, amount){
  let dmg = amount; const blocked = Math.min(f.block, dmg);
  f.block -= blocked; dmg -= blocked; f.hp -= dmg;
  if(f.boss && f.phase===1 && f.hp>0 && f.hp<=f.maxHp/2){
    f.phase = 2; f.str += 3; f.block += 15;
    S.log = 'The King tears out his own ending — Strength +3, Block +15!';
  }
  return dmg;
}
function playCard(idx){
  const c = S.combat; if(!c || c.over) return;
  const inst = c.hand[idx]; if(!inst) return;
  const card = CARDS[inst.id];
  if(card.cost > c.energy){ S.log = 'Not enough Energy.'; render(); return; }
  c.energy -= card.cost; c.hand.splice(idx,1);
  const fx = inst.up ? card.upFx : card.fx;
  let target = c.foes[c.sel];
  if(!target || target.hp<=0) target = c.foes.find(f=>f.hp>0);
  const targets = fx.all ? c.foes.filter(f=>f.hp>0) : (target?[target]:[]);
  let dealt = 0;
  for(const f of targets){
    if(fx.dmg) for(let h=0;h<(fx.hits||1);h++){
      let d = fx.dmg + c.str; if(c.weak) d = Math.floor(d*0.75);
      if(f.vuln) d = Math.floor(d*1.5); dealt += hurtFoe(f, d);
    }
    if(fx.poison) f.poison += fx.poison;
    if(fx.weak) f.weak += fx.weak;
    if(fx.vuln) f.vuln += fx.vuln;
  }
  if(fx.block) c.block += fx.block;
  if(fx.str) c.str += fx.str;
  if(fx.bramble) c.bramble += fx.bramble;
  if(fx.mapPower) c.mapPower = Math.max(c.mapPower, fx.mapPower);
  if(fx.energy) c.energy += fx.energy;
  if(fx.heal) S.hp = Math.min(S.maxHp, S.hp + fx.heal);
  if(fx.cleanse) c.weak = 0;
  if(fx.selfDmg) S.hp -= fx.selfDmg;
  if(fx.draw) drawCards(fx.draw);
  (fx.exhaust ? c.exhaust : c.discard).push(inst);
  S.log = `${card.name}${inst.up?'+':''}${dealt?` — ${dealt} damage`:''}.`;
  if(c.foes.every(f=>f.hp<=0)) return winCombat();
  if(checkDeath()) return;
  render();
}
function endTurn(){
  const c = S.combat; if(!c || c.over) return;
  c.discard.push(...c.hand); c.hand = [];
  if(c.weak) c.weak--; if(c.vuln) c.vuln--;
  const notes = [];
  for(const f of c.foes){
    if(f.hp<=0) continue;
    f.block = 0; // enemy Block fades as its turn begins
    if(f.poison>0){ hurtFoe(f, f.poison); notes.push(`${f.name} takes ${f.poison} poison`); f.poison--;
      if(f.hp<=0){ notes.push(`${f.name} dissolves`); continue; } }
    const {kind,val} = f.intent;
    if(kind==='atk' || kind==='atk2'){
      const hits = kind==='atk2'?2:1;
      for(let h=0;h<hits;h++){
        let d = val + f.str; if(f.weak) d = Math.floor(d*0.75);
        if(c.vuln) d = Math.floor(d*1.5);
        const took = hurtPlayer(d);
        notes.push(`${f.name} hits for ${took}`);
        if(c.bramble && f.hp>0) hurtFoe(f, c.bramble);
        if(S.hp<=0) break;
      }
    } else if(kind==='block'){ f.block += val; notes.push(`${f.name} defends`); }
    else if(kind==='buff'){ f.str += val; notes.push(`${f.name} grows stronger`); }
    else if(kind==='weak'){ c.weak += val; notes.push(`You are Weak ${val}`); }
    else if(kind==='vuln'){ c.vuln += val; notes.push(`You are Vulnerable ${val}`); }
    else if(kind==='poisonP'){ c.poison += val; notes.push(`You are Poisoned ${val}`); }
    if(f.weak) f.weak--; if(f.vuln) f.vuln--;
    chooseIntent(f);
    if(S.hp<=0) break;
  }
  S.log = notes.join(' · ') || 'The enemy hesitates.';
  if(c.foes.every(f=>f.hp<=0)) return winCombat();
  if(checkDeath()) return;
  startTurn();
}
function checkDeath(){
  if(S.hp>0) return false;
  S.hp = 0; finishRun(false); return true;
}
function draftChoices(n=3){
  const out = [];
  while(out.length<n){
    const roll = rng();
    const want = roll<.62?'Common':roll<.9?'Uncommon':'Rare';
    const pool = DRAFT_POOL.filter(id=>CARDS[id].rarity===want && !out.includes(id));
    out.push(pick(pool.length?pool:DRAFT_POOL));
  }
  return out;
}
function winCombat(){
  const c = S.combat; c.over = true; S.kills += c.foes.length;
  if(hasRelic('heart')) S.hp = Math.min(S.maxHp, S.hp+4);
  if(c.node.type==='boss') return finishRun(true);
  let gold = ri(14,26) + c.node.row*3 + (c.node.type==='elite'?35:0);
  if(hasRelic('coin')) gold = Math.round(gold*1.4);
  S.gold += gold;
  S.reward = {gold, cards:draftChoices(), relic: c.node.type==='elite' ? gainRelic() : null,
              title: c.node.type==='elite' ? 'Elite defeated!' : 'Page cleared!'};
  S.screen = 'reward'; render();
}
function finishRun(won){
  const mins = Math.max(1, Math.round((Date.now()-S.started)/60000));
  S.over = {won, mins, score: S.floor*120 + S.kills*45 + S.drafted*25 + S.gold + (won?800:0) + Math.max(0,S.hp)*4};
  S.screen = 'over'; render();
}
function completeNode(){
  S.done.add(S.cur); S.floor = nodeById(S.cur).row + 1;
  S.screen = 'map'; S.log = ''; render();
}
function enterNode(id){
  if(!available().includes(id)) return;
  S.cur = id; const node = nodeById(id);
  if(['battle','elite','boss'].includes(node.type)) return startCombat(node);
  S.screen = node.type; render();
}

/* ---------- art ---------- */
function figure(shape, hue, size=150){
  const body = `hsl(${hue} 55% 38%)`, dark = `hsl(${hue} 60% 20%)`, glow = `hsl(${hue} 90% 68%)`;
  const extras = {
    moth:`<ellipse cx="18" cy="52" rx="26" ry="40" fill="${glow}" opacity=".55" transform="rotate(-24 18 52)"/>
          <ellipse cx="102" cy="52" rx="26" ry="40" fill="${glow}" opacity=".55" transform="rotate(24 102 52)"/>`,
    golem:`<rect x="34" y="18" width="52" height="46" rx="9" fill="${dark}"/><circle cx="60" cy="42" r="15" fill="${glow}"/>`,
    sprite:`<circle cx="34" cy="34" r="12" fill="${body}"/><circle cx="88" cy="28" r="9" fill="${body}"/>`,
    warden:`<path d="M28 34 L60 4 L92 34 L84 58 L36 58Z" fill="${dark}"/>`,
    hound:`<path d="M22 62 L8 34 L38 48Z M98 62 L112 34 L82 48Z" fill="${dark}"/>`,
    oracle:`<circle cx="60" cy="30" r="24" fill="none" stroke="${glow}" stroke-width="5"/><circle cx="60" cy="30" r="7" fill="${glow}"/>`,
    knight:`<path d="M60 2 L70 30 L50 30Z" fill="${glow}"/><rect x="88" y="58" width="10" height="58" fill="${glow}" transform="rotate(18 93 87)"/>`,
    widow:`<path d="M16 110 Q4 40 44 22 M104 110 Q116 40 76 22" stroke="${dark}" stroke-width="9" fill="none"/>`,
    king:`<path d="M30 26 L42 4 L56 22 L66 0 L78 22 L92 6 L90 30Z" fill="#ffd76a"/>
          <rect x="94" y="44" width="8" height="74" fill="${glow}" transform="rotate(12 98 80)"/>`,
    hero:`<path d="M84 118 L112 26" stroke="#e8c877" stroke-width="6" stroke-linecap="round"/>
          <path d="M112 26 l-16 4 8 13Z" fill="#fff2cf"/>`,
  }[shape] || '';
  return `<svg width="${size}" height="${size*1.16}" viewBox="0 0 120 140" aria-hidden="true">
    ${extras}
    <path d="M60 34 C38 44 30 84 24 132 L96 132 C90 84 82 44 60 34Z" fill="${body}"/>
    <path d="M60 34 C46 44 42 84 40 132 L80 132 C78 84 74 44 60 34Z" fill="${dark}" opacity=".55"/>
    <circle cx="60" cy="42" r="17" fill="${dark}"/>
    <circle cx="53" cy="42" r="3.4" fill="${glow}"/><circle cx="67" cy="42" r="3.4" fill="${glow}"/>
    <path d="M38 96 Q60 84 82 96" stroke="${glow}" stroke-width="4" fill="none" opacity=".8"/>
  </svg>`;
}
function cardHTML(inst, idx=null, action=''){
  const c = CARDS[inst.id];
  const cant = S.combat && S.screen==='combat' && c.cost > S.combat.energy && idx!==null;
  return `<div class="card ${c.rarity.toLowerCase()} ${cant?'cant':''}" style="--h:${c.hue}"
    ${action} role="button" aria-label="${esc(c.name)}">
    <div class="cost">${c.cost}</div>${idx!==null?`<div class="key">${idx+1}</div>`:''}
    <h3>${esc(c.name)}${inst.up?'+':''}</h3>
    <div class="art">${c.icon}</div><div class="type">${c.type.toUpperCase()} · ${c.rarity.toUpperCase()}</div>
    <p>${esc(inst.up?c.up:c.text)}</p></div>`;
}
function statusLine(o, isPlayer=false){
  const bits = [];
  if(o.block) bits.push(`⛨ Block ${o.block}`);
  if(o.str) bits.push(`↑ Strength ${o.str}`);
  if(o.weak) bits.push(`≋ Weak ${o.weak}`);
  if(o.vuln) bits.push(`◎ Vulnerable ${o.vuln}`);
  if(o.poison) bits.push(`☠ Poison ${o.poison}`);
  if(isPlayer && o.bramble) bits.push(`♣ Bramble ${o.bramble}`);
  if(isPlayer && o.mapPower) bits.push(`✧ Living Map`);
  return bits.join(' &nbsp; ') || '&nbsp;';
}

/* ---------- screens ---------- */
function hud(){
  $('#hud').innerHTML = `<b>INKBOUND ATLAS</b>
    <span class="pill hp">♥ ${S.hp} / ${S.maxHp}</span>
    <span class="pill gold">◉ ${S.gold} gold</span>
    <span class="pill">Page ${Math.min(S.floor+1,9)} / 9</span>
    <span class="pill">Deck ${S.deck.length} cards</span>
    <span class="pill" title="${esc(S.relics.map(r=>r.name+': '+r.text).join(' · ')||'No relics yet')}">
      Relics ${S.relics.map(r=>r.icon).join(' ')||'—'}</span>
    <span style="flex:1"></span>
    <button onclick="uiDeck()">Deck (D)</button>
    <button onclick="uiMapPeek()">Map (M)</button>
    <button onclick="uiRestart()">New run</button>`;
}
function render(){
  hud();
  const m = $('#main');
  if(S.screen==='title'){
    m.innerHTML = `<div class="screen">
      <div>${figure('king',265,110)}</div><h1>Inkbound Atlas</h1>
      <p class="sub">You are the mapmaker. Descend nine pages of a living atlas:
      draft cards, read enemy intents, choose your road through battles, elites,
      rests and shrines — and unwrite the King on the final page.</p>
      <p class="sub">Starter deck: 4× Quill Nib · 4× Margin Guard · Ink Blot · Brass Compass.
      Energy refills each turn; Block fades at your next turn.</p>
      <button class="big" onclick="uiStart()">Begin the descent</button>
      <button onclick="uiDeck()">Inspect starter deck</button></div>`;
  }
  else if(S.screen==='map'){
    const avail = available();
    let edges = '', nodes = '';
    const pos = n => [8 + (n.row/8)*84, n.type==='boss' ? 50 : 22 + n.i*28];
    for(const n of S.map.flat()) for(const to of n.next){
      const [x1,y1] = pos(n), [x2,y2] = pos(nodeById(to));
      const hot = avail.includes(to) && (S.cur===n.id || !S.cur);
      edges += `<line x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%"
        stroke="${hot?'#ffd76a':'#5a4a78'}" stroke-width="${hot?3:2}" stroke-dasharray="5 5"/>`;
    }
    for(const n of S.map.flat()){
      const [x,y] = pos(n), info = NODE_INFO[n.type];
      const cls = S.done.has(n.id) ? 'done' : avail.includes(n.id) ? 'avail' : '';
      nodes += `<button class="node ${cls} ${n.type==='boss'?'boss':''}" style="left:${x}%;top:${y}%"
        title="${info.label}" ${avail.includes(n.id)?`onclick="uiNode('${n.id}')"`:'disabled'}>
        ${S.done.has(n.id)?'✓':info.icon}</button>`;
    }
    m.innerHTML = `<div class="screen" style="justify-content:flex-start;padding-top:22px">
      <h2>Choose your road — page ${Math.min(S.floor+1,9)} of 9</h2>
      <div id="mapwrap"><svg>${edges}</svg>${nodes}</div>
      <div class="legend">${Object.values(NODE_INFO).map(v=>`<span>${v.icon} ${v.label}</span>`).join('')}
      <span>Gold nodes are reachable; the ♛ ends the run.</span></div></div>`;
  }
  else if(S.screen==='combat'){
    const c = S.combat;
    const foes = c.foes.map((f,i)=>`<div class="foe ${c.sel===i&&f.hp>0?'sel':''} ${f.hp<=0?'dead':''}"
        onclick="uiTarget(${i})">
      ${f.hp>0?`<div class="intent ${f.intent.kind==='block'?'def':['buff','weak','vuln','poisonP'].includes(f.intent.kind)?'buff':''}">
        Intent: ${intentText(f)}</div>`:'<div class="intent def">Dissolved</div>'}
      <div class="fig">${figure(f.shape, f.hue, f.boss?190:150)}</div>
      <div class="name">${esc(f.name)}${f.elite?' · ELITE':''}${f.boss&&f.phase===2?' · ENRAGED':''}</div>
      <div class="hpbar"><i style="transform:scaleX(${Math.max(0,f.hp)/f.maxHp})"></i>
        <span>${Math.max(0,f.hp)} / ${f.maxHp} HP</span></div>
      <div class="status">${statusLine(f)}</div></div>`).join('');
    m.innerHTML = `<div class="screen" style="justify-content:flex-start;padding:4px 0 0;gap:2px">
      <div id="arena">
        <div class="hero"><div class="intent def">You · Turn ${c.turn}</div>
          <div class="fig">${figure('hero',150,150)}</div>
          <div class="name">The Mapmaker</div>
          <div class="hpbar"><i style="transform:scaleX(${Math.max(0,S.hp)/S.maxHp})"></i>
            <span>${S.hp} / ${S.maxHp} HP</span></div>
          <div class="status">${statusLine(c,true)}</div></div>
        <div class="foes">${foes}</div>
      </div>
      <div id="log">${esc(S.log)}</div>
      <div id="handbar">
        <div class="pile">DRAW PILE<b>${c.draw.length}</b>cards</div>
        <div id="energy"><div class="orb">${c.energy}</div><div>ENERGY / ${c.maxEnergy}</div></div>
        <div id="hand">${c.hand.map((inst,i)=>cardHTML(inst,i,`onclick="uiPlay(${i})"`)).join('')
          || '<p class="sub">Hand empty — end the turn.</p>'}</div>
        <button id="endturn" onclick="uiEnd()">End turn<br><small>(E)</small></button>
        <div class="pile">DISCARD<b>${c.discard.length}</b>${c.exhaust.length?`exhaust ${c.exhaust.length}`:'cards'}</div>
      </div></div>`;
  }
  else if(S.screen==='reward'){
    const r = S.reward;
    m.innerHTML = `<div class="screen"><h2>${r.title}</h2>
      <p class="sub">+${r.gold} gold${r.relic?`<br>Relic gained: <b>${esc(r.relic)}</b>`:''}<br>
      Draft one card into your deck (${S.deck.length} cards) — or skip to stay lean.</p>
      <div class="row">${r.cards.map((id,i)=>cardHTML({id,up:false},null,`onclick="uiDraft(${i})"`)).join('')}</div>
      <button class="big" onclick="uiDraft(-1)">Skip — take no card</button></div>`;
  }
  else if(S.screen==='rest'){
    m.innerHTML = `<div class="screen"><div>${figure('oracle',170,120)}</div>
      <h2>A quiet margin</h2><p class="sub">Candlelight, clean paper. Choose one:</p>
      <div class="row"><button class="big" onclick="uiRest('heal')">☾ Rest — heal ${Math.round(S.maxHp*.3)} HP</button>
      <button class="big" onclick="uiRest('upgrade')">✎ Annotate — upgrade a card</button></div></div>`;
  }
  else if(S.screen==='cache'){
    m.innerHTML = `<div class="screen"><div class="panel"><h2>⬢ A cartographer's cache</h2>
      <p>Sealed charts, a purse, and something that hums with old ink.</p>
      <div class="row"><button class="big" onclick="uiCache('gold')">Take 90 gold</button>
      <button class="big" onclick="uiCache('relic')">Take the humming relic</button></div></div></div>`;
  }
  else if(S.screen==='shrine'){
    m.innerHTML = `<div class="screen"><div class="panel"><h2>✧ Shrine of the First Draft</h2>
      <p>“Every atlas is a wound that learned geography.” The shrine offers a trade.</p>
      <div class="row"><button class="big" onclick="uiShrine('relic')">Lose 8 HP → gain a relic</button>
      <button class="big" onclick="uiShrine('remove')">Strike a card from your deck</button>
      <button class="big" onclick="uiShrine('leave')">Leave</button></div></div></div>`;
  }
  else if(S.screen==='pick'){
    const list = S.deck.map((inst,i)=>({inst,i}))
      .filter(({inst})=> S.pickMode==='remove' || !inst.up);
    m.innerHTML = `<div class="screen" style="justify-content:flex-start;overflow:auto">
      <h2>${S.pickMode==='remove'?'Strike which card from your deck?':'Upgrade which card?'}</h2>
      <div class="row">${list.map(({inst,i})=>cardHTML(inst,null,`onclick="uiPick(${i})"`)).join('')}</div>
      <button onclick="uiPick(-1)">Cancel</button></div>`;
  }
  else if(S.screen==='over'){
    const o = S.over;
    m.innerHTML = `<div class="screen"><div>${figure(o.won?'hero':'king', o.won?150:265, 130)}</div>
      <h1 style="font-size:52px">${o.won?'The atlas is yours':'The ink runs dry'}</h1>
      <p class="sub">${o.won?'The Unwritten King dissolves into a footnote. Your map now ends where you say it ends.'
        :'Your page is folded into the atlas. The next mapmaker will find your notes in the margin.'}</p>
      <div class="stats"><span><b>${S.floor}/9</b>pages cleared</span><span><b>${S.kills}</b>enemies dissolved</span>
      <span><b>${S.deck.length}</b>cards in deck</span><span><b>${S.relics.length}</b>relics</span>
      <span><b>${S.gold}</b>gold</span><span><b>${o.score}</b>score</span></div>
      <button class="big" onclick="uiRestart()">New run (R)</button></div>`;
  }
  ensureOverlay();
}
function ensureOverlay(){
  if(!$('#overlay')){
    const d = document.createElement('div'); d.id = 'overlay'; $('#main').appendChild(d);
  }
}
function showOverlay(html){
  ensureOverlay(); const o = $('#overlay');
  o.innerHTML = html + '<button class="big" onclick="uiCloseOverlay()">Close (Esc)</button>';
  o.style.display = 'flex';
}

/* ---------- UI actions (global for inline handlers) ---------- */
window.uiStart = () => { S.screen='map'; render(); };
window.uiRestart = () => { const keepSeed = seed; newRun(); seed = keepSeed; S.screen='map'; render(); };
window.uiNode = id => enterNode(id);
window.uiPlay = i => playCard(i);
window.uiEnd = () => endTurn();
window.uiTarget = i => { if(S.combat && S.combat.foes[i].hp>0){ S.combat.sel=i; render(); } };
window.uiDraft = i => {
  if(i>=0){ S.deck.push({id:S.reward.cards[i], up:false}); S.drafted++; }
  S.reward = null; completeNode();
};
window.uiRest = kind => {
  if(kind==='heal'){ S.hp = Math.min(S.maxHp, S.hp + Math.round(S.maxHp*.3)); completeNode(); }
  else { S.pickMode='upgrade'; S.screen='pick'; render(); }
};
window.uiCache = kind => {
  if(kind==='gold') S.gold += 90; else S.log = gainRelic();
  completeNode();
};
window.uiShrine = kind => {
  if(kind==='relic'){ S.hp -= 8; gainRelic(); if(!checkDeath()) completeNode(); }
  else if(kind==='remove'){ S.pickMode='remove'; S.screen='pick'; render(); }
  else completeNode();
};
window.uiPick = i => {
  if(i>=0){
    if(S.pickMode==='remove') S.deck.splice(i,1);
    else S.deck[i].up = true;
    completeNode();
  } else { S.screen = S.pickMode==='remove' ? 'shrine' : 'rest'; render(); }
};
window.uiDeck = () => {
  const counts = {};
  for(const c of S.deck) counts[c.id+(c.up?'+':'')] = (counts[c.id+(c.up?'+':'')]||0)+1;
  showOverlay(`<h2>Your deck — ${S.deck.length} cards</h2>
    <p class="sub">${Object.entries(counts).map(([k,v])=>`${v}× ${CARDS[k.replace('+','')].name}${k.endsWith('+')?'+':''}`).join(' · ')}</p>
    <div class="grid">${S.deck.map(inst=>cardHTML(inst)).join('')}</div>`);
};
window.uiMapPeek = () => {
  if(S.screen==='map') return;
  const avail = available();
  showOverlay(`<h2>The road so far</h2><p class="sub">${S.map.map((row,r)=>
    `Page ${r+1}: ` + row.map(n=>`${S.done.has(n.id)?'✓':avail.includes(n.id)?'➤':'·'} ${NODE_INFO[n.type].icon} ${NODE_INFO[n.type].label}`).join(' &nbsp;|&nbsp; ')
  ).join('<br>')}</p>`);
};
window.uiCloseOverlay = () => { const o=$('#overlay'); if(o) o.style.display='none'; };
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if(k==='escape') return uiCloseOverlay();
  if(k==='d') return uiDeck();
  if(k==='m') return uiMapPeek();
  if(S.screen==='over' && k==='r') return uiRestart();
  if(S.screen==='title' && (k==='enter'||k===' ')) return uiStart();
  if(S.screen==='combat'){
    if(k==='e'||k===' '){ e.preventDefault(); return endTurn(); }
    const n = Number(k); if(n>=1 && n<=9) playCard(n-1);
  }
});

/* ---------- deterministic screenshot scenes (?shot=1..4) ---------- */
function stageShot(n){
  seed = 4242; newRun();
  S.hp = 58; S.gold = 137;
  S.relics = [RELICS[2], RELICS[3]];
  S.deck.push({id:'crosshatch',up:true},{id:'muse',up:false},{id:'stormline',up:false});
  if(n===2){
    S.cur = '2-1'; S.done = new Set(['0-1','1-1','2-1']); S.floor = 3;
    S.screen = 'map'; render(); return;
  }
  if(n===3){
    S.cur = '3-1'; S.floor = 3;
    S.reward = {gold:48, cards:['atlasfall','livingmap','thornscript'],
                relic:'◎ Cartographer’s Lens — Draw +1 card each turn.', title:'Elite defeated!'};
    S.screen = 'reward'; render(); return;
  }
  if(n===4){
    S.cur = 'boss'; S.floor = 8; S.hp = 47;
    S.relics = [RELICS[0], RELICS[1], RELICS[2], RELICS[4]];
    startCombat(nodeById('boss'));
    const c = S.combat, king = c.foes[0];
    king.hp = 96; king.intent = {kind:'atk', val:16}; king.str = 3; king.vuln = 2;
    c.hand = [{id:'finaldraft',up:true},{id:'eclipse',up:false},{id:'muse',up:true},
              {id:'siphon',up:false},{id:'footnote',up:true}];
    c.energy = 4; c.maxEnergy = 4; c.block = 8; c.str = 2; c.turn = 6;
    S.log = 'The King is enraged — Intent: Attack 19. Finish the final page!';
    render(); return;
  }
  // shot 1: rich mid-run combat
  S.cur = '3-0'; S.floor = 3;
  const node = nodeById('3-0'); node.type = 'battle';
  startCombat(node);
  const c = S.combat;
  c.foes = [foeFor('golem',3), foeFor('moth',3)];
  c.foes[0].hp = 31; c.foes[0].intent = {kind:'atk', val:11}; c.foes[0].vuln = 1;
  c.foes[1].hp = 24; c.foes[1].intent = {kind:'weak', val:1}; c.foes[1].poison = 3;
  c.hand = [{id:'underline',up:true},{id:'chapter',up:false},{id:'blot',up:false},
            {id:'compass',up:false},{id:'sketch',up:true}];
  c.energy = 3; c.block = 5; c.str = 1; c.turn = 3; c.sel = 0;
  c.draw = c.draw.slice(0,6); c.discard = [{id:'nib',up:false},{id:'margin',up:false}];
  S.log = 'Lantern Golem intends to Attack 11 — spend 3 Energy wisely.';
  render();
}
newRun();
const shot = Number(params.get('shot'));
if(shot>=1 && shot<=4) stageShot(shot); else render();
