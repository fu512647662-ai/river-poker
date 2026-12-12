(function(root){
  'use strict';
  function create({getData,save,render,escape:e,card}){
    const S=root.RiverSolver,states=new Map();let job=null,visibleKey=null;
    const number=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):'—';
    const pct=n=>number(n*100,1)+'%';
    function state(hand,index){
      const key=hand.id+':'+index,d=hand.decisions[index];
      if(!states.has(key)){
        const saved=d.gto;
        states.set(key,{key,handId:hand.id,index,input:S.fromDecision(d,saved?.input||{}),sizeText:saved?.sizeText||(saved?.input?.sizes||[.5,1]).map(x=>x*100).join(', '),maxIterations:saved?.maxIterations||5000,result:saved?.result?.version===1?saved.result:null,running:false,error:'',progress:null});
      }
      return states.get(key);
    }
    function decision(st){return getData().table?.history.find(h=>h.id===st.handId)?.decisions[st.index];}
    function persist(st){const d=decision(st);if(d){d.gto={input:st.input,sizeText:st.sizeText,maxIterations:st.maxIterations,result:st.result};save();}}
    function stop(){if(job){job.worker.terminate();URL.revokeObjectURL(job.url);const st=states.get(job.key);if(st)st.running=false;job=null;}}
    function currentVisible(st){return document.querySelector('[data-solver-key]')?.dataset.solverKey===st.key;}
    function progressHtml(st){const p=st.progress;return `<div class="solver-progress" role="status"><progress max="${st.maxIterations}" value="${p?.iterations||0}" aria-label="求解迭代进度"></progress><p>${p?`已迭代 ${p.iterations.toLocaleString()} 次 · 均衡误差 ${number(p.percentPot,3)}% 底池 · ${number(p.elapsedMs/1000,1)} 秒`:'正在构建双方范围和决策树…'}</p><span>目标：均衡误差 ≤ 0.5% 底池。可随时取消。</span></div>`;}
    function resultHtml(st){
      const r=st.result;if(!r)return '<p class="solver-empty">确认双方范围后开始求解，这里会显示频率与 EV。</p>';
      const hero=r.hero,actual=st.input.actual,match=r.actions.findIndex(a=>a.type===actual.type&&(a.type!=='raise'||Math.abs(a.to-Math.min(actual.to,st.input.round+st.input.stack,st.input.target+st.input.opponentStack))<.011));
      const max=Math.max(...hero.ev.filter(Number.isFinite)),loss=match<0?null:Math.max(0,max-hero.ev[match]);
      return `<div class="solver-result-head"><div><span class="eyebrow">CONDITIONAL RIVER EQUILIBRIUM</span><h3>这手牌，在设定范围下怎么打</h3></div><span class="tag ${r.reachedTarget?'solver-converged':'solver-unfinished'}">${r.reachedTarget?'达到精度目标':'尚未达到精度目标'}</span></div>
        <p class="solver-caption">${card(st.input.hero[0])}${card(st.input.hero[1])}<span>以下是你的手牌策略；整个范围的结果可在下方展开。</span></p>
        <div class="solver-action-table"><table><thead><tr><th>动作</th><th>使用频率</th><th>EV / bb</th></tr></thead><tbody>${r.actions.map((a,i)=>`<tr class="${i===match?'your-action':''}"><th>${e(a.label)} ${i===match?'<small>你的选择</small>':''}</th><td><div class="frequency-bar"><span style="width:${number(Math.max(0,Math.min(1,hero.frequencies[i]))*100,3)}%"></span></div><strong>${pct(hero.frequencies[i])}</strong></td><td>${number(hero.ev[i],3)}</td></tr>`).join('')}</tbody></table></div>
        <div class="solver-comparison"><strong>${match<0?'你的原动作未包含在当前决策树中。':`你的选择与本模型最高 EV 动作相差 ${number(loss,3)} bb。`}</strong><p>混合策略中的多个动作可能同样合理。这里比较当前节点的 EV，不代表整手牌的损失；小于求解误差的差异不宜当作错误。</p></div>
        <div class="solver-metrics"><div><span>均衡误差 / 底池</span><strong>${number(r.accuracy.percentPot,3)}%</strong></div><div><span>均衡误差 / bb</span><strong>${number(r.accuracy.exploitability,4)}</strong></div><div><span>迭代次数</span><strong>${r.iterations.toLocaleString()}</strong></div><div><span>计算耗时</span><strong>${number(r.elapsedMs/1000,1)} 秒</strong></div></div>
        <p class="micro">均衡误差为双方各自最佳应对可获得的平均提升（exploitability），在本次有限决策树内完整计算。目标为 0.5% 底池。这是整个模型的平均指标，不是每个手牌组合 EV 的误差上界。EV 以当前决策为起点，弃牌为 0，过牌可能有正收益。</p>
        <details class="solver-range-results"><summary>展开整个范围的策略 · 你 ${r.combos[0]} / 对手 ${r.combos[1]} 个组合</summary><div class="solver-scroll"><table><thead><tr><th>你的组合</th>${r.actions.map(a=>`<th>${e(a.label)}</th>`).join('')}</tr></thead><tbody>${r.rows.map(h=>`<tr><th>${e(h.hand)}</th>${h.frequencies.map(x=>`<td>${h.possible?pct(x):'无合法对手组合'}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="micro">已枚举 ${r.pairs.toLocaleString()} 对不冲突手牌；双方共 ${r.nodes} 个公开决策节点。对手范围：${r.opponentCombos.map(h=>e(h.hand)+(h.weight===1?'':':'+number(h.weight))).join('，')}。</p></details>`;
    }
    function html(hand,index){
      const d=hand.decisions[index];if(!d)return '';
      if(d.observation.street!==3||d.observation.board.length!==5){visibleKey=null;return '';}
      const st=state(hand,index);visibleKey=st.key;
      return `<section id="solver-widget" class="solver-panel" data-solver-key="${e(st.key)}"><div class="section-head"><div><span class="eyebrow">RIVER SOLVER · CFR+</span><h2>让范围和计算，参与复盘。</h2></div><span class="tag">本机计算 · 无需 API</span></div><p class="solver-intro">求解的是<strong>你设定的范围与下注树内的近似均衡</strong>。默认范围只是可编辑的研究起点，未根据之前的行动推导；不是整场无限注德州扑克的完整解。</p>
        <details class="solver-assumptions"><summary>本次求解的边界与牌面</summary><p>公共牌 ${d.observation.board.map(e).join(' ')} · 当前底池 ${number(st.input.pot)} bb · 你剩余 ${number(st.input.stack)} bb · 对手剩余 ${number(st.input.opponentStack)} bb。双方范围以到达当前节点为条件，牌张冲突会自动移除。</p><p>仅求解本次河牌决策及后续行动，无抽水。下注尺度有限，后续最多允许一次加注，不再加注。已有下注按牌局记录纳入，你的实际下注也会作为根节点候选尺度（开启加注时）。结果不会读取对手实际底牌。</p><p>原理：<a href="https://poker.cs.ualberta.ca/publications/NIPS07-cfr.pdf" target="_blank" rel="noopener noreferrer">CFR 论文</a> · <a href="https://arxiv.org/abs/1407.5042" target="_blank" rel="noopener noreferrer">CFR+ 论文</a>。</p></details>
        <div class="solver-range-inputs"><div><label for="gto-hero-range">你的范围 <span>必须包含 ${e(S.canonical(d.observation.hole))}</span></label><textarea id="gto-hero-range" data-solver-input="heroRange" spellcheck="false" ${st.running?'disabled':''}>${e(st.input.heroRange)}</textarea></div><div><label for="gto-villain-range">对手的范围 <span>此时可能持有的牌</span></label><textarea id="gto-villain-range" data-solver-input="villainRange" spellcheck="false" ${st.running?'disabled':''}>${e(st.input.villainRange)}</textarea></div></div>
        <p class="micro">支持 AA、AKs（同花）、AQo（不同花）、AsKh（具体组合）、AsKh:0.5（权重）。使用逗号分隔，每方最多 128 个具体组合。范围的选择会显著影响结果。</p>
        <div class="solver-settings"><div><label for="gto-sizes">下注尺度 / 底池百分比</label><input id="gto-sizes" data-solver-input="sizes" value="${e(st.sizeText)}" ${st.running?'disabled':''}></div><div><label for="gto-iterations">最多迭代</label><select id="gto-iterations" data-solver-input="maxIterations" ${st.running?'disabled':''}>${[1500,5000,15000].map(n=>`<option value="${n}" ${n===st.maxIterations?'selected':''}>${n.toLocaleString()} 次</option>`).join('')}</select></div><label class="solver-check"><input type="checkbox" data-solver-input="allowRaise" ${st.input.allowRaise?'checked':''} ${st.running?'disabled':''}>允许一次加注（3 倍原下注）</label><label class="solver-check"><input type="checkbox" data-solver-input="allIn" ${st.input.allIn?'checked':''} ${st.running?'disabled':''}>加入有效全下</label></div>
        <div class="solver-run-row"><p class="micro">达到误差目标后提前结束。计算在后台运行。</p><button class="btn ${st.running?'secondary':'primary'}" data-solver="${st.running?'cancel':'run'}">${st.running?'取消计算':st.result?'重新求解 →':'计算本节点 GTO →'}</button></div><p id="solver-error" role="alert" class="import-error">${e(st.error)}</p><div id="solver-progress">${st.running?progressHtml(st):''}</div><div id="solver-output">${resultHtml(st)}</div></section>`;
    }
    function run(st){
      stop();st.error='';st.result=null;
      try{
        st.input.sizes=st.sizeText.split(/[,，\s]+/).filter(Boolean).map(s=>Number(s)/100);S.prepare(st.input);
        const source=document.getElementById('solver-worker-source')?.textContent;if(!source)throw Error('求解器文件不完整，请重新打开完整产品。');
        const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));let worker;
        try{worker=new Worker(url);}catch(error){URL.revokeObjectURL(url);throw Error('当前浏览器未能启动后台计算。请使用支持 Web Worker 的浏览器。');}
        job={key:st.key,worker,url};st.running=true;st.progress=null;persist(st);render();
        const fail=message=>{st.error=message;stop();if(currentVisible(st))render();};
        worker.onerror=()=>fail('求解过程未能完成，请缩小范围后重试。');
        worker.onmessage=event=>{
          if(job?.worker!==worker)return;
          const m=event.data;
          if(m.type==='progress'){st.progress=m;if(currentVisible(st))document.getElementById('solver-progress').innerHTML=progressHtml(st);}
          if(m.type==='error')fail(m.message);
          if(m.type==='result'){st.result=m.result;stop();persist(st);if(currentVisible(st))render();}
        };
        worker.postMessage({input:st.input,maxIterations:st.maxIterations,targetPercent:.5});
      }catch(error){st.error=error.message;persist(st);render();}
    }
    function handleClick(el){
      if(!el.dataset.solver)return false;
      if(el.dataset.solver==='jump'){document.getElementById('solver-widget')?.scrollIntoView({behavior:'auto',block:'start'});return true;}
      const st=states.get(visibleKey);if(!st)return true;
      if(el.dataset.solver==='cancel'){stop();st.error='计算已取消，没有生成新的结果。';render();}
      if(el.dataset.solver==='run')run(st);return true;
    }
    function handleInput(el){
      const field=el.dataset.solverInput,st=states.get(visibleKey);if(!field||!st)return;
      if(st.running)stop();
      if(field==='sizes')st.sizeText=el.value;
      else if(field==='maxIterations')st.maxIterations=Number(el.value);
      else st.input[field]=el.type==='checkbox'?el.checked:el.value;
      st.result=null;st.error='';persist(st);
      document.getElementById('solver-output').innerHTML='<p class="solver-empty">设置已改变，请重新求解。</p>';
      document.getElementById('solver-error').textContent='';
    }
    return {html,handleClick,handleInput};
  }
  root.RiverSolverUI={create};
})(window);
