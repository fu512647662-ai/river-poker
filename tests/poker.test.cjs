const {test}=require('node:test');const assert=require('node:assert/strict');const P=require('../src/poker.js');
const cards=s=>s.split(' ');
test('seeded random stream wraps at 32 bits even after six million draws',()=>{
  const seed=20260913,rng=P.random(seed),step=0x6D2B79F5n;
  for(let i=1;i<=6000000;i++){
    const value=rng();
    if(i===1||i===5000000||i===6000000){
      let t=Number((BigInt(seed)+BigInt(i)*step)&0xffffffffn);
      t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);
      assert.equal(value,((t^t>>>14)>>>0)/4294967296);
    }
  }
});
test('hand ranks, kickers and ace-low straight',()=>{
  const cases=[['As Js 9s 6s 3s 2d 4c',5],['As Ks Qs Js Ts 2d 3c',8],['As Ah Ad Ac Ks 2d 3c',7],['As Ah Ad Ks Kh Kd 3c',6],['As 2h 3d 4c 5s Kd Qc',4],['As Ah Kd Kc Qs Qd 3c',2]];
  for(const [str,category]of cases)assert.equal(P.evaluate(cards(str)).category,category);
  assert.ok(P.evaluate(cards('As Ah Ks Qd Jc')).score>P.evaluate(cards('Ac Ad Kh Qc Td')).score);
  assert.ok(P.evaluate(cards('2s 3h 4d 5c 6s')).score>P.evaluate(cards('As 2h 3d 4c 5s')).score);
  assert.equal(P.evaluate(cards('As Ks Qs Js Ts 2d 3c')).score,P.evaluate(cards('As Ks Qs Js Ts 4d 5c')).score);
  assert.throws(()=>P.evaluate(cards('As As Qs Js Ts')));
});
test('button posts SB and acts first; BB has an option after a limp',()=>{
  let s=P.newHand({seed:1,button:0});assert.equal(s.actor,0);assert.equal(s.players[0].stack,9950);assert.equal(s.players[1].stack,9900);
  s=P.act(s,{type:'call'});assert.equal(s.actor,1);assert.equal(s.street,0);assert.ok(P.legal(s).actions.includes('raise'));
  s=P.act(s,{type:'check'});assert.equal(s.street,1);assert.equal(s.actor,1);assert.equal(s.board.length,3);P.invariant(s);
});
test('raises use the previous full increment, not double the total',()=>{
  let s=P.newHand({seed:2});s=P.act(s,{type:'raise',to:250});assert.equal(P.legal(s).minTo,400);
  s=P.act(s,{type:'raise',to:600});assert.equal(P.legal(s).minTo,950);
  const before=JSON.stringify(s);assert.throws(()=>P.act(s,{type:'raise',to:700}));assert.equal(JSON.stringify(s),before);
});
test('fold settles the hand and returns the uncalled portion',()=>{
  const s=P.act(P.newHand({seed:3}),{type:'fold'});assert.equal(s.status,'complete');assert.deepEqual(s.net,[-50,50]);assert.equal(s.potWon,100);P.invariant(s);
});
test('all-in call runs the board and conserves all chips',()=>{
  let s=P.newHand({seed:4});s=P.act(s,{type:'raise',to:10000});assert.ok(!P.legal(s).actions.includes('raise'));s=P.act(s,{type:'call'});
  assert.equal(s.status,'complete');assert.equal(s.board.length,5);assert.equal(s.potWon,20000);P.invariant(s);
});
test('short all-in is legal and unmatched chips are refunded',()=>{
  let s=P.newHand({seed:5,stacks:[10000,375]});s=P.act(s,{type:'raise',to:300});assert.equal(P.legal(s).minTo,375);
  s=P.act(s,{type:'raise',to:375});s=P.act(s,{type:'call'});assert.equal(s.potWon,750);P.invariant(s);
  s=P.newHand({seed:6,stacks:[10000,2000]});s=P.act(s,{type:'raise',to:10000});s=P.act(s,{type:'call'});assert.equal(s.potWon,4000);assert.ok(s.log.some(x=>x.action==='refund'&&x.amount===8000));P.invariant(s);
});
test('check through four streets ends at showdown with correct order',()=>{
  let s=P.act(P.newHand({seed:7,button:1}),{type:'call'});s=P.act(s,{type:'check'});
  for(let street=1;street<=3;street++){assert.equal(s.actor,0);s=P.act(s,{type:'check'});assert.equal(s.actor,1);s=P.act(s,{type:'check'});}
  assert.equal(s.status,'complete');assert.equal(s.potWon,200);P.invariant(s);
});
test('board royal flush splits the pot',()=>{
  let s=P.newHand({seed:9});s=P.act(s,{type:'call'});s=P.act(s,{type:'check'});
  s.street=3;s.board=cards('As Ks Qs Js Ts');s.players[0].hole=cards('2d 3d');s.players[1].hole=cards('4c 5c');s.burned=[];s.deck=P.deck().filter(c=>![...s.board,...s.players.flatMap(p=>p.hole)].includes(c));
  s=P.act(s,{type:'check'});s=P.act(s,{type:'check'});assert.equal(s.winner,null);assert.deepEqual(s.net,[0,0]);P.invariant(s);
});
test('equity handles a guaranteed win and a board-only split',()=>{
  assert.equal(P.equity(cards('As Ks'),cards('Qs Js Ts 2d 3c'),{samples:30}).equity,1);
  assert.equal(P.equity(cards('2d 3d'),cards('As Ks Qs Js Ts'),{samples:30}).equity,.5);
});
test('bot observation does not expose opponent cards or future deck',()=>{
  const s=P.newHand({seed:17,button:1}),a=P.observe(s);assert.equal(a.deck,undefined);assert.equal(a.players,undefined);
  const before=P.botAction(a,'balanced',40);s.players[0].hole=['As','Ah'];s.deck.reverse();assert.deepEqual(P.botAction(P.observe(s),'balanced',40),before);
});
test('1,000 legal random games preserve cards and chips and terminate',()=>{
  for(let seed=1;seed<=1000;seed++){
    let s=P.newHand({seed,button:seed%2,stacks:seed%3?[10000,10000]:[3200,8700]});const rng=P.random(seed+5000);let n=0;
    while(s.status==='active'){
      P.invariant(s);const l=P.legal(s);let type=l.actions[Math.floor(rng()*l.actions.length)],to;
      if(type==='raise')to=rng()<.12?l.maxTo:Math.min(l.maxTo,l.minTo+Math.floor(rng()*1000));
      s=P.act(s,{type,to});assert.ok(++n<150,'Hand must finish');
    }
    P.invariant(s);
  }
});
