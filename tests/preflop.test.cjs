const {test}=require('node:test'),assert=require('node:assert/strict');
const F=require('../src/preflop.js'),D=require('../src/preflop-equity.js');
const config={stack:20,open:2.5,isolate:4,reraise:3};
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
test('169 matrix cells cover all 1326 physical hands exactly once',()=>{
  assert.equal(F.classes.length,169);assert.equal(new Set(F.classes).size,169);
  assert.equal(F.classes[0],'AA');assert.equal(F.classes[1],'AKs');assert.equal(F.classes[13],'AKo');assert.equal(F.classes[168],'22');
  const cards=F.classes.flatMap(F.combos);assert.equal(cards.length,1326);assert.equal(new Set(cards.map(x=>x.slice().sort().join(''))).size,1326);
  assert.equal(F.combos('AA').length,6);assert.equal(F.combos('AKs').length,4);assert.equal(F.combos('AKo').length,12);
});
test('card removal yields normalized conditional priors and symmetric joint deals',()=>{
  const {chance}=F.matrix(D),n=169;
  F.classes.forEach((h,i)=>{near(chance.slice(i*n,(i+1)*n).reduce((a,b)=>a+b,0),1);
    F.classes.forEach((k,j)=>near(F.combos(h).length*chance[i*n+j],F.combos(k).length*chance[j*n+i]));
  });
  near(chance[0],1/1225); // Given AA, just the two remaining aces make another AA.
  near(chance[14],6/1225); // Holding AA does not remove any KK.
});
test('sampled showdown table respects zero sum, ties, and strong-hand sanity checks',()=>{
  const {equity}=F.matrix(D),n=169,at=(a,b)=>equity[F.classes.indexOf(a)*n+F.classes.indexOf(b)];
  assert.equal(D.samplesPerPair,2048);assert.equal(D.upper.length,14196);
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)near(equity[i*n+j]+equity[j*n+i],1);
  F.classes.forEach(h=>near(at(h,h),.5));
  assert(at('AA','KK')>.78&&at('AA','KK')<.84);assert(at('AA','72o')>.84&&at('AA','72o')<.93);
});
test('tree preserves the BB limp option and clearly terminates every later call',()=>{
  for(const stack of [5,10,20,40,100]){
    const {rootNode,nodes}=F.tree({...config,stack});assert.equal(rootNode.actor,0);assert.deepEqual(rootNode.paid,[.5,1]);
    const limp=rootNode.children[1];assert.equal(limp.actor,1);assert.equal(limp.actions[0].type,'check');assert(limp.children[0].terminal);
    for(const node of nodes){assert(node.raises<=2);node.actions.forEach((a,i)=>{
      const child=node.children[i];if(a.type==='raise'){assert(a.to<=stack);assert(a.to>node.paid[1-node.actor]);assert.equal(child.actor,1-node.actor);assert.equal(child.raises,node.raises+1);}
      if(a.type==='call'&&node!==rootNode){assert(child.terminal);assert.equal(child.winner,null);near(child.paid[0],child.paid[1]);}
    });}
  }
});
test('all-in equity payoffs and fold payoffs use the correct player and pot',()=>{
  const g=F.create(config,D),j=F.classes.indexOf('KK'),reach=new Float64Array(169);reach[j]=1;
  const showdown=g.terminal({winner:null,paid:[20,20]},0,reach);
  near(showdown[0],g.chance[j]*(40*g.equity[j]-20));
  const fold=g.terminal({winner:1,paid:[.5,1]},0,reach);near(fold[0],-.5*g.chance[j]);
  const total=g.terminal({winner:null,paid:[20,20]},0,new Float64Array(169).fill(1));
  near(total.reduce((s,x,i)=>s+x*F.combos(F.classes[i]).length/1326,0),0);
});
test('CFR lowers best-response error and every reachable node has normalized action frequencies',()=>{
  const g=F.create(config,D),before=g.accuracy().exploitability;g.step(300);const r=g.result();
  assert(r.accuracy.exploitability<before*.01);assert(r.accuracy.exploitability<.0075);
  near(r.nodes[0].total,1);assert.equal(r.model,'preflop-showdown');assert.equal(r.classes,169);
  for(const node of r.nodes){assert.equal(node.rows.length,169);near(node.aggregate.reduce((a,b)=>a+b,0),1);
    for(const row of node.rows){near(row.frequencies.reduce((a,b)=>a+b,0),1);assert(row.frequencies.every(x=>x>=0&&x<=1));assert(row.ev.every(Number.isFinite));
      node.actions.forEach((a,i)=>{if(a.type==='fold')near(row.ev[i],0);});
    }
    node.children.forEach((id,a)=>{if(id!==null)near(r.nodes.find(x=>x.id===id).total,node.total*node.aggregate[a]);});
  }
  assert(r.nodes[0].rows[0].frequencies[0]<.001); // AA is not folded at the opening decision.
});
test('opponent actions produce conditional ranges without a manually entered range',()=>{
  const g=F.create(config,D);g.step(100);const r=g.result(),root=r.nodes[0],raised=r.nodes.find(x=>x.id===root.children[2]);
  assert.equal(raised.actor,1);assert(raised.rows[0].mass<1);assert(raised.rows.some(x=>Math.abs(x.mass-raised.rows[0].mass)>.00001));
  assert.notDeepEqual(root.rows[0].frequencies,raised.rows[0].frequencies);
});
test('malformed tables and unsupported scene settings fail before solving',()=>{
  assert.throws(()=>F.combos('BAD'));assert.throws(()=>F.tree({...config,stack:0}));assert.throws(()=>F.tree({...config,open:200}));
  assert.throws(()=>F.matrix({...D,upper:[]}));assert.throws(()=>F.matrix({...D,upper:[NaN,...D.upper.slice(1)]}));
});
test('table size is explicit and a multi-player request cannot silently produce a heads-up chart',()=>{
  const r=F.create(config,D).result();assert.equal(r.config.players,2);assert.equal(r.assumptions.players,2);
  assert.doesNotThrow(()=>F.validate({...config,players:2}));
  for(const players of [3,6,9,0,null,'2']){
    assert.throws(()=>F.tree({...config,players}),/仅支持 2 人桌/);
    assert.throws(()=>F.create({...config,players},D),/仅支持 2 人桌/);
  }
});
