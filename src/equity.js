(function(root){
  'use strict';
  const P=root.RiverPoker||(typeof require==='function'?require('./poker.js'):null);
  const valid=c=>typeof c==='string'&&/^[2-9TJQKA][shdc]$/.test(c);
  const stage=q=>({0:'preflop',3:'flop',4:'turn'})[q.board.length];
  function validate(q){
    if(!q||!Array.isArray(q.a)||!Array.isArray(q.b)||!Array.isArray(q.board)||q.a.length!==2||q.b.length!==2||![0,3,4].includes(q.board.length))throw Error('请选择两手完整底牌，以及翻前、翻牌或转牌的公共牌。');
    const cards=[...q.a,...q.b,...q.board];if(!cards.every(valid)||new Set(cards).size!==cards.length)throw Error('牌张不完整或有重复，同一张牌只能出现一次。');return true;
  }
  function randomQuestion(which='all',seed=Date.now()>>>0){
    if(!['all','preflop','flop','turn'].includes(which))throw Error('无效的练习阶段。');
    const rng=P.random(seed),s=which==='all'?['preflop','flop','turn'][Math.floor(rng()*3)]:which,d=P.shuffle(P.deck(),rng),count={preflop:0,flop:3,turn:4}[s];
    return {id:'random',title:'自由练习 · 新的两手牌',a:d.slice(0,2),b:d.slice(2,4),board:d.slice(4,4+count),seed,prompt:'估一估，发到河牌后谁更有优势？',lesson:''};
  }
  function cmp(a,b,board){return Math.sign(P.evaluate([...a,...board]).score-P.evaluate([...b,...board]).score);}
  function hasStraight(cards){const set=new Set(cards.map(c=>'23456789TJQKA'.indexOf(c[0])+2));if(set.has(14))set.add(1);for(let hi=14;hi>=5;hi--)if([0,1,2,3,4].every(d=>set.has(hi-d)))return true;return false;}
  function draws(hole,board,available){
    const cards=[...hole,...board],counts={};cards.forEach(c=>counts[c[1]]=(counts[c[1]]||0)+1);
    const flushSuit=Object.keys(counts).find(s=>counts[s]===4),flush=flushSuit?available.filter(c=>c[1]===flushSuit):[];
    const straight=!hasStraight(cards)&&P.evaluate(cards).category<4?available.filter(c=>hasStraight([...cards,c])):[];
    return {flush,straight,overlap:flush.filter(c=>straight.includes(c)),union:[...new Set([...flush,...straight])]};
  }
  function analyse(q,{target=0,samples=50000,seed=q.seed||1717,onProgress=()=>{}}={}){
    validate(q);if(![0,1].includes(target)||!Number.isInteger(samples)||samples<100||samples>200000)throw Error('无效的计算设置。');
    const [a,b]=target?[q.b,q.a]:[q.a,q.b],board=q.board,known=[...a,...b,...board],available=P.deck().filter(c=>!known.includes(c)),n=available.length;
    let wins=0,ties=0,losses=0,total=0;const next=[];
    const record=(result,stats)=>{total++;if(result>0)wins++;else if(result===0)ties++;else losses++;if(stats){stats.total++;if(result>0)stats.wins++;else if(result===0)stats.ties++;else stats.losses++;}};
    if(board.length===0){
      const rng=P.random(seed),pool=[...available];
      for(let t=0;t<samples;t++){
        const swaps=[];for(let i=0;i<5;i++){const j=i+Math.floor(rng()*(n-i));swaps.push(j);[pool[i],pool[j]]=[pool[j],pool[i]];}
        record(cmp(a,b,pool.slice(0,5)));
        for(let i=4;i>=0;i--){const j=swaps[i];[pool[i],pool[j]]=[pool[j],pool[i]];}
        if((t+1)%5000===0)onProgress({done:t+1,total:samples});
      }
    }else{
      for(const c of available)next.push({card:c,lead:cmp(a,b,[...board,c]),wins:0,ties:0,losses:0,total:0});
      if(board.length===4)for(const row of next)record(row.lead,row);
      else for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
        const result=cmp(a,b,[...board,available[i],available[j]]);record(result,next[i]);
        const row=next[j];row.total++;if(result>0)row.wins++;else if(result===0)row.ties++;else row.losses++;
      }
      for(const row of next)row.equity=(row.wins+row.ties/2)/row.total;
    }
    const current=board.length?{comparison:cmp(a,b,board),a:P.evaluate([...a,...board]).label,b:P.evaluate([...b,...board]).label}:null;
    const d=board.length?draws(a,board,available):null;
    if(d){d.notWinning=d.union.filter(c=>next.find(x=>x.card===c).lead<=0);d.winning=d.union.filter(c=>next.find(x=>x.card===c).lead>0);}
    return {version:1,stage:stage(q),exact:board.length>0,total,wins,ties,losses,equity:(wins+ties/2)/total,win:wins/total,tie:ties/total,loss:losses/total,remaining:n,current,draws:d,next,leading:next.filter(x=>x.lead>0).map(x=>x.card),splitting:next.filter(x=>x.lead===0).map(x=>x.card),trailing:next.filter(x=>x.lead<0).map(x=>x.card)};
  }
  function grade(guess,result){if(!Number.isFinite(guess)||guess<0||guess>100)throw Error('胜率请输入 0 到 100。');const error=Math.abs(guess-result.equity*100);return {error,close:error<=5};}
  function advance(q,card,seed=Date.now()>>>0){
    validate(q);if(q.board.length===4)throw Error('转牌之后不再生成新的胜率考题。');
    const available=P.deck().filter(c=>![...q.a,...q.b,...q.board].includes(c));
    if(q.board.length===3&&(!valid(card)||!available.includes(card)))throw Error('请选择一张未出现的转牌。');
    const board=q.board.length===0?P.shuffle(available,P.random(seed)).slice(0,3):[...q.board,card];
    return {...q,id:'follow',title:'同一对手牌，再看下一街',board,seed,prompt:'公共牌变了，重新估计最终胜率。',lesson:''};
  }
  function normalizeRecord(x){
    if(!x||typeof x.id!=='string'||!/^eq-[a-z0-9-]{1,90}$/.test(x.id)||!Number.isFinite(x.at)||x.at<0||![0,1].includes(x.target)||!['curated','random','custom','follow','review'].includes(x.mode))throw Error('胜率练习记录格式不正确。');
    validate(x);if(!Number.isFinite(x.guess)||x.guess<0||x.guess>100||![x.equity,x.win,x.tie].every(n=>Number.isFinite(n)&&n>=0&&n<=1)||x.win+x.tie>1+1e-9||Math.abs(x.equity-x.win-x.tie/2)>1e-8||!Number.isInteger(x.outs)||x.outs<0||x.outs>45||(x.outsGuess!==null&&(!Number.isInteger(x.outsGuess)||x.outsGuess<0||x.outsGuess>45)))throw Error('胜率练习记录包含无效答案。');
    return {id:x.id,at:x.at,a:[...x.a],b:[...x.b],board:[...x.board],target:x.target,mode:x.mode,sourceId:typeof x.sourceId==='string'?x.sourceId.slice(0,100):'',guess:x.guess,outsGuess:x.outsGuess,equity:x.equity,win:x.win,tie:x.tie,outs:x.outs,exact:!!x.exact,error:Math.abs(x.guess-x.equity*100)};
  }
  const api={validate,stage,randomQuestion,analyse,grade,advance,normalizeRecord};root.RiverEquity=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
