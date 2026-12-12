const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../src/multistreet.js'),S=require('../src/solver.js'),P=require('../src/poker.js');
const base=(extra={})=>({board:['Qh','7s','2c','9d','3c'],hero:['As','Ks'],heroRange:'AsKs,AhKh,QcQd',villainRange:'AcAd,KcKd,JcJd',pot:10,stack:30,opponentStack:30,round:0,target:0,lastRaise:1,sizes:[.5],allowRaise:false,allIn:false,heroIP:false,checkedToHero:false,limpOption:false,branches:5,seed:42,...extra});
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
test('river extension agrees with the existing exact river engine',()=>{
  const x=base(),a=M.create(x),b=S.create(x);a.step(1000);b.step(1000);const ar=a.result(),br=b.result();
  near(ar.accuracy.value,br.accuracy.value);ar.hero.frequencies.forEach((f,i)=>near(f,br.hero.frequencies[i]));assert(ar.exactChance);
});
test('turn all-in uses every legal river, including blockers and ties',()=>{
  const x=base({board:['9s','8h','2c','3d'],hero:['Tc','Td'],heroRange:'TcTd',villainRange:'AsAh',pot:20,round:0,target:10,stack:10,opponentStack:0}),g=M.create(x),r=g.result();
  assert.equal(g.publicNodes[0].children.length,44);near(r.hero.ev[r.actions.findIndex(a=>a.type==='call')],30*2/44-10);near(r.hero.ev[0],0);assert(r.exactChance);
});
test('chance probabilities normalize per compatible private pair at every public node',()=>{
  const g=M.create(base({board:[]}));
  for(const p of g.publicNodes){for(let k=0;k<p.cp.length;k++){
    if(p.children.length)near(p.children.reduce((s,c)=>s+c.cp[k],0),p.cp[k]);
    if(p.cp[k]){const i=Math.floor(k/g.ranges[1].length),j=k%g.ranges[1].length;assert.equal(new Set([...p.board,...g.ranges[0][i].cards,...g.ranges[1][j].cards]).size,p.board.length+4);}
  }}
  assert.deepEqual(g.result().streets,[0,3,4,5]);assert.equal(g.result().exactChance,false);
});
test('future cards are revealed after the betting round; future streets start OOP',()=>{
  const g=M.create(base({board:['Qh','7s','2c'],heroIP:true}));let chance;
  const walk=n=>{if(n.chance){chance??=n;for(const c of n.children)assert.equal(c.actor,1);}if(!n.terminal)for(const c of n.children)walk(c);};walk(g.tree);
  assert(chance);assert.equal(g.tree.public.board.length,3);assert.equal(g.tree.children[0].public.board.length,3);assert.equal(g.tree.children[0].children[0].chance,true);
});
test('CFR measures a decreasing gap in a full turn game and returns normalized strategies',()=>{
  const g=M.create(base({board:['Qh','7s','2c','9d']})),before=g.accuracy().exploitability;g.step(400);const r=g.result();assert(r.accuracy.exploitability<before*.08);assert(r.accuracy.percentPot<1);
  r.rows.forEach(h=>{near(h.frequencies.reduce((s,x)=>s+x,0),1);assert(h.ev.every(Number.isFinite));});
});
test('blind limp preserves BB option and all further streets',()=>{
  const g=M.create(base({board:[],pot:1.5,round:.5,target:1,stack:5.5,opponentStack:5,heroIP:true,limpOption:true}));
  const call=g.tree.children[g.tree.actions.findIndex(a=>a.type==='call')];assert.equal(call.actor,1);assert.equal(call.chance,undefined);assert.equal(call.actions[0].type,'check');assert.equal(call.children[0].chance,true);assert(g.tree.actions.some(a=>a.type==='raise'));
});
test('replay input uses only the contemporaneous observation',()=>{
  const h=P.newHand({seed:42}),o=P.observe(h),x=M.fromDecision({observation:o,action:{type:'call'}});assert.deepEqual(x.board,[]);assert.deepEqual(x.hero,o.hole);assert(x.limpOption);assert(x.heroIP);assert(!Object.hasOwn(x,'villain'));
});
test('invalid boards, budgets and excess range sizes are rejected',()=>{
  assert.throws(()=>M.create(base({board:['As','As','2h']})));assert.throws(()=>M.create(base({branches:2})));assert.throws(()=>M.create(base({pot:1,round:1,target:2})));
  assert.throws(()=>M.create(base({board:[],heroRange:'AA,KK,QQ,JJ,AKs'})),/最多/);
  assert.throws(()=>M.create(base({heroRange:'AsKs',villainRange:'AsAh'})),/合法|冲突/);
  assert.throws(()=>M.create(base({board:[],allowRaise:true,sizes:[.5,1],stack:100,opponentStack:100})),/30,000/);
});
