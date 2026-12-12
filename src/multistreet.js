/* Original CFR+ on explicit public betting / chance trees. */
(function(root){
  'use strict';
  const P=root.RiverPoker||(typeof require==='function'?require('./poker.js'):null),S=root.RiverSolver||(typeof require==='function'?require('./solver.js'):null);
  const limits={0:16,3:32,4:64,5:128};
  function prepare(input){
    const valid=c=>typeof c==='string'&&/^[2-9TJQKA][shdc]$/.test(c),b=input.board;
    if(!Array.isArray(b)||![0,3,4,5].includes(b.length)||!b.every(valid)||new Set(b).size!==b.length)throw Error('公共牌应为 0、3、4 或 5 张，且不能重复。');
    if(!Array.isArray(input.hero)||input.hero.length!==2||!input.hero.every(valid)||new Set([...b,...input.hero]).size!==b.length+2)throw Error('研究手牌应有两张，不能与公共牌冲突。');
    const finite=n=>Number.isFinite(n)&&n>=0&&n<=100000;
    if(![input.pot,input.stack,input.opponentStack,input.round,input.target,input.lastRaise].every(finite)||input.pot<=0||input.stack<=0||input.target<input.round||input.lastRaise<=0||input.pot<input.round+input.target)throw Error('请检查底池、筹码和本街投入；底池应包含双方已投入的筹码。');
    if(!Array.isArray(input.sizes)||input.sizes.length<1||input.sizes.length>3||input.sizes.some(n=>!Number.isFinite(n)||n<.1||n>2))throw Error('下注尺度支持 1–3 个底池比例，取值 10%–200%。');
    if(![5,7].includes(input.branches)||!Number.isInteger(input.seed)||input.seed<0||input.seed>4294967295)throw Error('发牌树设置不正确。');
    const ranges=[S.parseRange(input.heroRange,b,limits[b.length]),S.parseRange(input.villainRange,b,limits[b.length])];
    if(!ranges[0].some(h=>h.key===S.canonical(input.hero)))throw Error('你的范围需要包含研究手牌。');
    const excess=Math.max(0,input.target-input.round-input.stack);
    if(input.pot-excess<=0)throw Error('有效底池应大于零。');
    return {c:{...input,pot:input.pot-excess,target:input.target-excess,unmatched:excess},ranges};
  }
  function create(input){
    const {c,ranges}=prepare(input),n=ranges.map(x=>x.length),weights=ranges.map(r=>Float64Array.from(r,h=>h.probability)),length=n[0]*n[1],initial=new Float64Array(length);
    let chanceMass=0,pairs=0;
    for(let i=0;i<n[0];i++)for(let j=0;j<n[1];j++)if(!ranges[0][i].cards.some(x=>ranges[1][j].cards.includes(x))){initial[i*n[1]+j]=1;chanceMass+=weights[0][i]*weights[1][j];pairs++;}
    if(!chanceMass)throw Error('双方范围之间没有合法的手牌配对。');
    const heroIndex=ranges[0].findIndex(h=>h.key===S.canonical(c.hero)),rng=P.random(c.seed),publicNodes=[];
    if(!ranges[1].some((_,j)=>initial[heroIndex*n[1]+j]))throw Error('对手范围与研究手牌全部冲突。');
    function deal(board,cp){
      const node={id:publicNodes.length,board,cp,children:[],signs:new Float64Array(length)};publicNodes.push(node);
      if(board.length===5){
        const scores=ranges.map(r=>r.map(h=>h.cards.some(x=>board.includes(x))?0:P.evaluate([...board,...h.cards]).score));
        for(let i=0;i<n[0];i++)for(let j=0;j<n[1];j++){const k=i*n[1]+j;if(cp[k])node.signs[k]=Math.sign(scores[0][i]-scores[1][j]);}
      }else{
        const available=P.deck().filter(x=>!board.includes(x));let branches;
        if(board.length===4)branches=available.map(x=>[x]);
        else if(board.length===0){const shuffled=P.shuffle(available,rng);branches=Array.from({length:c.branches},(_,i)=>shuffled.slice(i*3,i*3+3));}
        else branches=P.shuffle(available,rng).slice(0,c.branches).map(x=>[x]);
        // When starting before the turn, river chance is also abstracted.
        if(board.length===4&&c.board.length<4)branches=P.shuffle(available,rng).slice(0,c.branches).map(x=>[x]);
        const childWeights=branches.map(()=>new Float64Array(length));
        for(let i=0;i<n[0];i++)for(let j=0;j<n[1];j++){
          const k=i*n[1]+j;if(!cp[k])continue;const holes=[...ranges[0][i].cards,...ranges[1][j].cards];
          const legal=branches.map(cards=>cards.every(x=>!holes.includes(x))),count=legal.filter(Boolean).length;
          if(!count)throw Error('发牌树没有覆盖合法后续牌，请更换发牌种子。');
          legal.forEach((yes,a)=>{if(yes)childWeights[a][k]=cp[k]/count;});
        }
        branches.forEach((cards,a)=>{if(childWeights[a].some(x=>x>0))node.children.push(deal([...board,...cards],childWeights[a]));});
        for(let k=0;k<length;k++)if(cp[k])for(const child of node.children)node.signs[k]+=child.cp[k]/cp[k]*child.signs[k];
      }
      return node;
    }
    const publicRoot=deal(c.board,initial),nodes=[];let terminalCount=0;
    const terminal=(state,winner=null)=>{terminalCount++;return {terminal:true,winner,invested:state.invested,public:state.public};};
    function closeStreet(s){
      if(s.public.board.length===5||s.stacks.some(x=>x<=1e-9))return terminal(s);
      return {chance:true,children:s.public.children.map(p=>visit({...s,actor:c.heroIP?1:0,rounds:[0,0],target:0,lastRaise:1,raises:0,checks:0,public:p,root:false}))};
    }
    function visit(s){
      if(nodes.length>=30000)throw Error('这棵下注树超过 30,000 个决策节点。请减少尺度、关闭加注或改用 5 分支发牌树。');
      const p=s.actor,o=1-p,due=Math.max(0,s.target-s.rounds[p]),node={id:nodes.length,actor:p,public:s.public,actions:[],children:[]};nodes.push(node);
      const push=(action,child)=>{node.actions.push(action);node.children.push(child);};
      if(due){
        push({type:'fold',label:'弃牌'},terminal(s,o));
        const paid=Math.min(due,s.stacks[p]),next={...s,stacks:[...s.stacks],rounds:[...s.rounds],invested:[...s.invested],root:false};next.stacks[p]-=paid;next.rounds[p]+=paid;next.invested[p]+=paid;
        push({type:'call',label:`跟注 ${paid.toFixed(2)} bb`},s.root&&c.limpOption?visit({...next,actor:o,checks:1}):closeStreet(next));
      }else push({type:'check',label:'过牌'},s.checks?closeStreet(s):visit({...s,actor:o,checks:1,root:false}));
      const cap=Math.min(s.rounds[p]+s.stacks[p],s.rounds[o]+s.stacks[o]);
      if(cap>s.target+1e-9&&s.stacks[o]>0&&(!due||s.root||c.allowRaise&&s.raises<1)){
        const minimum=s.target?s.target+s.lastRaise:1;
        let amounts=due?[s.target*3]:c.sizes.map(f=>(c.pot+s.invested[0]+s.invested[1])*f+s.rounds[p]);
        if(c.allIn)amounts.push(cap);
        if(s.root&&c.actual?.type==='raise'&&Number.isFinite(c.actual.to))amounts.push(c.actual.to);
        amounts=[...new Set(amounts.map(x=>Math.round(Math.min(cap,Math.max(Math.min(minimum,cap),x))*100)/100))].sort((a,b)=>a-b);
        for(const to of amounts){
          const paid=to-s.rounds[p],next={...s,actor:o,rounds:[...s.rounds],stacks:[...s.stacks],invested:[...s.invested],target:to,lastRaise:Math.max(s.lastRaise,to-s.target),raises:s.raises+(due?1:0),checks:0,root:false};
          next.rounds[p]=to;next.stacks[p]-=paid;next.invested[p]+=paid;
          push({type:'raise',to,label:`${due?'加注至':'下注'} ${to.toFixed(2)} bb${Math.abs(to-cap)<.001?' · 全下':''}`},visit(next));
        }
      }
      return node;
    }
    const tree=visit({actor:0,rounds:[c.round,c.target],stacks:[c.stack,c.opponentStack],invested:[0,0],target:c.target,lastRaise:c.lastRaise,raises:0,checks:c.checkedToHero?1:0,public:publicRoot,root:true});
    for(const node of nodes){const len=n[node.actor]*node.actions.length;node.regret=new Float64Array(len);node.sum=new Float64Array(len);}
    let iterations=0;
    function policy(node,average=false){
      const count=node.actions.length,out=new Float64Array(n[node.actor]*count),source=average?node.sum:node.regret;
      for(let i=0;i<n[node.actor];i++){let sum=0;for(let a=0;a<count;a++)sum+=Math.max(0,source[i*count+a]);for(let a=0;a<count;a++)out[i*count+a]=sum?Math.max(0,source[i*count+a])/sum:1/count;}return out;
    }
    function terminalValues(node,p,reach){
      const out=new Float64Array(n[p]),o=1-p,cp=node.public.cp,signs=node.public.signs,pot=c.pot+node.invested[0]+node.invested[1],offset=(node.invested[o]-node.invested[p])/2;
      for(let i=0;i<n[p];i++)for(let j=0;j<n[o];j++){
        const k=p===0?i*n[1]+j:j*n[1]+i;if(!cp[k]||!reach[j])continue;
        const sign=node.winner===null?(p===0?signs[k]:-signs[k]):node.winner===p?1:-1;
        out[i]+=weights[o][j]*reach[j]*cp[k]*(sign*pot/2+offset);
      }
      return out;
    }
    function train(node,p,reach){
      if(node.terminal)return terminalValues(node,p,reach[1-p]);
      const out=new Float64Array(n[p]);
      if(node.chance){for(const child of node.children){const v=train(child,p,reach);for(let i=0;i<n[p];i++)out[i]+=v[i];}return out;}
      const actor=node.actor,count=node.actions.length,strategy=policy(node),values=[];
      for(let a=0;a<count;a++){
        const next=[...reach];next[actor]=Float64Array.from(reach[actor],(r,i)=>r*strategy[i*count+a]);values[a]=train(node.children[a],p,next);
        for(let i=0;i<n[p];i++)out[i]+=values[a][i]*(actor===p?strategy[i*count+a]:1);
      }
      if(actor===p)for(let i=0;i<n[p];i++)for(let a=0;a<count;a++){const k=i*count+a;node.regret[k]=Math.max(0,node.regret[k]+values[a][i]-out[i]);node.sum[k]+=iterations*reach[p][i]*strategy[k];}
      return out;
    }
    function evaluate(node,p,reach,best=false){
      if(node.terminal)return terminalValues(node,p,reach);
      const out=new Float64Array(n[p]);
      if(node.chance){for(const child of node.children){const v=evaluate(child,p,reach,best);for(let i=0;i<n[p];i++)out[i]+=v[i];}return out;}
      const actor=node.actor,count=node.actions.length,strategy=policy(node,true);if(actor===p&&best)out.fill(-Infinity);
      for(let a=0;a<count;a++){
        const next=actor===p?reach:Float64Array.from(reach,(r,j)=>r*strategy[j*count+a]),v=evaluate(node.children[a],p,next,best);
        for(let i=0;i<n[p];i++)if(actor===p&&best)out[i]=Math.max(out[i],v[i]);else out[i]+=v[i]*(actor===p?strategy[i*count+a]:1);
      }
      return out;
    }
    function value(p,best){return evaluate(tree,p,new Float64Array(n[1-p]).fill(1),best).reduce((sum,x,i)=>sum+x*weights[p][i],0)/chanceMass;}
    function accuracy(){const v=value(0,false),br=[value(0,true),value(1,true)],exploitability=Math.max(0,(br[0]+br[1])/2);return {value:v,bestResponse:br,exploitability,percentPot:exploitability/c.pot*100};}
    function step(count=1){for(let t=0;t<count;t++){iterations++;for(let p=0;p<2;p++)train(tree,p,[new Float64Array(n[0]).fill(1),new Float64Array(n[1]).fill(1)]);}return iterations;}
    function result(){
      const policyRoot=policy(tree,true),count=tree.actions.length,values=tree.children.map(child=>evaluate(child,0,new Float64Array(n[1]).fill(1)));
      const rows=ranges[0].map((h,i)=>{let mass=0;for(let j=0;j<n[1];j++)mass+=weights[1][j]*initial[i*n[1]+j];return {hand:h.key,weight:h.weight,possible:mass>0,mass,frequencies:Array.from({length:count},(_,a)=>policyRoot[i*count+a]),ev:values.map(v=>mass?v[i]/mass+c.pot/2:null)};});
      if(!rows[heroIndex].possible)throw Error('对手范围与研究手牌全部冲突。');
      return {version:2,iterations,accuracy:accuracy(),actions:tree.actions,rows,hero:rows[heroIndex],frequencies:tree.actions.map((_,a)=>rows.reduce((sum,h,i)=>sum+h.frequencies[a]*weights[0][i]*h.mass/chanceMass,0)),combos:n,pairs,nodes:nodes.length,terminals:terminalCount,pot:c.pot,unmatched:c.unmatched,exactChance:c.board.length>=4,seed:c.seed,branches:c.branches,publicNodes:publicNodes.length,runouts:publicNodes.filter(x=>x.board.length===5).length,streets:[...new Set(publicNodes.map(x=>x.board.length))],sampledBoards:publicRoot.children.map(x=>x.board.join(' '))};
    }
    return {step,result,accuracy,tree,publicNodes,ranges,chanceMass,terminalValues,get iterations(){return iterations;}};
  }
  function fromDecision(d){
    const o=d.observation,heroIP=o.position==='BTN / SB',base=S.fromDecision(d);
    return {...base,heroIP,checkedToHero:o.street===0?!o.legal.call&&!heroIP:!o.legal.call&&heroIP,limpOption:o.street===0&&heroIP&&o.target===100&&o.round===50,heroRange:S.canonical(o.hole)+',AsAh,KsKh,QsQh',villainRange:'AcAd,KcKd,QcQd,JcJd',sizes:[.5],allowRaise:false,allIn:false,seed:271828,branches:5};
  }
  const api={prepare,create,fromDecision,limits};root.RiverMulti=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
