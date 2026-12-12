const {test}=require('node:test');const assert=require('node:assert/strict');
const S=require('../src/solver.js');
const base={board:['2s','4h','6d','8c','9s'],hero:['Jc','Jd'],pot:2,stack:1,opponentStack:1,round:0,target:0,lastRaise:1,checkedToHero:false,heroRange:'JcJd,QcQd,KcKd',villainRange:'JcJd,QcQd,KcKd',sizes:[.5],allowRaise:false,allIn:false};
test('best response respects private information and matches analytical uniform-policy values',()=>{
  const r=S.create(base).accuracy();assert.ok(Math.abs(r.value-1/8)<1e-12);
  assert.ok(Math.abs(r.bestResponse[0]-1/2)<1e-12);assert.ok(Math.abs(r.bestResponse[1]-5/12)<1e-12);
  assert.ok(Math.abs(r.exploitability-11/24)<1e-12);
});
test('Kuhn-equivalent river game converges to -1/18 with low exploitability',()=>{
  const solver=S.create(base);solver.step(5000);const r=solver.result();
  assert.ok(Math.abs(r.accuracy.value+1/18)<.002,JSON.stringify(r.accuracy));
  assert.ok(r.accuracy.exploitability<.002,JSON.stringify(r.accuracy));
  assert.equal(r.pairs,6);assert.ok(r.rows.every(h=>Math.abs(h.frequencies.reduce((a,b)=>a+b)-1)<1e-10));
});
test('known nuts never fold to an all-in, and EV uses the current decision as origin',()=>{
  const solver=S.create({...base,hero:['As','Ah'],heroRange:'AsAh',villainRange:'KcKd,QcQd',pot:4,target:2,stack:2,opponentStack:0});solver.step(300);
  const r=solver.result();assert.equal(r.hero.ev[0],0);assert.equal(r.hero.ev[1],4);assert.ok(r.hero.frequencies[1]>.999);assert.ok(r.accuracy.exploitability<.0001);
});
test('ties, blockers, weights, and unreachable private hands are represented exactly',()=>{
  const solver=S.create({...base,board:['As','Ks','Qs','Js','Ts'],hero:['2c','3d'],heroRange:'2c3d:0.5,4c5d',villainRange:'2c3d,4c5d',pot:10,target:2,stack:2,opponentStack:0});solver.step(100);
  const r=solver.result();assert.equal(r.pairs,2);assert.equal(r.hero.ev[0],0);assert.equal(r.hero.ev[1],4);
  assert.equal(S.parseRange('AA,AKs,AsAh',['Ac','2d','3h','4c','5s']).length,6);
  assert.throws(()=>S.parseRange('AsAs',base.board));assert.throws(()=>S.parseRange('AA:0',base.board));assert.throws(()=>S.parseRange('AA,AsAh:0.5',base.board));
});
test('limited raise tree respects stack caps and minimum raises',()=>{
  const p=S.prepare({...base,heroRange:'JcJd,QcQd',villainRange:'KcKd',pot:10,stack:15,opponentStack:13,round:0,target:2,allowRaise:true,allIn:true});
  const {tree,nodes}=S.buildTree(p.input);const raises=tree.actions.filter(a=>a.type==='raise');assert.deepEqual(raises.map(a=>a.to),[6,15]);assert.ok(nodes.length<100);
  assert.equal(tree.children[2].actions.filter(a=>a.type==='raise').length,0);
});
test('invalid ranges and non-river requests do not produce results',()=>{
  assert.throws(()=>S.create({...base,board:base.board.slice(0,4)}));
  assert.throws(()=>S.create({...base,heroRange:'AsAh',villainRange:'AsAh'}));
  assert.throws(()=>S.create({...base,sizes:[NaN]}));
  assert.throws(()=>S.create({...base,pot:0}));
});
test('uncalled part of a covering bet is excluded from the pot',()=>{
  const solver=S.create({...base,hero:['As','Ah'],heroRange:'AsAh',villainRange:'KcKd',pot:15,target:10,stack:5,opponentStack:0});solver.step(100);
  const r=solver.result();assert.equal(r.unmatched,5);assert.equal(r.pot,10);assert.equal(r.hero.ev[1],10);
});

test('polarized pot-sized river bet mixes bluffs at the analytical 50% frequency',()=>{
  const solver=S.create({...base,hero:['Jc','Jd'],heroRange:'AsAh,JcJd',villainRange:'KcKd',pot:100,stack:100,opponentStack:100,sizes:[1],checkedToHero:true});solver.step(5000);
  const r=solver.result();assert.ok(Math.abs(r.hero.frequencies[1]-.5)<.01);assert.ok(Math.abs(r.accuracy.value-25)<.02);assert.ok(r.accuracy.exploitability<.02);
});
