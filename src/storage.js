(function(root){
  'use strict';
  function merge(current,input,{core,data,poker}){
    if(!input||input.version!==1||!Array.isArray(input.events)||input.events.length>30000)throw Error('这不是可识别的 RIVER 记录文件。');
    const imported=input.events.map(x=>{
      const base=data.questions.find(q=>q.id===(x.baseId||x.id?.replace(/-v$/,'')));
      if(!base||!Number.isFinite(x.at)||x.at<0||!['sure','unsure','guess'].includes(x.confidence))throw Error('记录中包含无效的题目或时间。');
      const isVariant=x.id===`${base.id}-v`,q=isVariant?core.variant(base):base;
      if(x.id!==q.id||!core.choices(q).some(c=>c.id===x.answer))throw Error('记录中的答案与题目不匹配。');
      const grade=core.grade(q,x.answer);
      return {id:q.id,baseId:base.id,kind:q.kind,answer:x.answer,correct:grade.correct,evLoss:grade.evLoss,at:x.at,confidence:x.confidence,hint:!!x.hint,isVariant,isReview:!!x.isReview,mode:['daily','review','odds','catch','bluff'].includes(x.mode)?x.mode:q.kind,...(x.sessionEnd?{sessionEnd:true}:{}),...(['price','hand','guess'].includes(x.reason)?{reason:x.reason}:{})};
    });
    const incomingHands=input.table?.history||[];
    const incomingEquity=input.equity?.events||[];
    if(!Array.isArray(incomingEquity)||incomingEquity.length>300)throw Error('胜率练习记录格式不正确。');
    const equityEngine=root.RiverEquity||(typeof require==='function'?require('./equity.js'):null);
    const importedEquity=incomingEquity.map(x=>equityEngine.normalizeRecord(x));
    if(!Array.isArray(incomingHands)||incomingHands.length>100)throw Error('牌局记录格式不正确。');
    const validCard=c=>typeof c==='string'&&/^[2-9TJQKA][shdc]$/.test(c);
    const chip=n=>Number.isInteger(n)&&n>=0&&n<=100000000;
    const street=n=>Number.isInteger(n)&&n>=0&&n<=3;
    for(const h of incomingHands){
      try{
        poker.invariant(h);
        if(h.players.length!==2||h.players.some(p=>p.hole.length!==2||!p.hole.every(validCard)||![p.stack,p.initial,p.round,p.total].every(chip))||![...h.deck,...h.burned].every(validCard)||!Object.hasOwn(poker.PROFILES,h.profile))throw Error();
        if(h.status!=='complete'||!/^\d+-\d+$/.test(h.id)||!Number.isInteger(h.number)||h.number<1||!poker.PROFILES[h.profile]||!['fold','showdown'].includes(h.reason)||!street(h.street)||!Array.isArray(h.log)||h.log.length>300||!Array.isArray(h.decisions)||h.decisions.length>150||!Number.isFinite(h.completedAt)||!Array.isArray(h.net)||h.net.length!==2||!h.net.every(Number.isFinite))throw Error();
        if(!Array.isArray(h.board)||h.board.some(c=>!validCard(c))||![0,3,4,5].includes(h.board.length))throw Error();
        if(h.reason==='showdown'&&(!h.ranks||h.ranks.some(r=>!poker.LABELS.includes(r.label))))throw Error();
        for(const x of h.log)if(!street(x.street)||!['blind','raise','call','check','fold','refund','deal','result'].includes(x.action)||(x.amount!==undefined&&!chip(x.amount))||(x.to!==undefined&&!chip(x.to)))throw Error();
        for(const d of h.decisions){const o=d.observation;if(!o||!street(o.street)||!o.hole?.every(validCard)||o.hole.length!==2||!o.board?.every(validCard)||![0,3,4,5].includes(o.board.length)||![o.pot,o.stack,o.legal?.call].every(chip)||!['fold','call','check','raise'].includes(d.action?.type)||(d.action.type==='raise'&&!chip(d.action.to))||typeof d.intent!=='string'||d.intent.length>200||!Array.isArray(d.coach?.notes)||d.coach.notes.length>10||d.coach.notes.some(n=>typeof n!=='string'||n.length>2000)||typeof d.coach.basis!=='string')throw Error();}
      }catch(_){throw Error('牌局记录不完整或格式不正确，尚未导入任何数据。');}
    }
    const key=x=>`${x.id}|${x.at}|${x.mode}`,eventMap=new Map(current.events.map(x=>[key(x),x]));let addedEvents=0;
    for(const x of imported)if(!eventMap.has(key(x))){eventMap.set(key(x),x);addedEvents++;}
    const events=[...eventMap.values()].sort((a,b)=>a.at-b.at);let review={};for(const x of events)review=core.queue(review,x);
    const local=current.table||{profile:'balanced',number:0,hand:null,history:[],completed:0,mode:'coach'};
    const handMap=new Map(local.history.map(h=>[h.id,h]));let addedHands=0;
    for(const h of incomingHands)if(!handMap.has(h.id)){const importedHand=JSON.parse(JSON.stringify(h));for(const d of importedHand.decisions)delete d.gto;handMap.set(h.id,importedHand);addedHands++;}
    const history=[...handMap.values()].sort((a,b)=>b.completedAt-a.completedAt).slice(0,100);
    const read=[...new Set([...current.read,...(Array.isArray(input.read)?input.read:[])])].filter(id=>data.tracks.some(t=>t.id===id));
    const localEquity=current.equity||{settings:{stage:'all',target:0},session:null,events:[]};
    const equityMap=new Map(localEquity.events.map(x=>[x.id,x]));let addedEquity=0;
    for(const x of importedEquity)if(!equityMap.has(x.id)){equityMap.set(x.id,x);addedEquity++;}
    const equityEvents=[...equityMap.values()].sort((a,b)=>a.at-b.at).slice(-300);
    return {db:{...current,events,review,read,equity:{...localEquity,events:equityEvents},table:{...local,history,number:Math.max(local.number,...history.map(h=>h.number)),completed:local.completed+addedHands}},addedEvents,addedHands,addedEquity};
  }
  root.RiverStorage={merge};if(typeof module!=='undefined'&&module.exports)module.exports=root.RiverStorage;
})(typeof window==='undefined'?globalThis:window);
