const {test}=require('node:test');const assert=require('node:assert/strict');const S=require('../src/storage.js'),C=require('../src/core.js'),D=require('../src/data.js'),P=require('../src/poker.js');
const deps={core:C,data:D,poker:P};
const blank=()=>({version:1,events:[],review:{},read:[]});
const event=(id,answer,at=1)=>({id,baseId:id,answer,at,confidence:'sure',mode:'daily'});
test('imports original drills, recalculates grades, and does not duplicate',()=>{
  const input={version:1,events:[event('odds-1','before-call')],read:['odds','unknown']};
  let out=S.merge(blank(),input,deps);assert.equal(out.addedEvents,1);assert.equal(out.db.events[0].correct,false);assert.equal(out.db.review['odds-1'].mistakes,1);assert.deepEqual(out.db.read,['odds']);
  out=S.merge(out.db,input,deps);assert.equal(out.addedEvents,0);assert.equal(out.db.events.length,1);
});
test('invalid import leaves the existing object untouched',()=>{
  const db=blank(),before=JSON.stringify(db);
  assert.throws(()=>S.merge(db,{version:1,events:[event('<script>','price')]},deps));assert.equal(JSON.stringify(db),before);
  assert.throws(()=>S.merge(db,{version:2,events:[]},deps));
});
test('completed hand export/import preserves notes; incomplete hand is not merged',()=>{
  const hand=P.act(P.newHand({seed:777}),{type:'fold'});hand.profile='balanced';hand.completedAt=100;hand.note='下次先看位置';
  let out=S.merge(blank(),{version:1,events:[],table:{history:[hand]}},deps);assert.equal(out.addedHands,1);assert.equal(out.db.table.history[0].note,hand.note);
  const current={...out.db,activeSession:{index:2}};out=S.merge(current,{version:1,events:[],table:{history:[hand],hand:P.newHand()}},deps);assert.equal(out.addedHands,0);assert.deepEqual(out.db.activeSession,{index:2});assert.equal(out.db.table.hand,null);
});
test('rejects unsafe hand identifiers and malformed decision history',()=>{
  const hand=P.act(P.newHand({seed:778}),{type:'fold'});hand.profile='balanced';hand.completedAt=100;hand.id='\" onclick=\"alert(1)';
  assert.throws(()=>S.merge(blank(),{version:1,events:[],table:{history:[hand]}},deps));
});
test('bots play 90 hands legally across all three styles',()=>{
  for(const style of Object.keys(P.PROFILES))for(let seed=1;seed<=30;seed++){
    let hand=P.newHand({seed:seed+7000,button:seed%2}),steps=0;
    while(hand.status==='active'){hand=P.act(hand,P.botAction(P.observe(hand),style,40));P.invariant(hand);assert.ok(++steps<100);}
  }
});

test('rejects malformed hole cards and inherited opponent profiles in a backup',()=>{
  const hand=P.act(P.newHand({seed:779}),{type:'fold'});hand.profile='balanced';hand.completedAt=100;
  hand.players[0].hole[0]=['<img src=x onerror=alert(1)>','s'];
  assert.throws(()=>S.merge(blank(),{version:1,events:[],table:{history:[hand]}},deps));
  const other=P.act(P.newHand({seed:780}),{type:'fold'});other.profile='constructor';other.completedAt=100;
  assert.throws(()=>S.merge(blank(),{version:1,events:[],table:{history:[other]}},deps));
});

test('imported solver caches are discarded and recomputed locally',()=>{
  const hand=P.newHand({seed:781});hand.profile='balanced';const o=P.observe(hand);const complete=P.act(hand,{type:'fold'});complete.completedAt=100;
  complete.decisions.push({observation:o,action:{type:'fold'},intent:'保留筹码',coach:P.coach(o),gto:{result:{version:1,hero:'untrusted'}}});
  const out=S.merge(blank(),{version:1,events:[],table:{history:[complete]}},deps);
  assert.equal(out.db.table.history[0].decisions[0].gto,undefined);assert.ok(complete.decisions[0].gto);
});

test('equity records merge once and preserve the local unfinished quiz',()=>{
  const x={id:'eq-100-seed',at:100,a:['Js','Td'],b:['Ac','Qc'],board:['Qh','9c','2c','4d'],target:0,mode:'curated',sourceId:'turn-dirty',guess:14,outsGuess:6,equity:6/44,win:6/44,tie:0,outs:6,exact:true,error:99};
  const db={...blank(),equity:{settings:{stage:'flop',target:1},session:{id:'local'},events:[]}};
  const input={...blank(),equity:{session:{id:'foreign'},events:[x]}};
  const out=S.merge(db,input,deps);assert.equal(out.addedEquity,1);assert.equal(out.db.equity.session.id,'local');assert.equal(out.db.equity.settings.target,1);assert.ok(Math.abs(out.db.equity.events[0].error-Math.abs(14-600/44))<1e-10);
  assert.equal(S.merge(out.db,input,deps).addedEquity,0);assert.equal(db.equity.events.length,0);
  assert.throws(()=>S.merge(db,{...blank(),equity:{events:[{...x,b:x.a}]}},deps));
  assert.throws(()=>S.merge(db,{...blank(),equity:{events:[{...x,guess:101}]}},deps));
  assert.equal(db.equity.events.length,0);
});

test('import preserves the local GTO study and ignores foreign study caches',()=>{
  const study={input:{seed:42},result:{version:2},boardText:'Qh 7s 2c'},db={...blank(),gtoLab:study};
  const out=S.merge(db,{...blank(),gtoLab:{result:{version:2,hero:'untrusted'}}},deps);
  assert.equal(out.db.gtoLab,study);assert.equal(S.merge(blank(),{...blank(),gtoLab:study},deps).db.gtoLab,undefined);
});
