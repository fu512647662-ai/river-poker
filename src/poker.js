/* No-limit heads-up Hold'em. All chip amounts are integers: 100 = 1 bb. */
(function(root){
  'use strict';
  const RANKS='23456789TJQKA', SUITS='shdc', STREETS=['翻前','翻牌','转牌','河牌'];
  const LABELS=['高牌','一对','两对','三条','顺子','同花','葫芦','四条','同花顺'];
  const deck=()=>[...RANKS].flatMap(r=>[...SUITS].map(s=>r+s));
  function random(seed){let n=seed>>>0;return()=>{n=(n+0x6D2B79F5)>>>0;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
  function shuffle(cards,rng){for(let i=cards.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[cards[i],cards[j]]=[cards[j],cards[i]];}return cards;}
  function straight(ranks){const values=new Set(ranks);if(values.has(14))values.add(1);for(let high=14;high>=5;high--){if([0,1,2,3,4].every(d=>values.has(high-d)))return high;}return 0;}
  function evaluate(cards){
    if(!Array.isArray(cards)||cards.length<5||cards.length>7||new Set(cards).size!==cards.length||cards.some(c=>!deckSet.has(c)))throw Error('需要 5–7 张不重复的有效牌');
    const counts={},suits={};for(const c of cards){const r=RANKS.indexOf(c[0])+2;counts[r]=(counts[r]||0)+1;(suits[c[1]]||=[]).push(r);}
    const ranks=Object.keys(counts).map(Number).sort((a,b)=>b-a);
    const ofCount=n=>ranks.filter(r=>counts[r]>=n);
    const flush=Object.values(suits).find(s=>s.length>=5)?.sort((a,b)=>b-a);
    const trips=ofCount(3),pairs=ofCount(2),four=ofCount(4),s=straight(ranks),sf=flush?straight(flush):0;
    let category,kickers;
    if(sf){category=8;kickers=[sf];}
    else if(four.length){category=7;kickers=[four[0],...ranks.filter(r=>r!==four[0]).slice(0,1)];}
    else if(trips.length&&pairs.some(r=>r!==trips[0])){category=6;kickers=[trips[0],pairs.find(r=>r!==trips[0])];}
    else if(flush){category=5;kickers=flush.slice(0,5);}
    else if(s){category=4;kickers=[s];}
    else if(trips.length){category=3;kickers=[trips[0],...ranks.filter(r=>r!==trips[0]).slice(0,2)];}
    else if(pairs.length>=2){category=2;kickers=[...pairs.slice(0,2),ranks.find(r=>!pairs.slice(0,2).includes(r))];}
    else if(pairs.length){category=1;kickers=[pairs[0],...ranks.filter(r=>r!==pairs[0]).slice(0,3)];}
    else{category=0;kickers=ranks.slice(0,5);}
    const padded=[...kickers];while(padded.length<5)padded.push(0);
    return {category,kickers,label:LABELS[category],score:[category,...padded].reduce((a,b)=>a*15+b,0)};
  }
  const deckSet=new Set(deck());
  const sum=s=>s.players.reduce((n,p)=>n+p.total,0);
  function log(s,event){s.log.push({index:s.log.length,street:s.street,board:[...s.board],...event});}
  function post(s,p,amount){const n=Math.min(s.players[p].stack,amount);s.players[p].stack-=n;s.players[p].round+=n;s.players[p].total+=n;log(s,{actor:p,action:'blind',amount:n,to:n,pot:sum(s)});}
  function newHand({seed=Date.now()>>>0,button=0,stacks=[10000,10000],number=1}={}){
    if(![0,1].includes(button)||stacks.length!==2||stacks.some(n=>!Number.isInteger(n)||n<100))throw Error('无效的牌桌设置');
    const s={version:1,id:`${seed}-${number}`,number,seed,button,street:0,board:[],burned:[],deck:shuffle(deck(),random(seed)),players:stacks.map(stack=>({stack,initial:stack,round:0,total:0,hole:[],folded:false})),target:100,lastRaise:100,actor:button,pending:[button,1-button],status:'active',log:[],decisions:[],payouts:[0,0],potWon:0};
    for(let i=0;i<2;i++){s.players[1-button].hole.push(s.deck.pop());s.players[button].hole.push(s.deck.pop());}
    post(s,button,50);post(s,1-button,100);
    return s;
  }
  function legal(s,actor=s.actor){
    if(s.status!=='active'||actor!==s.actor)return {actions:[]};
    const p=s.players[actor],o=s.players[1-actor],due=Math.max(0,s.target-p.round),call=Math.min(p.stack,due);
    const maxTo=p.stack+p.round,minTo=s.target===0?100:s.target+s.lastRaise;
    const canRaise=p.stack>due&&o.stack>0&&o.stack+o.round>s.target;
    return {actions:[...(due?['fold','call']:['check']),...(canRaise?['raise']:[])],call,due,minTo:Math.min(minTo,maxTo),fullMinTo:minTo,maxTo,canRaise};
  }
  function refund(s){
    const diff=s.players[0].total-s.players[1].total;
    if(diff){const p=diff>0?0:1,n=Math.abs(diff);s.players[p].total-=n;s.players[p].round-=n;s.players[p].stack+=n;log(s,{actor:p,action:'refund',amount:n});}
  }
  function finish(s,winner,reason){
    refund(s);const pot=sum(s);s.potWon=pot;s.status='complete';s.actor=null;s.pending=[];s.reason=reason;s.winner=winner;
    if(winner===null){s.payouts=[Math.floor(pot/2),Math.floor(pot/2)];s.payouts[1-s.button]+=pot%2;}
    else s.payouts[winner]=pot;
    s.players.forEach((p,i)=>p.stack+=s.payouts[i]);
    s.net=s.players.map(p=>p.stack-p.initial);log(s,{action:'result',winner,amount:pot,reason});
  }
  function showdown(s){const a=evaluate([...s.players[0].hole,...s.board]),b=evaluate([...s.players[1].hole,...s.board]);s.ranks=[a,b];finish(s,a.score===b.score?null:a.score>b.score?0:1,'showdown');}
  function nextStreet(s){
    s.street++;s.burned.push(s.deck.pop());const count=s.street===1?3:1;for(let i=0;i<count;i++)s.board.push(s.deck.pop());
    s.players.forEach(p=>p.round=0);s.target=0;s.lastRaise=100;s.actor=1-s.button;s.pending=[1-s.button,s.button];log(s,{action:'deal'});
  }
  function runout(s){while(s.street<3)nextStreet(s);showdown(s);}
  function act(state,action){
    const l=legal(state),actor=state.actor;if(!l.actions.includes(action.type))throw Error('当前不能执行这个动作');
    if(action.type==='raise'&&(!Number.isInteger(action.to)||action.to<l.minTo||action.to>l.maxTo))throw Error('下注金额超出合法范围');
    const s=JSON.parse(JSON.stringify(state)),p=s.players[actor],other=1-actor,potBefore=sum(s);let amount=0;
    if(action.type==='fold'){p.folded=true;log(s,{actor,action:'fold',amount:0,potBefore,callDue:l.call});finish(s,other,'fold');return s;}
    if(action.type==='call')amount=l.call;
    if(action.type==='raise')amount=action.to-p.round;
    p.stack-=amount;p.round+=amount;p.total+=amount;
    log(s,{actor,action:action.type,amount,to:p.round,potBefore,callDue:l.call,allIn:p.stack===0});
    if(action.type==='raise'){
      const increment=p.round-s.target;if(increment>=s.lastRaise)s.lastRaise=increment;
      s.target=p.round;s.pending=[other];
    }else s.pending=s.pending.filter(n=>n!==actor);
    const matched=s.players[0].round===s.players[1].round;
    if(s.players.some(x=>x.stack===0)&&(matched||s.pending.every(i=>s.players[i].stack===0))){refund(s);runout(s);return s;}
    if(s.pending.length===0){if(s.street===3)showdown(s);else nextStreet(s);}
    else s.actor=s.pending[0];
    return s;
  }
  function equity(hole,board,{samples=240,seed=1}={}){
    const known=[...hole,...board];if(hole.length!==2||board.length>5||new Set(known).size!==known.length||known.some(c=>!deckSet.has(c)))throw Error('无效的已知牌');
    const available=deck().filter(c=>!known.includes(c)),rng=random(seed),missing=5-board.length;let wins=0,ties=0;
    for(let i=0;i<samples;i++){
      const pool=[...available];for(let j=0;j<missing+2;j++){const k=j+Math.floor(rng()*(pool.length-j));[pool[j],pool[k]]=[pool[k],pool[j]];}
      const fullBoard=[...board,...pool.slice(2,2+missing)];
      const a=evaluate([...hole,...fullBoard]).score,b=evaluate([...pool.slice(0,2),...fullBoard]).score;
      if(a>b)wins++;else if(a===b)ties++;
    }
    return {equity:(wins+ties/2)/samples,samples,wins,ties};
  }
  function observe(s,actor=s.actor){return {hole:[...s.players[actor].hole],board:[...s.board],street:s.street,position:actor===s.button?'BTN / SB':'BB',pot:sum(s),stack:s.players[actor].stack,opponentStack:s.players[1-actor].stack,round:s.players[actor].round,target:s.target,legal:legal(s,actor),seed:(s.seed+s.log.length*7919)>>>0};}
  const PROFILES={
    balanced:{name:'稳健型',description:'入池较克制，通常以较强牌下注。',minEquity:.43,aggression:.63,bluff:.08,callMargin:.13},
    loose:{name:'跟注型',description:'愿意用更宽的范围继续，较少主动加注。',minEquity:.32,aggression:.72,bluff:.025,callMargin:.04},
    aggressive:{name:'进攻型',description:'主动下注更频繁，也会使用一些诈唬。',minEquity:.39,aggression:.56,bluff:.2,callMargin:.1}
  };
  function botAction(o,profile='balanced',samples=180){
    const p=PROFILES[profile]||PROFILES.balanced,l=o.legal,rng=random(o.seed^0xA5A5),eq=equity(o.hole,o.board,{samples,seed:o.seed}).equity;
    const price=l.call/(o.pot+l.call||1),r=rng();
    const raiseTo=()=>{
      const desired=o.street===0?(o.target<=100?250:o.target*3):o.target+Math.max(100,Math.round((o.pot+l.call)*(eq>.8?.75:.5)/50)*50);
      return Math.min(l.maxTo,Math.max(l.minTo,desired));
    };
    if(l.call>0){
      if(l.canRaise&&(eq>.79||(o.street===0&&l.call<=100&&eq>p.aggression)||(eq<.42&&r<p.bluff*.45)))return {type:'raise',to:raiseTo()};
      const minimum=o.street===0?Math.max(p.minEquity,price+p.callMargin):price+p.callMargin;
      return eq>=minimum?{type:'call'}:{type:'fold'};
    }
    if(l.canRaise&&(eq>p.aggression||(eq<.4&&r<p.bluff)))return {type:'raise',to:raiseTo()};
    return {type:'check'};
  }
  function coach(o,action){
    const l=o.legal,price=l.call?l.call/(o.pot+l.call):0;
    const rough=equity(o.hole,o.board,{samples:320,seed:o.seed}).equity;
    const notes=[];
    if(l.call)notes.push(`跟注需投入 ${(l.call/100).toFixed(2).replace(/\.?0+$/,'')} bb；跟注后底池 ${(o.pot+l.call)/100} bb，直接摊牌时的胜率门槛约 ${(price*100).toFixed(1)}%。`);
    else notes.push('当前可以免费过牌。下注前先想清楚：希望更差的牌跟注，还是希望更好的牌弃牌？');
    if(o.street===0)notes.push(o.position==='BTN / SB'?'你在按钮位，翻后最后行动；翻前仍需先作决定。':'你在大盲位，翻后先行动；面对加注要考虑后续几条街的难度。');
    else if(o.street<3)notes.push('尚有后续公共牌和下注。底池赔率只是起点，也要考虑后续投入与胜率能否兑现。');
    else notes.push('河牌没有后续发牌。抓诈时要数对手可能的价值牌与诈唬，不只看自己有没有一对。');
    if(action?.type==='raise')notes.push(`本轮下注至 ${action.to/100} bb。复盘时检查这个尺度是否符合你当时的下注目的。`);
    if(action?.type==='fold'&&rough>.7)notes.push('你对随机手牌的牌力较高，但面对有选择的下注范围，仍需要单独判断；这不是自动判定弃牌错误。');
    return {price,rough,samples:320,notes,basis:'胜率估算针对均匀随机手牌，不是对手真实范围或 GTO 建议。'};
  }
  function invariant(s){
    if(s.players.some(p=>!Number.isInteger(p.stack)||p.stack<0||p.round<0||p.total<0))throw Error('筹码状态错误');
    const total=s.players.reduce((n,p)=>n+p.stack,0)+(s.status==='active'?sum(s):0),initial=s.players.reduce((n,p)=>n+p.initial,0);
    if(total!==initial)throw Error(`筹码不守恒 ${total}/${initial}`);
    const cards=[...s.deck,...s.burned,...s.board,...s.players.flatMap(p=>p.hole)];
    if(cards.length!==52||new Set(cards).size!==52)throw Error('牌堆状态错误');
    if(s.status==='active'&&!legal(s).actions.length)throw Error('牌局无法继续');
    return true;
  }
  const api={RANKS,STREETS,LABELS,PROFILES,deck,random,shuffle,evaluate,newHand,legal,act,equity,observe,botAction,coach,invariant,pot:sum};
  root.RiverPoker=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
