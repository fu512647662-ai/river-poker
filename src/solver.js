/* Finite two-player, zero-sum river subgames. Original CFR+ implementation. */
(function(root){
  'use strict';
  const P=root.RiverPoker||(typeof require==='function'?require('./poker.js'):null);
  const ranks='23456789TJQKA',suits='shdc',validCard=c=>typeof c==='string'&&/^[2-9TJQKA][shdc]$/.test(c);
  const canonical=cards=>[...cards].sort((a,b)=>P.deck().indexOf(a)-P.deck().indexOf(b)).join('');
  function parseRange(text,board,max=128){
    const entries=new Map();
    if(typeof text!=='string'||text.length>12000)throw Error('范围内容过长或格式不正确。');
    for(const token of text.trim().split(/[\s,，;；]+/).filter(Boolean)){
      const parts=token.split(':'),body=parts[0],weight=parts.length===1?1:Number(parts[1]);
      if(parts.length>2||!Number.isFinite(weight)||weight<=0||weight>1)throw Error(`权重应在 0 到 1 之间：${token}`);
      let combos=[];
      if(/^[2-9TJQKA][shdc][2-9TJQKA][shdc]$/.test(body))combos=[[body.slice(0,2),body.slice(2)]];
      else if(/^[2-9TJQKA]{2}[so]?$/.test(body)){
        const [a,b,kind]=body;if(a===b&&kind)throw Error(`对子不需要 s 或 o：${body}`);
        for(let i=0;i<4;i++)for(let j=0;j<4;j++){
          if(a===b&&i>=j||a!==b&&kind==='s'&&i!==j||a!==b&&kind==='o'&&i===j)continue;
          combos.push([a+suits[i],b+suits[j]]);
        }
      }else throw Error(`无法识别 ${body}。例如 AA、AKs、AQo、AsKh:0.5。`);
      for(const cards of combos){
        if(cards[0]===cards[1])throw Error(`手牌不能包含同一张牌：${body}`);
        if(cards.some(c=>board.includes(c)))continue;
        const key=canonical(cards);if(entries.has(key)&&Math.abs(entries.get(key).weight-weight)>1e-12)throw Error(`重复手牌的权重不一致：${key}`);
        entries.set(key,{key,cards:[key.slice(0,2),key.slice(2)],weight});
      }
    }
    if(!entries.size)throw Error('移除公共牌冲突后，范围没有可用组合。');
    if(entries.size>max)throw Error(`范围有 ${entries.size} 个组合，第一版每方最多 ${max} 个。请缩小范围。`);
    const out=[...entries.values()],sum=out.reduce((n,h)=>n+h.weight,0);out.forEach(h=>h.probability=h.weight/sum);return out;
  }
  function prepare(input){
    if(!Array.isArray(input.board)||input.board.length!==5||!input.board.every(validCard)||new Set(input.board).size!==5)throw Error('第一版仅支持五张公共牌已发出的河牌决策。');
    if(!Array.isArray(input.hero)||input.hero.length!==2||!input.hero.every(validCard)||new Set([...input.board,...input.hero]).size!==7)throw Error('你的手牌与公共牌有冲突。');
    const finite=n=>Number.isFinite(n)&&n>=0&&n<=1000000;
    if(![input.pot,input.stack,input.opponentStack,input.round,input.target,input.lastRaise].every(finite)||input.pot<=0||input.stack<=0||input.target<input.round||input.lastRaise<=0)throw Error('底池或筹码信息不完整。');
    if(!Array.isArray(input.sizes)||input.sizes.length<1||input.sizes.length>3||input.sizes.some(x=>!Number.isFinite(x)||x<.1||x>2))throw Error('请输入 1 至 3 个下注尺度，范围为底池的 10% 至 200%。');
    const ranges=[parseRange(input.heroRange,input.board),parseRange(input.villainRange,input.board)];
    if(!ranges[0].some(h=>h.key===canonical(input.hero)))throw Error('你的范围需要包含本次真实手牌。');
    const excess=Math.max(0,input.target-input.round-input.stack),pot=input.pot-excess;
    if(pot<=0)throw Error('有效底池必须大于零。');
    return {input:{...input,pot,target:input.target-excess,unmatched:excess},ranges};
  }
  function buildTree(c){
    let count=0;const nodes=[];
    const terminal=(state,winner=null)=>({terminal:true,winner,invested:state.invested});
    function visit(s){
      const p=s.actor,o=1-p,due=Math.max(0,s.target-s.rounds[p]);
      const node={id:count++,actor:p,actions:[],children:[]};nodes.push(node);
      const push=(action,child)=>{node.actions.push(action);node.children.push(child);};
      if(due){
        push({type:'fold',label:'弃牌'},terminal(s,o));
        const invested=[...s.invested];invested[p]+=Math.min(due,s.stacks[p]);
        push({type:'call',label:`跟注 ${Math.min(due,s.stacks[p])} bb`},terminal({...s,invested}));
      }else{
        push({type:'check',label:'过牌'},s.checks?terminal(s):visit({...s,actor:o,checks:1}));
      }
      const cap=Math.min(s.rounds[p]+s.stacks[p],s.rounds[o]+s.stacks[o]);
      const canRaise=cap>s.target+1e-9&&s.stacks[o]>0&&(!due||c.allowRaise&&s.raises<1);
      if(canRaise){
        const minimum=s.target?s.target+s.lastRaise:1;
        let amounts=due?[s.target*3]:c.sizes.map(f=>(c.pot+s.invested[0]+s.invested[1])*f);
        if(c.allIn)amounts.push(cap);
        if(node.id===0&&c.actual?.type==='raise'&&Number.isFinite(c.actual.to))amounts.push(c.actual.to);
        amounts=[...new Set(amounts.map(n=>Math.round(Math.min(cap,Math.max(Math.min(minimum,cap),n))*100)/100))].sort((a,b)=>a-b);
        for(const to of amounts){
          const paid=to-s.rounds[p],next={...s,actor:o,rounds:[...s.rounds],stacks:[...s.stacks],invested:[...s.invested],target:to,lastRaise:Math.max(s.lastRaise,to-s.target),raises:s.raises+(due?1:0),checks:0};
          next.rounds[p]=to;next.stacks[p]-=paid;next.invested[p]+=paid;
          push({type:'raise',to,label:`${due?'加注至':'下注'} ${to} bb${Math.abs(to-cap)<.001?' · 有效全下':''}`},visit(next));
        }
      }
      return node;
    }
    const tree=visit({actor:0,rounds:[c.round,c.target],stacks:[c.stack,c.opponentStack],invested:[0,0],target:c.target,lastRaise:c.lastRaise,raises:0,checks:c.checkedToHero?1:0});
    return {tree,nodes};
  }
  function create(input){
    const prepared=prepare(input),c=prepared.input,ranges=prepared.ranges,n=ranges.map(r=>r.length),weights=ranges.map(r=>Float64Array.from(r,h=>h.probability));
    const {tree,nodes}=buildTree(c),compatible=new Uint8Array(n[0]*n[1]),signs=new Int8Array(compatible.length);
    const strengths=ranges.map(r=>r.map(h=>P.evaluate([...c.board,...h.cards]).score));
    let chanceMass=0,pairs=0;const marginals=[new Float64Array(n[0]),new Float64Array(n[1])];
    for(let i=0;i<n[0];i++)for(let j=0;j<n[1];j++)if(!ranges[0][i].cards.some(x=>ranges[1][j].cards.includes(x))){
      const k=i*n[1]+j;compatible[k]=1;signs[k]=Math.sign(strengths[0][i]-strengths[1][j]);chanceMass+=weights[0][i]*weights[1][j];pairs++;marginals[0][i]+=weights[1][j];marginals[1][j]+=weights[0][i];
    }
    if(!chanceMass)throw Error('双方范围互相冲突，没有合法的手牌配对。');
    const heroIndex=ranges[0].findIndex(h=>h.key===canonical(c.hero));
    if(!marginals[0][heroIndex])throw Error('对手范围与本次手牌全部冲突。');
    for(const node of nodes){const len=n[node.actor]*node.actions.length;node.regret=new Float64Array(len);node.sum=new Float64Array(len);}
    let iterations=0;
    function policy(node,averaged=false){
      const count=node.actions.length,out=new Float64Array(n[node.actor]*count),source=averaged?node.sum:node.regret;
      for(let i=0;i<n[node.actor];i++){let total=0;for(let a=0;a<count;a++)total+=Math.max(0,source[i*count+a]);for(let a=0;a<count;a++)out[i*count+a]=total?Math.max(0,source[i*count+a])/total:1/count;}
      return out;
    }
    function terminalValues(node,p,opponentReach){
      const out=new Float64Array(n[p]),o=1-p;
      for(let i=0;i<n[p];i++)for(let j=0;j<n[o];j++){
        const k=p===0?i*n[1]+j:j*n[1]+i;if(!compatible[k])continue;
        const sign=node.winner===null?(p===0?signs[k]:-signs[k]):node.winner===p?1:-1;
        const u=sign>0?c.pot/2+node.invested[o]:sign<0?-c.pot/2-node.invested[p]:(node.invested[o]-node.invested[p])/2;
        out[i]+=weights[o][j]*opponentReach[j]*u;
      }
      return out;
    }
    function train(node,p,reach){
      if(node.terminal)return terminalValues(node,p,reach[1-p]);
      const actor=node.actor,count=node.actions.length,strategy=policy(node),values=[],out=new Float64Array(n[p]);
      for(let a=0;a<count;a++){
        const next=[...reach];next[actor]=Float64Array.from(reach[actor],(r,i)=>r*strategy[i*count+a]);
        values[a]=train(node.children[a],p,next);
        for(let i=0;i<n[p];i++)out[i]+=values[a][i]*(actor===p?strategy[i*count+a]:1);
      }
      if(actor===p)for(let i=0;i<n[p];i++)for(let a=0;a<count;a++){
        const k=i*count+a;node.regret[k]=Math.max(0,node.regret[k]+values[a][i]-out[i]);
        node.sum[k]+=iterations*reach[p][i]*strategy[k];
      }
      return out;
    }
    function evaluate(node,p,reach,best=false){
      if(node.terminal)return terminalValues(node,p,reach);
      const actor=node.actor,count=node.actions.length,strategy=policy(node,true),out=new Float64Array(n[p]);
      if(actor===p&&best)out.fill(-Infinity);
      for(let a=0;a<count;a++){
        const next=actor===p?reach:Float64Array.from(reach,(r,j)=>r*strategy[j*count+a]);
        const values=evaluate(node.children[a],p,next,best);
        for(let i=0;i<n[p];i++){
          if(actor===p&&best)out[i]=Math.max(out[i],values[i]);
          else out[i]+=values[i]*(actor===p?strategy[i*count+a]:1);
        }
      }
      return out;
    }
    function rootValue(p,best){const v=evaluate(tree,p,new Float64Array(n[1-p]).fill(1),best);return v.reduce((s,x,i)=>s+x*weights[p][i],0)/chanceMass;}
    function accuracy(){const value=rootValue(0,false),br=[rootValue(0,true),rootValue(1,true)],nashConv=Math.max(0,br[0]+br[1]);return {value,bestResponse:br,nashConv,exploitability:nashConv/2,percentPot:nashConv/2/c.pot*100};}
    function step(count=1){for(let t=0;t<count;t++){iterations++;for(let p=0;p<2;p++)train(tree,p,[new Float64Array(n[0]).fill(1),new Float64Array(n[1]).fill(1)]);}return iterations;}
    function result(){
      const strategy=policy(tree,true),count=tree.actions.length,reach=new Float64Array(n[1]).fill(1);
      const actionValues=tree.children.map(child=>evaluate(child,0,reach));
      const rows=ranges[0].map((h,i)=>({hand:h.key,weight:h.weight,possible:marginals[0][i]>0,frequencies:Array.from({length:count},(_,a)=>strategy[i*count+a]),ev:actionValues.map(v=>marginals[0][i]?v[i]/marginals[0][i]+c.pot/2:null)}));
      const totals=tree.actions.map((_,a)=>rows.reduce((sum,h,i)=>sum+h.frequencies[a]*weights[0][i]*marginals[0][i]/chanceMass,0));
      return {version:1,iterations,accuracy:accuracy(),actions:tree.actions,rows,hero:rows[heroIndex],frequencies:totals,combos:n,pairs,nodes:nodes.length,pot:c.pot,unmatched:c.unmatched,opponentCombos:ranges[1].map(h=>({hand:h.key,weight:h.weight}))};
    }
    return {step,accuracy,result,get iterations(){return iterations;}};
  }
  function fromDecision(d,options={}){
    const o=d.observation,defaultRange='AA,KK,QQ,JJ,TT,99,AQs,AJs,KQs,QJs,JTs,T9s,98s';
    return {board:[...o.board],hero:[...o.hole],pot:o.pot/100,stack:o.stack/100,opponentStack:o.opponentStack/100,round:o.round/100,target:o.target/100,lastRaise:(o.legal.fullMinTo-o.target)/100,checkedToHero:!o.legal.call&&o.position==='BTN / SB',heroRange:defaultRange+','+canonical(o.hole),villainRange:defaultRange,sizes:[.5,1],allowRaise:true,allIn:true,actual:{...d.action,...(d.action.type==='raise'?{to:d.action.to/100}:{})},...options};
  }
  const api={parseRange,canonical,prepare,buildTree,create,fromDecision};root.RiverSolver=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
