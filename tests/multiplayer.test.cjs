const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../src/multiplayer.js'),P=require('../src/poker.js'),F=require('../src/preflop.js');
const cfg=(players=6)=>({players,stack:20,open:2.5,isolate:4,reraise:3,seed:42});
const take=(s,type,c,last=false)=>{const choices=M.actions(s,c).map((a,i)=>({a,i})).filter(x=>x.a.type===type),x=last?choices.at(-1):choices[0];assert(x);return M.advance(s,x.a,c,x.i);};
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('6 and 9 seats have their own positions, blind contributions, and full action order',()=>{
  for(const n of [6,9]){const s=M.start(cfg(n));assert.equal(s.actor,0);assert.equal(s.pending.length,n);assert.equal(s.paid[n-2],.5);assert.equal(s.paid[n-1],1);assert.equal(s.paid[0],0);assert.equal(M.seats[n][n-3],'BTN');assert(!M.actions(s,cfg(n)).some(a=>a.type==='call'));}
});
test('SB limp keeps the BB option while everyone folding wins the blinds immediately',()=>{
  const c=cfg();let s=M.start(c);while(s.actor<4)s=take(s,'fold',c);const folded=take(s,'fold',c);assert(folded.terminal);near(M.payoff(folded,Array(6).fill(1),5),.5);
  s=take(s,'call',c);assert.equal(s.actor,5);assert.equal(M.actions(s,c)[0].type,'check');s=take(s,'check',c);assert(s.terminal);
});
test('multiple callers stay in the pot, folded money remains, and all payoffs sum to zero',()=>{
  const c=cfg();let s=M.start(c);for(const a of ['raise','call','call','fold','fold','call'])s=take(s,a,c);
  assert(s.terminal);near(s.paid.reduce((a,b)=>a+b,0),10.5);const scores=[1,3,3,100,100,2],values=scores.map((_,i)=>M.payoff(s,scores,i));near(values.reduce((a,b)=>a+b,0),0);near(values[1],2.75);near(values[2],2.75);near(values[4],-.5);near(values[3],0);
});
test('a re-raise reopens action for prior callers and respects the two-raise model cap',()=>{
  const c=cfg();let s=M.start(c);s=take(s,'raise',c);s=take(s,'call',c);s=take(s,'raise',c);assert.equal(s.target,7.5);assert.deepEqual(s.pending,[3,4,5,0,1]);assert.equal(s.raises,2);
  while(!s.terminal){assert(!M.actions(s,c).some(a=>a.type==='raise'));s=take(s,'call',c);}assert(s.paid.every(p=>p===7.5));
});
test('all-in multiway calls and ties conserve chips without using folded players as winners',()=>{
  const c=cfg(9);let s=take(M.start(c),'raise',c,true);while(!s.terminal)s=take(s,s.actor%2?'fold':'call',c);
  const scores=Array(9).fill(10),values=scores.map((_,i)=>M.payoff(s,scores,i));near(values.reduce((a,b)=>a+b,0),0);assert.equal(s.paid[8],20);assert.equal(s.paid[7],.5);
});
test('all dealt cards including folded seats are unique and forced hand classes preserve suit types',()=>{
  for(const n of [6,9]){const rng=P.random(42);for(let h=0;h<169;h++){const d=M.deal(n,rng,n-1,h);assert.equal(new Set([...d.holes.flat(),...d.board]).size,n*2+5);assert.equal(d.types[n-1],h);assert.equal(M.handClass(d.holes[n-1]),h);}}
});
test('scene paths retain every preceding action and reject impossible seats or completed lines',()=>{
  const g=M.create(cfg(9));assert.equal(g.scenePath(6,'first'),'000000');const p=g.scenePath(8,'open',0),s=g.stateAt(p);assert.equal(s.actor,8);assert.equal(s.target,2.5);assert.equal(g.history(p).length,8);assert.equal(g.stateAt(g.scenePath(5,'threebet',7)).actor,5);
  assert.throws(()=>g.scenePath(8,'first'));assert.throws(()=>g.scenePath(0,'open',5));assert.throws(()=>g.stateAt('3'.repeat(50)));assert.throws(()=>M.create({...cfg(),players:2}));assert.throws(()=>F.create({...cfg()},{}),/仅支持 2 人桌/);
});
test('conditional training covers all 169 classes and averages the correct remaining players',()=>{
  const g=M.create(cfg(9));g.step(18000);const path=g.scenePath(8,'open',0);g.focus(path,36000);const r=g.inspect(path,32);
  assert.equal(r.rows.length,169);assert.equal(r.covered,169);assert(r.rows[0].updates>20&&r.rows[0].averages>20);assert(r.rows[0].frequencies[0]<.05);
  r.rows.forEach(row=>{near(row.frequencies.reduce((a,b)=>a+b,0),1);assert(row.ev.every(v=>v===null||Number.isFinite(v)));assert(row.ess>=0&&row.ess<=32+1e-7);near(row.ev[0],0);});
  assert.equal(g.metadata().accuracy,null);assert.equal(g.metadata().players,9);assert.equal(g.metadata().model,'multiplayer-preflop-showdown');
  for(const node of g.nodes.values()){assert(!Object.hasOwn(node.state,'holes'));assert(!Object.hasOwn(node.state,'board'));for(const h of node.infos.keys())assert(Number.isInteger(h)&&h>=0&&h<169);}
});
test('fixed-seed learning is reproducible and 6-seat/9-seat computations are distinct',()=>{
  const a=M.create(cfg()),b=M.create(cfg()),c=M.create(cfg(9));for(const g of [a,b,c])g.step(3600);
  const ar=a.inspect('',32),br=b.inspect('',32),cr=c.inspect('',32);assert.deepEqual(ar,br);assert.notDeepEqual(ar.rows.map(r=>r.frequencies),cr.rows.map(r=>r.frequencies));
});
test('three-player focused training evaluates both blind responses to every opening action',()=>{
  const g=M.create(cfg()),path=g.scenePath(3,'first');g.focus(path,1);
  for(const suffix of ['1','2']){const node=g.nodes.get(path+suffix);assert(node);assert.equal(node.state.actor,4);assert.equal(node.infos.size,1);const info=[...node.infos.values()][0];assert(info.updates>0&&info.averages>0);assert(info.sum.reduce((a,b)=>a+b,0)>0);}
});
test('averaged runouts preserve pot shares for every surviving subset and exclude folded seats',()=>{
  for(const n of [6,9]){const rng=P.random(12),d=M.deal(n,rng),live=[n-3,n-2,n-1];M.averageRunouts(d,live,rng,1);
    assert.equal(d.shares.size,7);for(const [folded,shares] of d.shares){near(shares.reduce((a,b)=>a+b,0),1);const survivors=live.filter(p=>!(folded&(1<<p))),best=Math.max(...survivors.map(p=>d.scores[p]));for(let p=0;p<n;p++){if(folded&(1<<p))assert.equal(shares[p],0);else assert.equal(shares[p]>0,d.scores[p]===best);}}
    M.averageRunouts(d,live,rng);for(const [folded,shares] of d.shares){near(shares.reduce((a,b)=>a+b,0),1);assert(shares.every(x=>x>=0&&x<=1));shares.forEach((x,p)=>{if(folded&(1<<p))assert.equal(x,0);});}
  }
});
function repeats(){return [1,2,3].map(seed=>({version:2,model:'multiplayer-preflop-showdown',players:6,config:{...cfg(),seed},limited:false,node:{path:'000',actions:[{type:'fold'},{type:'raise',to:2.5}],rows:F.classes.map(hand=>({hand,frequencies:[.1,.9],ev:[0,0],stderr:[0,.1],trained:true,updates:200,averages:200,ess:150}))}}));}
test('one run or repeated identical seeds cannot be labelled independently checked',()=>{
  const r=repeats();assert.equal(M.compareRuns(r.slice(0,1)).counts.unverified,169);r.forEach(x=>x.config.seed=1);assert.equal(M.compareRuns(r).counts.unverified,169);assert.equal(M.compareRuns(r).nashCertified,false);
});
test('large inter-run frequency reversals are withheld even when every hand was trained',()=>{
  const r=repeats(),i=F.classes.indexOf('JTs');r[0].node.rows[i].frequencies=[.98,.02];r[1].node.rows[i].frequencies=[.05,.95];
  const q=M.compareRuns(r);assert.equal(q.rows[i].status,'disagreement');assert(q.rows[i].spread>.9);assert.equal(q.counts.similar,168);
});
test('repeatability requires sufficient samples and flags clear EV contradictions',()=>{
  const r=repeats();r[1].node.rows[0].ess=2;r[2].node.rows[1].updates=3;r[0].node.rows[2].ev=[0,-10];r[0].node.rows[2].stderr=[0,.01];
  const q=M.compareRuns(r);assert.equal(q.rows[0].status,'insufficient');assert.equal(q.rows[1].status,'insufficient');assert.equal(q.rows[2].status,'ev-review');assert.equal(q.counts.similar,166);assert.equal(q.nashCertified,false);
});
test('independent comparison rejects a different stack, node, or hand mapping',()=>{
  const a=repeats();a[1].config.stack=40;assert.throws(()=>M.compareRuns(a));
  const b=repeats();b[2].node.path='00';assert.throws(()=>M.compareRuns(b));
  const c=repeats();c[1].node.rows.reverse();assert.throws(()=>M.compareRuns(c));
});
