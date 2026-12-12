/* Finite multi-player preflop study game, with external-sampling regret learning. */
(function(root){
  'use strict';
  const P=root.RiverPoker||(typeof require==='function'?require('./poker.js'):null),F=root.RiverPreflop||(typeof require==='function'?require('./preflop.js'):null);
  const seats={6:['UTG','HJ','CO','BTN','SB','BB'],9:['UTG','UTG+1','UTG+2','LJ','HJ','CO','BTN','SB','BB']},ranks='AKQJT98765432',classes=F.classes,combos=classes.map(F.combos),classMap=new Map(classes.map((h,i)=>[h,i]));
  function handClass(cards){let [a,b]=cards;if(ranks.indexOf(a[0])>ranks.indexOf(b[0]))[a,b]=[b,a];return classMap.get(a[0]+b[0]+(a[0]===b[0]?'':a[1]===b[1]?'s':'o'));}
  function validate(c){if(!seats[c.players]||![5,10,20,40,100].includes(c.stack)||![2,2.5,3].includes(c.open)||![2.5,3,3.5].includes(c.reraise)||![3,4,5].includes(c.isolate))throw Error('请选择 6 / 9 人桌及支持的筹码、下注尺度。');}
  function start(c){validate(c);const paid=Array(c.players).fill(0);paid[c.players-2]=.5;paid[c.players-1]=1;return {path:'',actor:0,paid,folded:0,pending:Array.from({length:c.players},(_,i)=>i),target:1,lastRaise:1,raises:0,terminal:false};}
  const active=(s,n)=>Array.from({length:n},(_,i)=>i).filter(i=>!(s.folded&(1<<i)));
  function actions(s,c){if(s.terminal)return [];const p=s.actor,due=s.target-s.paid[p],out=[];
    if(due>1e-8){out.push({type:'fold',label:'弃牌'});if(s.raises>0||p===c.players-2)out.push({type:'call',label:`跟注 ${due.toFixed(2)} bb`});}
    else out.push({type:'check',label:'过牌'});
    if(s.target<c.stack&&s.raises<2){const nominal=s.raises?s.target*c.reraise:(p===c.players-1?c.isolate:c.open),amounts=[...new Set([Math.min(c.stack,Math.max(s.target+s.lastRaise,nominal)),c.stack])];
      for(const to of amounts)out.push({type:'raise',to,label:to===c.stack?`全下 ${to} bb`:`加注至 ${to} bb`});
    }return out;
  }
  function advance(s,a,c,index){const paid=[...s.paid],p=s.actor;let folded=s.folded,pending=s.pending.slice(1),target=s.target,lastRaise=s.lastRaise,raises=s.raises;
    if(a.type==='fold')folded|=1<<p;
    if(a.type==='call')paid[p]=target;
    if(a.type==='raise'){paid[p]=a.to;lastRaise=a.to-target;target=a.to;raises++;pending=[];for(let k=1;k<c.players;k++){const i=(p+k)%c.players;if(!(folded&(1<<i))&&paid[i]<c.stack)pending.push(i);}}
    const terminal=active({folded},c.players).length===1||pending.length===0;
    return {path:s.path+index,actor:terminal?null:pending[0],paid,folded,pending,target,lastRaise,raises,terminal};
  }
  function payoff(s,scores,p){const live=active(s,scores.length),pot=s.paid.reduce((a,b)=>a+b,0),best=Math.max(...live.map(i=>scores[i])),winners=live.filter(i=>scores[i]===best);return (winners.includes(p)?pot/winners.length:0)-s.paid[p];}
  function policy(info,k,average=false){const src=average?info?.sum:info?.regret,out=new Float64Array(k);let total=0;for(let a=0;a<k;a++){out[a]=Math.max(0,src?.[a]||0);total+=out[a];}for(let a=0;a<k;a++)out[a]=total?out[a]/total:1/k;return out;}
  function choose(probs,rng){let r=rng();for(let a=0;a<probs.length-1;a++){r-=probs[a];if(r<0)return a;}return probs.length-1;}
  function deal(n,rng,forcedPlayer=null,forcedClass=null){const holes=Array(n),used=[];
    if(forcedPlayer!==null){const options=combos[forcedClass];holes[forcedPlayer]=options[Math.floor(rng()*options.length)];used.push(...holes[forcedPlayer]);}
    const deck=P.shuffle(P.deck().filter(c=>!used.includes(c)),rng);for(let i=0;i<n;i++)if(!holes[i])holes[i]=[deck.pop(),deck.pop()];const board=Array.from({length:5},()=>deck.pop());
    return {holes,board,types:holes.map(handClass),scores:holes.map(h=>P.evaluate([...h,...board]).score)};
  }
  function averageRunouts(d,live,rng,samples=8){
    const n=d.holes.length,used=new Set(d.holes.flat()),pool=P.deck().filter(c=>!used.has(c)),subsets=[];d.shares=new Map();
    for(let mask=1;mask<(1<<live.length);mask++){
      const players=live.filter((_,i)=>mask&(1<<i)),folded=((1<<n)-1)^players.reduce((m,p)=>m|(1<<p),0),shares=Array(n).fill(0);
      subsets.push({players,shares});d.shares.set(folded,shares);
    }
    for(let t=0;t<samples;t++){
      let scores=d.scores;
      if(t){for(let j=0;j<5;j++){const k=j+Math.floor(rng()*(pool.length-j));[pool[j],pool[k]]=[pool[k],pool[j]];}const board=pool.slice(0,5);scores=Array(n).fill(0);for(const p of live)scores[p]=P.evaluate([...d.holes[p],...board]).score;}
      for(const {players,shares} of subsets){const best=Math.max(...players.map(p=>scores[p])),winners=players.filter(p=>scores[p]===best);for(const p of winners)shares[p]+=1/(samples*winners.length);}
    }
  }
  function create(input){const config={...input};validate(config);const n=config.players,rng=P.random(config.seed||20260913),nodes=new Map(),rootState=start(config),focused=new Map();let visits=0,iterations=0,infoCount=0,limited=false;
    function node(s){let x=nodes.get(s.path);if(x)return x;if(nodes.size>=70000){limited=true;return null;}x={state:s,actions:actions(s,config),children:[],infos:new Map()};nodes.set(s.path,x);return x;}
    function child(x,a){return x.children[a]||(x.children[a]=advance(x.state,x.actions[a],config,a));}
    function getInfo(x,h,createIt=true){let info=x?.infos.get(h);if(!info&&x&&createIt){if(infoCount>=250000){limited=true;return null;}info={regret:new Float64Array(x.actions.length),sum:new Float64Array(x.actions.length),updates:0,averages:0};x.infos.set(h,info);infoCount++;}return info;}
    function traverse(s,p,d,weight,averagePlayer=(p+1)%n){if(s.terminal)return payoff(s,d.scores,p);
      const x=node(s),as=x?.actions||actions(s,config),info=getInfo(x,d.types[s.actor],s.actor===p||s.actor===averagePlayer),st=policy(info,as.length);visits++;
      let value=0;
      if(s.actor===p){const values=as.map((a,i)=>traverse(x?child(x,i):advance(s,a,config,i),p,d,weight,averagePlayer));for(let a=0;a<as.length;a++)value+=st[a]*values[a];
        if(info){for(let a=0;a<as.length;a++)info.regret[a]+=weight*(values[a]-value);info.updates++;}
      }else{const a=choose(st,rng);value=traverse(x?child(x,a):advance(s,as[a],config,a),p,d,weight,averagePlayer);}
      // Practical opponent-pass averaging, as used by SIMPLE external-sampling MCCFR.
      // In multi-player games this is a heuristic average, not a Nash certificate.
      if(info&&s.actor===averagePlayer){for(let a=0;a<as.length;a++)info.sum[a]+=weight*st[a];info.averages++;}
      return value;
    }
    function step(count=1){for(let t=0;t<count&&!limited;t++){const p=iterations%n,h=Math.floor(iterations/n)%169,d=deal(n,rng,p,h),weight=combos[h].length*169/1326;traverse(rootState,p,d,weight);iterations++;}return iterations;}
    function stateAt(path){if(typeof path!=='string'||!/^[0-3]*$/.test(path)||path.length>30)throw Error('行动路径无效。');let s=rootState;for(const ch of path){const as=actions(s,config),i=Number(ch);if(s.terminal||!as[i])throw Error('这个行动路径不存在。');s=advance(s,as[i],config,i);}return s;}
    function scenePath(position,scene='first',opponent=0){if(!Number.isInteger(position)||position<0||position>=n)throw Error('位置无效。');let s=rootState;
      const take=(type,jam=false)=>{const as=actions(s,config),candidates=as.map((a,i)=>({a,i})).filter(x=>x.a.type===type),v=jam?candidates.at(-1):candidates[0];if(!v)throw Error('该位置不适用这个场景。');s=advance(s,v.a,config,v.i);};
      if(scene==='first'){while(s.actor!==position&&!s.terminal)take('fold');}
      else if(scene==='open'||scene==='jam'){
        if(opponent<0||opponent>=position)throw Error('开局加注者必须在你之前行动。');while(s.actor!==opponent)take('fold');take('raise',scene==='jam');while(s.actor!==position&&!s.terminal)take('fold');
      }else if(scene==='threebet'){
        if(opponent<=position||opponent>=n)throw Error('再加注者必须在你之后行动。');while(s.actor!==position)take('fold');take('raise');while(s.actor!==opponent&&!s.terminal)take('fold');take('raise');while(s.actor!==position&&!s.terminal)take('fold');
      }else throw Error('场景无效。');if(s.terminal)throw Error('这条行动线已经结束，没有待求解的决策。');return s.path;
    }
    function history(path){let s=rootState;const out=[];for(const ch of path){const i=Number(ch),as=actions(s,config);out.push({path:s.path,actor:s.actor,action:as[i].label,index:i});s=advance(s,as[i],config,i);}return out;}
    function pathWeight(path,d,skip){let s=rootState,w=1;for(const ch of path){const i=Number(ch),x=nodes.get(s.path),as=x?.actions||actions(s,config);if(s.actor!==skip)w*=policy(getInfo(x,d.types[s.actor],false),as.length,true)[i];s=x?child(x,i):advance(s,as[i],config,i);}return w;}
    function fullTraverse(s,d,weight,reach){
      if(s.terminal){
        const cache=d.shares||(d.shares=new Map());let shares=cache.get(s.folded);
        if(!shares){const live=active(s,n),best=Math.max(...live.map(p=>d.scores[p])),winners=live.filter(p=>d.scores[p]===best);shares=Array(n).fill(0);for(const p of winners)shares[p]=1/winners.length;cache.set(s.folded,shares);}
        const pot=s.paid.reduce((a,b)=>a+b,0);return shares.map((share,p)=>share*pot-s.paid[p]);
      }
      const x=node(s),as=x?.actions||actions(s,config),p=s.actor,info=getInfo(x,d.types[p]),st=policy(info,as.length),values=[],value=Array(n).fill(0);visits++;
      for(let a=0;a<as.length;a++){const next=[...reach];next[p]*=st[a];values[a]=fullTraverse(x?child(x,a):advance(s,as[a],config,a),d,weight,next);for(let j=0;j<n;j++)value[j]+=st[a]*values[a][j];}
      if(info){
        const counterfactual=weight*reach.reduce((v,r,j)=>j===p?v:v*r,1);
        for(let a=0;a<as.length;a++){info.regret[a]+=counterfactual*(values[a][p]-value[p]);info.sum[a]+=weight*reach[p]*st[a];}
        if(counterfactual>0)info.updates++;if(weight*reach[p]>0)info.averages++;
      }
      return value;
    }
    function focus(path,count=1){const s=stateAt(path);if(s.terminal)throw Error('不能在已结束的行动线上训练。');const live=active(s,n);let done=focused.get(path)||0;
      // Re-solve the selected continuation with the earlier average policies fixed.
      // Do not mix globally weighted regrets with a new conditional sampling budget.
      if(path&&!focused.has(path))for(const [key,x] of nodes)if(key.startsWith(path)){infoCount-=x.infos.size;x.infos.clear();}
      for(let t=0;t<count&&!limited;t++){const p=live[done%live.length],h=Math.floor(done/live.length)%169,d=deal(n,rng,p,h),weight=combos[h].length*169/1326*pathWeight(path,d,-1);if(weight>0){if(live.length<=3){averageRunouts(d,live,rng);fullTraverse(s,d,weight,Array(n).fill(1));}else traverse(s,p,d,weight,live[(done+1)%live.length]);}done++;}focused.set(path,done);return done;
    }
    function rollout(s,d,p,random){while(!s.terminal){if(s.folded&(1<<p))return -s.paid[p];const x=nodes.get(s.path),as=x?.actions||actions(s,config),a=choose(policy(getInfo(x,d.types[s.actor],false),as.length,true),random);s=x?child(x,a):advance(s,as[a],config,a);}return payoff(s,d.scores,p);}
    function inspect(path,samples=128,onProgress){if(![32,128,512,2048].includes(samples))throw Error('不支持的评估样本数。');const s=stateAt(path);if(s.terminal)throw Error('行动线已结束。');const x=nodes.get(path),as=x?.actions||actions(s,config),p=s.actor,rows=[],random=P.random((config.seed||20260913)+123+iterations+path.split('').reduce((v,c)=>v*5+Number(c),0));
      for(let h=0;h<169;h++){const info=getInfo(x,h,false),frequencies=Array.from(policy(info,as.length,true)),totals=Array(as.length).fill(0),squares=Array(as.length).fill(0);let weight=0,weight2=0;
        for(let t=0;t<samples;t++){const d=deal(n,random,p,h),w=pathWeight(path,d,p);if(w<=0)continue;weight+=w;weight2+=w*w;
          for(let a=0;a<as.length;a++){const value=rollout(x?child(x,a):advance(s,as[a],config,a),d,p,random)+s.paid[p];totals[a]+=w*value;squares[a]+=w*value*value;}
        }
        const ess=weight2?weight*weight/weight2:0,ev=totals.map(v=>weight?v/weight:null),stderr=ev.map((v,a)=>v===null||ess<=1?null:Math.sqrt(Math.max(0,squares[a]/weight-v*v)/ess));
        let ownReach=1,prev=rootState;for(const ch of path){const a=Number(ch),pn=nodes.get(prev.path),pas=pn?.actions||actions(prev,config);if(prev.actor===p)ownReach*=policy(getInfo(pn,h,false),pas.length,true)[a];prev=pn?child(pn,a):advance(prev,pas[a],config,a);}
        rows.push({hand:classes[h],combos:combos[h].length,frequencies,ev,stderr,ess,updates:info?.updates||0,averages:info?.averages||0,trained:!!info?.updates&&!!info?.averages,reach:ownReach,joint:combos[h].length/1326*ownReach*weight/samples});
        if(onProgress&&h%13===12)onProgress({row:h+1,rows:169});
      }
      const total=rows.reduce((v,r)=>v+r.joint,0),aggregate=as.map((_,a)=>total?rows.reduce((v,r)=>v+r.joint*r.frequencies[a],0)/total:0);
      return {path,parent:path?path.slice(0,-1):null,actor:p,position:seats[n][p],paid:s.paid,actions:as,children:as.map((a,i)=>{const c=x?child(x,i):advance(s,a,config,i);return c.terminal?null:c.path;}),history:history(path),rows,aggregate,total,covered:rows.filter(r=>r.trained).length,wellSampled:rows.filter(r=>r.updates>=30&&r.ess>=30).length,samples};
    }
    function metadata(){return {version:2,model:'multiplayer-preflop-showdown',config:{...config},players:n,positions:seats[n],iterations,visits,informationSets:infoCount,publicNodes:nodes.size,limited,accuracy:null,assumptions:{players:n,blinds:[.5,1],ante:0,rake:0,initialRanges:'所有玩家均从完整 1326 个合法底牌组合开始',continuation:'翻前所有玩家完成行动后，直接发完公共牌摊牌；不包含翻后下注。',actions:'开局加注、一次再加注、全下、面对加注的平跟和弃牌；只保留小盲未开局时的补齐盲注。',algorithm:'External-sampling MCCFR; chance-sampled full-action CFR in focused subgames with at most 3 active players',quality:'独立复算仅检查重复性，不保证达到 Nash 均衡；不报告未经计算的 exploitability。',equity:'同时发出所有玩家底牌，移除包括弃牌者在内的已发牌，再抽样公共牌并比较所有存活玩家。'}};}
    return {step,focus,inspect,metadata,stateAt,scenePath,history,get iterations(){return iterations;},get limited(){return limited;},get nodes(){return nodes;}};
  }
  function compareRuns(results){
    if(!results.length)throw Error('没有可比较的复算结果。');
    const base=results[0],signature=r=>JSON.stringify([r.version,r.model,r.players,r.config.stack,r.config.open,r.config.isolate,r.config.reraise,r.node.path,r.node.actions]);
    if(results.some(r=>signature(r)!==signature(base)))throw Error('复算必须使用相同的牌局设置和行动线。');
    const independent=new Set(results.map(r=>r.config.seed)).size,limits={runs:3,spread:.15,updates:100,averages:100,ess:80};
    const rows=base.node.rows.map((row,h)=>{
      const samples=results.map(r=>r.node.rows[h]);if(samples.some(x=>x.hand!==row.hand))throw Error('复算手牌顺序不一致。');
      const ranges=row.frequencies.map((_,a)=>{const values=samples.map(x=>x.frequencies[a]);return {min:Math.min(...values),max:Math.max(...values)};}),spread=Math.max(...ranges.map(x=>x.max-x.min));
      const sufficient=results.every((r,i)=>!r.limited&&samples[i].trained&&samples[i].updates>=limits.updates&&samples[i].averages>=limits.averages&&samples[i].ess>=limits.ess);
      const evConflict=samples.some(x=>{
        if(!x.ev.every(Number.isFinite)||!x.stderr.every(Number.isFinite))return true;
        const best=x.ev.indexOf(Math.max(...x.ev)),mix=x.ev.reduce((v,ev,a)=>v+x.frequencies[a]*ev,0),noise=x.stderr[best]+x.stderr.reduce((v,se,a)=>v+x.frequencies[a]*se,0);
        return x.ev[best]-mix>Math.max(.1,2*noise);
      });
      const status=independent<limits.runs?'unverified':!sufficient?'insufficient':spread>limits.spread?'disagreement':evConflict?'ev-review':'similar';
      return {hand:row.hand,status,spread,ranges,evConflict,minUpdates:Math.min(...samples.map(x=>x.updates)),minEss:Math.min(...samples.map(x=>x.ess)),runs:samples.map((x,i)=>({seed:results[i].config.seed,frequencies:x.frequencies,updates:x.updates,averages:x.averages,ess:x.ess}))};
    });
    return {version:1,kind:'independent-repeatability',runs:results.length,independent,limits,nashCertified:false,rows,counts:Object.fromEntries(['similar','disagreement','insufficient','unverified','ev-review'].map(status=>[status,rows.filter(x=>x.status===status).length]))};
  }
  const api={seats,handClass,validate,start,actions,advance,payoff,deal,averageRunouts,create,compareRuns};root.RiverMultiplayer=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
