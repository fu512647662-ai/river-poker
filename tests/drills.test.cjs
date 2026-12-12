const assert=require('node:assert/strict');
const C=require('../src/core.js'), D=require('../src/data.js');
let checks=0;
const check=(f)=>{f();checks++;};
check(()=>assert.equal(C.analyse({kind:'odds',pot:20,bet:10}).threshold,.25));
check(()=>assert.equal(C.analyse({kind:'odds',pot:20,bet:20}).threshold,1/3));
check(()=>assert.deepEqual(C.analyse({kind:'catch',pot:20,bet:10,value:6,bluffs:2}).best,['call','fold']));
check(()=>assert.deepEqual(C.analyse({kind:'bluff',pot:20,bet:10,folds:1/3}).best,['bet','check']));
check(()=>assert.equal(C.grade({kind:'catch',pot:20,bet:10,value:8,bluffs:4},'fold').evLoss,3.3333));
check(()=>assert.equal(C.grade({kind:'bluff',pot:20,bet:10,folds:.4},'bet').evLoss,0));
check(()=>assert.equal(C.grade({kind:'bluff',pot:20,bet:20,folds:.4},'bet').evLoss,4));
check(()=>assert.throws(()=>C.analyse({kind:'bluff',pot:20,bet:10,folds:2})));
check(()=>assert.throws(()=>C.analyse({kind:'catch',pot:20,bet:10,value:0,bluffs:0})));
for(const base of D.questions){
  for(const q of [base,C.variant(base)]){
    check(()=>assert.equal(new Set([...q.hero,...q.board]).size,7));
    check(()=>assert.equal(new Set(C.choices(q).map(x=>x.label)).size,C.choices(q).length));
    check(()=>assert.ok(C.choices(q).some(x=>C.analyse(q).best.includes(x.id))));
    check(()=>assert.ok(C.analyse(q).best.every(id=>C.grade(q,id).correct)));
    if(q.kind!=='odds')check(()=>assert.ok(C.analyse(q).best.every(id=>C.grade(q,id).evLoss===0)));
    if(q.kind==='catch')check(()=>assert.ok(Math.abs(C.analyse(q).ev-((q.bluffs/(q.value+q.bluffs))*(q.pot+q.bet)-(q.value/(q.value+q.bluffs))*q.bet))<1e-8));
  }
}
let review=C.queue({}, {id:'odds-1',correct:false,at:0});
check(()=>assert.equal(review['odds-1'].due,86400000));
review=C.queue(review,{id:'odds-1-v',baseId:'odds-1',isVariant:true,isReview:true,correct:true,at:100});
check(()=>assert.equal(review['odds-1'].streak,0));
review=C.queue(review,{id:'odds-1',isReview:true,correct:true,at:100});
check(()=>assert.equal(review['odds-1'].due,259200100));
review=C.queue(review,{id:'odds-1',isReview:true,correct:true,at:200});
check(()=>assert.equal(review['odds-1'],undefined));
review=C.queue({}, {id:'catch-1-v',baseId:'catch-1',isVariant:true,correct:false,at:0});
check(()=>assert.equal(review['catch-1'].mistakes,1));
console.log(JSON.stringify({checks,questions:D.questions.length,variants:D.questions.length,result:'passed'}));
