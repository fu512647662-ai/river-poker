/* Automatic 169-class heads-up preflop study game. No user ranges. */
(function(root){
  'use strict';
  const ranks='AKQJT98765432',suits='shdc';
  const classes=[...ranks].flatMap((a,i)=>[...ranks].map((b,j)=>i===j?a+a:i<j?a+b+'s':b+a+'o'));
  function combos(hand){
    if(!classes.includes(hand))throw Error('无法识别起手牌。');const [a,b,k]=hand,out=[];
    for(let i=0;i<4;i++)for(let j=0;j<4;j++)if(!(a===b&&i>=j||a!==b&&k==='s'&&i!==j||a!==b&&k==='o'&&i===j))out.push([a+suits[i],b+suits[j]]);return out;
  }
  const all=classes.map(combos),n=classes.length,prior=Float64Array.from(all,c=>c.length/1326);
  const compatible=(a,b)=>a.every(x=>!b.includes(x));
  function matrix(data){
    if(data?.version!==1||data.samplesPerPair<100||data.hands?.join(',')!==classes.join(',')||data.upper?.length!==n*(n-1)/2)throw Error('起手牌胜率表不完整。');
    const equity=new Float64Array(n*n),chance=new Float64Array(n*n);let cursor=0;
    for(let i=0;i<n;i++)for(let j=i;j<n;j++){
      const value=i===j?.5:data.upper[cursor++]/1000000;if(!Number.isFinite(value)||value<0||value>1)throw Error('起手牌胜率数据无效。');equity[i*n+j]=value;equity[j*n+i]=1-value;
      let count=0;for(const a of all[i])for(const b of all[j])if(compatible(a,b))count++;
      chance[i*n+j]=count/(all[i].length*1225);chance[j*n+i]=count/(all[j].length*1225);
    }
    return {equity,chance};
  }
  function validate(c){
    if(c.players!==undefined&&c.players!==2)throw Error('当前自动手牌图仅支持 2 人桌。其他桌人数需要对应的多人行动树，不能使用单挑结果。');
    if(![5,10,20,40,100].includes(c.stack)||![2,2.5,3].includes(c.open)||![3,4,5].includes(c.isolate)||![2.5,3,3.5].includes(c.reraise))throw Error('请选择支持的筹码深度和加注尺度。');
  }
  function tree(c){
    validate(c);const nodes=[];let serial=0;
    const end=(s,winner=null)=>({terminal:true,winner,paid:s.paid});
    function visit(s){
      const node={id:serial++,actor:s.actor,paid:s.paid,raises:s.raises,path:s.path,actions:[],children:[],parent:s.parent},p=s.actor,o=1-p,due=s.paid[o]-s.paid[p];nodes.push(node);
      function push(a,make){const index=node.actions.length;node.actions.push(a);node.children.push(make({...s,path:[...s.path,index],parent:node.id}));}
      if(due>1e-9){
        push({type:'fold',label:'弃牌'},x=>end(x,o));
        push({type:'call',label:s.idle?'平跟 / 补齐 0.5 bb':`跟注 ${due.toFixed(2)} bb`},x=>{const next={...x,actor:o,paid:[...s.paid],idle:false};next.paid[p]+=due;return s.idle?visit(next):end(next);});
      }else push({type:'check',label:'过牌'},x=>end(x));
      if(s.paid[o]<c.stack&&s.raises<2){
        const min=s.paid[o]+s.lastRaise,nominal=s.raises===0?(p===0?c.open:c.isolate):s.paid[o]*c.reraise;
        const amounts=[...new Set([Math.min(c.stack,Math.max(min,nominal)),c.stack])].sort((a,b)=>a-b);
        for(const to of amounts)push({type:'raise',to,label:to===c.stack?`全下 ${to} bb`:`加注至 ${to} bb`},x=>{const paid=[...s.paid];paid[p]=to;return visit({...x,actor:o,paid,raises:s.raises+1,lastRaise:to-s.paid[o],idle:false});});
      }
      return node;
    }
    const rootNode=visit({actor:0,paid:[.5,1],raises:0,lastRaise:1,idle:true,path:[],parent:null});return {rootNode,nodes};
  }
  function create(config,data){
    config={players:2,...config};validate(config);
    const {equity,chance}=matrix(data),{rootNode,nodes}=tree(config);let iterations=0;
    for(const node of nodes){const len=n*node.actions.length;node.regret=new Float64Array(len);node.sum=new Float64Array(len);}
    function policy(node,average=false){
      const count=node.actions.length,src=average?node.sum:node.regret,out=new Float64Array(n*count);
      for(let i=0;i<n;i++){let total=0;for(let a=0;a<count;a++)total+=src[i*count+a];for(let a=0;a<count;a++)out[i*count+a]=total?src[i*count+a]/total:1/count;}return out;
    }
    function terminal(node,p,reach){
      const out=new Float64Array(n),o=1-p,total=node.paid[0]+node.paid[1];
      for(let i=0;i<n;i++){let value=0;for(let j=0;j<n;j++){
        const mass=chance[i*n+j]*reach[j];if(!mass)continue;
        const u=node.winner===null?equity[i*n+j]*total-node.paid[p]:node.winner===p?node.paid[o]:-node.paid[p];value+=mass*u;
      }out[i]=value;}return out;
    }
    function train(node,p,reach){
      if(node.terminal)return terminal(node,p,reach[1-p]);
      const count=node.actions.length,actor=node.actor,strategy=policy(node),values=[],out=new Float64Array(n);
      for(let a=0;a<count;a++){const next=[...reach];next[actor]=Float64Array.from(reach[actor],(r,i)=>r*strategy[i*count+a]);values[a]=train(node.children[a],p,next);for(let i=0;i<n;i++)out[i]+=values[a][i]*(actor===p?strategy[i*count+a]:1);}
      if(actor===p)for(let i=0;i<n;i++)for(let a=0;a<count;a++){const k=i*count+a;node.regret[k]=Math.max(0,node.regret[k]+values[a][i]-out[i]);node.sum[k]+=iterations*reach[p][i]*strategy[k];}return out;
    }
    function evaluate(node,p,reach,best=false){
      if(node.terminal)return terminal(node,p,reach);
      const count=node.actions.length,actor=node.actor,strategy=policy(node,true),out=new Float64Array(n);if(actor===p&&best)out.fill(-Infinity);
      for(let a=0;a<count;a++){const next=actor===p?reach:Float64Array.from(reach,(r,i)=>r*strategy[i*count+a]),value=evaluate(node.children[a],p,next,best);for(let i=0;i<n;i++)if(actor===p&&best)out[i]=Math.max(out[i],value[i]);else out[i]+=value[i]*(actor===p?strategy[i*count+a]:1);}return out;
    }
    function rootValue(p,best){return evaluate(rootNode,p,new Float64Array(n).fill(1),best).reduce((s,x,i)=>s+x*prior[i],0);}
    function accuracy(){const br=[rootValue(0,true),rootValue(1,true)];return {exploitability:Math.max(0,(br[0]+br[1])/2),value:rootValue(0,false)};}
    function step(count=1){for(let t=0;t<count;t++){iterations++;for(let p=0;p<2;p++)train(rootNode,p,[new Float64Array(n).fill(1),new Float64Array(n).fill(1)]);}return iterations;}
    function report(node,reach){
      const p=node.actor,o=1-p,k=node.actions.length,strategy=policy(node,true),values=node.children.map(child=>evaluate(child,p,reach[o]));
      const rows=classes.map((hand,i)=>{let mass=0;for(let j=0;j<n;j++)mass+=chance[i*n+j]*reach[o][j];const joint=prior[i]*reach[p][i]*mass;return {hand,combos:all[i].length,reach:reach[p][i],mass,joint,possible:joint>1e-10,frequencies:Array.from({length:k},(_,a)=>strategy[i*k+a]),ev:values.map(v=>mass?v[i]/mass+node.paid[p]:null)};});
      const total=rows.reduce((s,x)=>s+x.joint,0),aggregate=node.actions.map((_,a)=>total?rows.reduce((s,x)=>s+x.joint*x.frequencies[a],0)/total:0);
      return {id:node.id,parent:node.parent,path:node.path,actor:p,paid:node.paid,actions:node.actions,children:node.children.map(x=>x.terminal?null:x.id),rows,total,aggregate};
    }
    function result(){const reports=[];
      function walk(node,reach){if(node.terminal)return;reports.push(report(node,reach));const k=node.actions.length,st=policy(node,true);node.children.forEach((child,a)=>{const next=[...reach];next[node.actor]=Float64Array.from(reach[node.actor],(r,i)=>r*st[i*k+a]);walk(child,next);});}
      walk(rootNode,[new Float64Array(n).fill(1),new Float64Array(n).fill(1)]);
      return {version:1,config:{...config},iterations,accuracy:accuracy(),nodes:reports,samplesPerPair:data.samplesPerPair,seed:data.seed,model:'preflop-showdown',assumptions:{players:2,blinds:[.5,1],ante:0,rake:0,initialRanges:'双方全部 1326 个合法底牌组合',continuation:'除小盲首次补齐盲注外，所有跟注后均假设不再下注，直接发完公共牌摊牌；包括非全下跟注。',maxAggressiveActions:2,equityMethod:'每对不同手牌类型抽样 2048 次合法发牌；同类型权益由对称性设为 0.5。',accuracyScope:'仅对抽样收益表和有限动作树衡量均衡误差，不包括抽样及完整德扑模型误差。'},classes:169};
    }
    return {step,accuracy,result,terminal,tree:rootNode,chance,equity,get iterations(){return iterations;}};
  }
  const api={classes,combos,compatible,matrix,validate,tree,create};root.RiverPreflop=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
