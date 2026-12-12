(function(root){
  'use strict';
  const P=root.RiverPoker;
  const amount=n=>Number((n/100).toFixed(2)).toString();
  const signed=n=>`${n>0?'+':''}${amount(n)}`;
  function create(api){
    const {getData,save,render,card,escape:e,showDialog,closeDialog,toast,navigate}=api;
    let timer=null,choice=null,to=null,intent='不确定',hint=false,replayId=null,replayStep=0;
    const room=()=>getData().table||(getData().table={profile:'balanced',number:0,hand:null,history:[],completed:0,mode:'coach'});
    const profile=()=>P.PROFILES[room().profile]||P.PROFILES.balanced;
    const solverUI=root.RiverSolverUI.create({getData,save,render,escape:e,card});
    function resetControls(){choice=null;to=null;intent='不确定';hint=false;}
    function begin(){
      const r=room();if(r.hand?.status==='active'){navigate('play');return;}
      const entropy=new Uint32Array(1);crypto.getRandomValues(entropy);
      r.number++;r.hand=P.newHand({seed:entropy[0],number:r.number,button:(r.number-1)%2});r.hand.profile=r.profile;r.hand.startedAt=Date.now();
      resetControls();save();navigate('play');
    }
    function collect(){const r=room(),h=r.hand;if(h?.status==='complete'&&!r.history.some(x=>x.id===h.id)){h.completedAt=Date.now();r.history.unshift(JSON.parse(JSON.stringify(h)));r.history=r.history.slice(0,100);r.completed++;}}
    function schedule(active){
      clearTimeout(timer);timer=null;
      const h=room().hand;if(!active||document.hidden||h?.status!=='active'||h.actor!==1)return;
      const id=h.id,index=h.log.length;
      timer=setTimeout(()=>{
        const current=room().hand;if(current?.id!==id||current.log.length!==index||current.actor!==1||current.status!=='active')return;
        try{room().hand=P.act(current,P.botAction(P.observe(current),room().profile));collect();save();resetControls();render();}
        catch(error){toast(`对局已暂停：${error.message}`);}
      },650);
    }
    function resultText(h){return h.winner===null?'本手平分底池':h.winner===0?'你赢下了这一手':'对手赢下了这一手';}
    function logText(x){
      if(x.action==='deal')return `发出${P.STREETS[x.street]}`;
      if(x.action==='result')return `${x.winner===null?'平分':x.winner===0?'你赢得':'对手赢得'} ${amount(x.amount)} bb`;
      const who=x.actor===0?'你':'对手';
      if(x.action==='raise')return `${who}${x.to===x.amount?'下注':'加注至'} ${amount(x.to)} bb${x.allIn?' · 全下':''}`;
      return `${who}${({blind:'投入盲注',call:'跟注',check:'过牌',fold:'弃牌',refund:'收回未被跟注筹码'})[x.action]}${x.amount?` ${amount(x.amount)} bb`:''}${x.allIn?' · 全下':''}`;
    }
    function backs(){return '<div class="card card-back" aria-label="未公开的手牌"><span>♠</span></div><div class="card card-back" aria-label="未公开的手牌"><span>♠</span></div>';}
    function boardCards(board){return board.map(card).join('')+Array.from({length:5-board.length},()=>'<div class="board-slot" aria-label="尚未发出"></div>').join('');}
    function felt(h){
      const complete=h.status==='complete',reveal=complete&&h.reason==='showdown';
      const last=h.log.filter(x=>x.actor===1&&['call','check','fold','raise'].includes(x.action)).at(-1);
      return `<section class="live-felt" aria-label="完整单挑牌桌"><div class="live-felt-top"><span>NLH · 单挑 · 0.5 / 1 bb</span><span>第 ${h.number} 手 · ${P.STREETS[h.street]}</span></div>
        <div class="live-oval"></div><div class="live-opponent ${!complete&&h.actor===1?'acting':''}"><div class="live-hole">${reveal?h.players[1].hole.map(card).join(''):backs()}</div><div class="player-title">${P.PROFILES[h.profile].name} <span>${h.button===1?'BTN / SB':'BB'}</span></div><strong class="live-stack">${amount(h.players[1].stack)} <small>bb</small></strong><div class="player-action">${last?logText(last).replace('对手',''):'等待行动'}</div></div>
        <div class="live-center"><div class="live-pot-label">${complete?'已结算底池':'当前底池'}</div><div class="live-pot">${amount(complete?h.potWon:P.pot(h))}<small> bb</small></div><div class="board live-board">${boardCards(h.board)}</div></div>
        <div class="live-hero ${!complete&&h.actor===0?'acting':''}"><div class="live-hole">${h.players[0].hole.map(card).join('')}</div><div class="player-title">你 <span>${h.button===0?'BTN / SB':'BB'}</span></div><strong class="live-stack">${amount(h.players[0].stack)} <small>bb</small></strong></div>
        <div class="live-felt-bottom"><span>${complete?resultText(h):h.actor===0?'轮到你作决定':'对手正在考虑…'}</span><span>每手初始 100 bb · 无抽水</span></div></section>`;
    }
    function controls(h){
      if(h.status==='complete')return `<div class="hand-result" role="status"><div><span class="eyebrow">这一手已完成</span><h2>${resultText(h)}</h2><p>${h.reason==='showdown'?`你：${h.ranks[0].label} · 对手：${h.ranks[1].label}`:'未摊牌，对手底牌保持隐藏'} <span class="net-result">${signed(h.net[0])} bb</span></p></div><div class="result-actions"><button class="btn secondary" data-play="replay" data-id="${h.id}">复盘这一手</button><button class="btn primary" data-play="next">发下一手 →</button></div></div>`;
      if(h.actor===1)return '<div class="opponent-wait" role="status"><span class="thinking-dot"></span> 对手正在行动，等一会儿就轮到你。</div>';
      const l=P.legal(h);if(to===null)to=l.minTo;if(!l.actions.includes(choice))choice=null;
      const presets=h.street===0?[['2.5 bb',250],['3 bb',300],['最低加注',l.minTo]]:[['1/3 池',h.target+Math.round((P.pot(h)+l.call)/3/50)*50],['1/2 池',h.target+Math.round((P.pot(h)+l.call)/2/50)*50],['3/4 池',h.target+Math.round((P.pot(h)+l.call)*.75/50)*50]];
      const names={fold:'弃牌',call:`跟注 ${amount(l.call)} bb`,check:'过牌',raise:h.target?'加注':'下注'};
      return `<section class="live-controls" aria-label="你的行动"><div class="live-controls-head"><h2>${l.call?`面对 ${amount(l.call)} bb 的跟注`:'你可以免费过牌'}</h2><span>${P.STREETS[h.street]} · ${h.button===0?'按钮位':'大盲位'}</span></div><div class="live-actions">${l.actions.map(a=>`<button class="btn ${choice===a?'action-chosen':'secondary'}" data-play-choice="${a}" aria-pressed="${choice===a}">${names[a]}</button>`).join('')}</div>
        ${choice==='raise'?`<div class="bet-controls"><div class="bet-label"><label for="bet-amount">本轮${h.target?'加注':'下注'}至</label><div><input id="bet-amount" type="number" inputmode="decimal" min="${l.minTo/100}" max="${l.maxTo/100}" step="0.5" value="${to/100}"> <span>bb</span></div></div><input id="bet-slider" aria-label="调整下注大小" type="range" min="${l.minTo}" max="${l.maxTo}" step="1" value="${to}"><div class="bet-presets">${presets.map(([label,n])=>`<button data-play-size="${Math.min(l.maxTo,Math.max(l.minTo,n))}">${label}</button>`).join('')}<button data-play-size="${l.maxTo}">全下</button></div><p class="micro">至少至 ${amount(l.minTo)} bb；这次额外投入 <span id="extra-bet">${amount(to-h.players[0].round)}</span> bb。</p></div>`:''}
        <div class="intent-row"><label for="play-intent">这一步，你在想什么？</label><select id="play-intent">${['不确定','争取价值','让更好的牌弃掉','控制底池','按价格继续','保留筹码'].map(x=>`<option ${intent===x?'selected':''}>${x}</option>`).join('')}</select></div><div class="live-confirm"><button class="link-btn" data-play="hint">${hint?'收起提示':'给我一点提示'}</button><button class="btn primary" data-play="confirm" ${!choice?'disabled':''}>${choice?`确认${names[choice].split(' ')[0]}`:'先选择动作'} →</button></div></section>`;
    }
    function coachPanel(h){
      const r=room(),complete=h.status==='complete',last=h.decisions.at(-1);
      let body;
      if(complete){
        body=`<h3>把过程留给下一手。</h3><p>本手有 ${h.decisions.length} 次你的决策。可以回到每个节点，查看当时的牌面、价格和自己的理由。</p>${last?`<div class="takeaway">${e(last.coach.notes[0])}</div>`:''}<button class="btn secondary" data-play="replay" data-id="${h.id}">逐步复盘 →</button><p class="micro" style="margin-top:16px">输赢只记录本手结果，不用它判定每一步是否正确。</p>`;
      }else if(h.actor===0&&hint){
        const c=P.coach(P.observe(h,0));body=`<h3>先把这个问题想清楚。</h3><p>${c.notes.map(e).join('</p><p style="margin-top:13px">')}</p><div class="estimate"><span>对随机手牌的估算胜率</span><strong>约 ${Math.round(c.rough*100)}%</strong><small>${c.samples} 次抽样，可能有数个百分点波动。</small></div><p class="micro">${c.basis}</p>`;
      }else{
        body=`<h3>${r.mode==='quiet'?'先完整打完，再一起回看。':'每条街，都留下一个判断。'}</h3><p>${h.street===0?'先看位置、手牌和对手的动作。翻前决定了后面以什么范围进入底池。':'公共牌已经改变。重新判断双方可能的牌，再考虑你的下注目的。'}</p><div class="coach-quiet">${r.mode==='quiet'?'不会根据单次动作打分。你仍可以主动打开提示。':'选择一个最接近的决策理由。手牌结束后，它会和当时的牌面一起出现在复盘中。'}</div><p class="micro">陪练使用本机策略模拟。这里提供思考提示；河牌结束后，可在复盘里独立运行 GTO 求解器。</p>`;
      }
      return `<aside class="coach-panel play-coach"><div class="coach-top"><span class="coach-title"><span class="coach-icon">r.</span>陪练笔记</span><button class="link-btn" data-play="mode">${r.mode==='coach'?'切换专注模式':'切换讲解模式'}</button></div><div class="coach-body">${body}</div></aside>`;
    }
    function html(){
      const r=room(),h=r.hand;
      if(!h)return `<div class="page-head"><div><div class="eyebrow">THE PRACTICE TABLE</div><h1>完整打一手。</h1><p>从翻前到河牌，和一个模拟对手练习每一步。</p></div></div><div class="play-intro"><div class="intro-table"><span class="eyebrow">HEADS-UP · NO LIMIT HOLD'EM</span><div class="intro-cards">${card('As')}${card('Kd')}</div><h2>100 bb，从这一手开始。</h2><p>按钮位每手轮换。完成后可以逐步复盘。</p><button class="btn paper" data-play="deal">发第一手牌 →</button></div><section class="panel play-setup"><h2>选一个陪练对手</h2>${Object.entries(P.PROFILES).map(([id,p])=>`<label class="profile-option"><input type="radio" name="opponent" value="${id}" ${r.profile===id?'checked':''}><span><strong>${p.name}</strong><small>${p.description}</small></span></label>`).join('')}<hr class="coach-divider"><p class="micro">只有模拟筹码。双方使用自己的底牌与公共信息作决定；对手看不到你的底牌。</p></section></div>`;
      return `<div class="page-head live-page-head"><div><div class="eyebrow">THE PRACTICE TABLE</div><h1>牌桌陪练 <span class="hand-number">#${String(h.number).padStart(3,'0')}</span></h1></div><div class="table-options"><label for="opponent-select">对手</label><select id="opponent-select" ${h.status==='active'?'disabled':''}>${Object.entries(P.PROFILES).map(([id,p])=>`<option value="${id}" ${r.profile===id?'selected':''}>${p.name}</option>`).join('')}</select><a href="#hands" class="btn secondary">牌局记录</a></div></div><div class="play-layout"><div>${felt(h)}${controls(h)}<details class="action-log" ${h.status==='complete'?'open':''}><summary>本手行动记录 <span>${h.log.filter(x=>!['deal','refund','result'].includes(x.action)).length} 次行动</span></summary><ol>${h.log.map(x=>`<li><span>${P.STREETS[x.street]}</span>${logText(x)}</li>`).join('')}</ol></details></div>${coachPanel(h)}</div>`;
    }
    function historyHtml(){
      const history=room().history;
      if(!history.length)return '<div class="page-head"><div><h1>牌局复盘</h1><p>完整陪练结束后，牌局会自动保存在这里。</p></div></div><div class="empty"><div class="empty-icon">♠</div><h2>从第一手开始。</h2><p>结束后回看你的每次选择，记录一个下一手要注意的地方。</p><a class="btn primary" href="#play">进入陪练桌 →</a></div>';
      return `<div class="page-head"><div><div class="eyebrow">HAND JOURNAL</div><h1>回到那个决定。</h1><p>已完成 ${room().completed} 手牌，保留最近 100 手完整记录。</p></div><a href="#play" class="btn primary">继续陪练 →</a></div><div class="hand-list">${history.map(h=>`<article class="hand-row"><div class="hand-mini-cards">${h.players[0].hole.map(card).join('')}</div><div class="hand-row-info"><h3>第 ${h.number} 手 · ${P.PROFILES[h.profile].name}</h3><p>${h.button===0?'按钮位':'大盲位'} · ${h.reason==='showdown'?'打到摊牌':`${P.STREETS[h.street]}结束`} · ${h.decisions.length} 次决策</p></div><strong class="hand-net">${signed(h.net[0])} bb</strong><button class="bookmark ${h.bookmarked?'marked':''}" data-play="bookmark" data-id="${h.id}" aria-pressed="${!!h.bookmarked}" aria-label="${h.bookmarked?'取消标记':'标记复习'}">${h.bookmarked?'★':'☆'}</button><button class="btn secondary" data-play="replay" data-id="${h.id}">复盘 →</button></article>`).join('')}</div>`;
    }
    function replayHtml(){
      const h=room().history.find(x=>x.id===replayId)||room().history[0];
      if(!h)return historyHtml();replayId=h.id;
      const d=h.decisions[replayStep],ob=d?.observation;
      return `<div class="session-top"><a href="#hands" class="btn ghost">← 全部牌局</a><span class="muted">第 ${h.number} 手 · ${h.decisions.length} 次决策</span><button class="bookmark ${h.bookmarked?'marked':''}" data-play="bookmark" data-id="${h.id}" aria-label="${h.bookmarked?'取消标记':'标记复习'}">${h.bookmarked?'★':'☆'}</button></div><div class="page-head"><div><h1>回看你的思路。</h1><button class="link-btn replay-solver-link" data-solver="jump">查看本节点 GTO 求解 ↓</button><p>${P.PROFILES[h.profile].name} · ${h.button===0?'你在按钮位':'你在大盲位'} · 本手 ${signed(h.net[0])} bb</p></div></div>
        ${!d?'<div class="empty"><h2>这手没有轮到你作决定。</h2><p>对手提前弃牌，行动记录仍然保存在下面。</p></div>':`<div class="replay-layout"><section class="panel decision-timeline"><h2>你的决策</h2>${h.decisions.map((x,i)=>`<button class="timeline-decision ${i===replayStep?'selected':''}" data-replay-step="${i}"><span>${i+1}</span><div><strong>${P.STREETS[x.observation.street]}</strong><small>${({fold:'弃牌',call:'跟注',check:'过牌',raise:x.observation.target?'加注':'下注'})[x.action.type]}${x.action.type==='raise'?`至 ${amount(x.action.to)} bb`:''}</small></div></button>`).join('')}</section><section class="panel replay-detail"><div class="section-head"><h2>${P.STREETS[ob.street]} · 决策 ${replayStep+1}</h2><span class="tag">当时可见的信息</span></div><div class="replay-cards"><div><span>你的手牌</span><div class="board">${ob.hole.map(card).join('')}</div></div><div><span>当时公共牌</span><div class="board">${boardCards(ob.board)}</div></div></div><div class="replay-numbers"><div><span>当时底池</span><strong>${amount(ob.pot)} bb</strong></div><div><span>需要跟注</span><strong>${amount(ob.legal.call)} bb</strong></div><div><span>你的剩余筹码</span><strong>${amount(ob.stack)} bb</strong></div></div><div class="replay-intent"><strong>你的理由</strong><p>${e(d.intent)}</p></div><div class="replay-notes">${d.coach.notes.map(n=>`<p>${e(n)}</p>`).join('')}</div><p class="micro">${e(d.coach.basis)}</p><label class="personal-note-label" for="hand-note">留给下一手的提醒</label><textarea id="hand-note" data-hand-id="${h.id}" placeholder="写下一条你想记住的事…" maxlength="1000">${e(h.note||'')}</textarea><span id="note-status" class="micro" role="status">自动保存在本机</span></section></div>`}
        ${d?`<section ${ob.street!==3?'id="solver-widget"':''} class="lab-replay-entry"><span class="eyebrow">GTO STUDY · ${P.STREETS[ob.street]}</span><h3>把这个决定，放进研究室。</h3><p>带入当时的手牌、公共牌、底池和筹码，自行设定双方范围。${ob.street<2?'该阶段使用抽样多街模型，结果只针对所选样本树。':'完整枚举后续发牌，按有限下注尺度求解。'}</p><button class="btn primary" data-play="lab">用本节点打开 GTO 研究室 →</button></section>`:''}${solverUI.html(h,replayStep)}<details class="action-log" open><summary>完整行动记录</summary><ol>${h.log.map(x=>`<li><span>${P.STREETS[x.street]}</span>${logText(x)}</li>`).join('')}</ol></details>`;
    }
    function handleClick(el){
      if(solverUI.handleClick(el))return true;
      const r=room(),h=r.hand;
      if(el.dataset.playChoice){choice=el.dataset.playChoice;if(choice==='raise')to=P.legal(h).minTo;render();return true;}
      if(el.dataset.playSize){to=Number(el.dataset.playSize);render();return true;}
      if(el.dataset.replayStep!==undefined){replayStep=Number(el.dataset.replayStep);render();return true;}
      const action=el.dataset.play;if(!action)return false;
      if(action==='lab'){const replay=r.history.find(x=>x.id===replayId)||r.history[0],d=replay?.decisions[replayStep];if(d)root.dispatchEvent(new CustomEvent('river:solve',{detail:d}));return true;}
      if(action==='deal'||action==='next'){begin();return true;}
      if(action==='hint'){hint=!hint;render();return true;}
      if(action==='mode'){r.mode=r.mode==='coach'?'quiet':'coach';save();render();return true;}
      if(action==='bookmark'){const found=r.history.find(x=>x.id===el.dataset.id);if(found){found.bookmarked=!found.bookmarked;save();render();}return true;}
      if(action==='replay'){replayId=el.dataset.id;replayStep=0;navigate('replay');return true;}
      if(action==='confirm'){
        if(h?.status!=='active'||h.actor!==0||!choice)return true;
        const legal=P.legal(h),a={type:choice};if(choice==='raise'){const field=document.getElementById('bet-amount'),n=Number(field.value);a.to=Math.round(n*100);if(!Number.isFinite(n)||a.to<legal.minTo||a.to>legal.maxTo){toast(`请输入 ${amount(legal.minTo)} 至 ${amount(legal.maxTo)} bb。`);field.focus();return true;}}
        try{
          const observation=P.observe(h,0),coach=P.coach(observation,a);
          const decision={observation,action:a,intent,coach,logIndex:h.log.length};
          const next=P.act(h,a);next.decisions.push(decision);r.hand=next;collect();resetControls();save();render();
        }catch(error){toast(error.message);}
      }
      return true;
    }
    function handleInput(el){
      solverUI.handleInput(el);
      if(el.id==='bet-slider'){to=Number(el.value);document.getElementById('bet-amount').value=to/100;document.getElementById('extra-bet').textContent=amount(to-room().hand.players[0].round);}
      if(el.id==='bet-amount'){const l=P.legal(room().hand),n=Number(el.value)*100;if(Number.isFinite(n)){to=Math.max(l.minTo,Math.min(l.maxTo,Math.round(n)));document.getElementById('bet-slider').value=to;document.getElementById('extra-bet').textContent=amount(to-room().hand.players[0].round);}}
      if(el.id==='play-intent')intent=el.value;
      if(el.id==='opponent-select'||el.name==='opponent'){if(!room().hand||room().hand.status==='complete'){room().profile=el.value;save();}}
      if(el.id==='hand-note'){const h=room().history.find(x=>x.id===el.dataset.handId);if(h){h.note=el.value;save();document.getElementById('note-status').textContent='已保存';}}
    }
    return {html,historyHtml,replayHtml,handleClick,handleInput,schedule,begin,room};
  }
  root.RiverPlay={create};
})(window);
