(() => {
  'use strict';
  const C = window.RiverCore, D = window.RiverData;
  const KEY = 'river-poker-v1';
  const app = document.getElementById('app');
  const dialog = document.getElementById('lesson-dialog');
  let storageOK = true, persistenceEnabled = true, toastTimer, session = null, view = 'home', previousFocus;
  const blank = () => ({version:1,events:[],review:{},read:[]});
  let db;
  try {
    const raw = localStorage.getItem(KEY);
    db = raw ? JSON.parse(raw) : blank();
    if (db.version !== 1 || !Array.isArray(db.events) || !db.review || !Array.isArray(db.read)) throw Error('Invalid saved data');
    if(db.activeSession){
      const a=db.activeSession;
      if(!Array.isArray(a.questions)||!Number.isInteger(a.index)||a.index<0||a.index>=a.questions.length||a.questions.some(q=>!D.questions.some(x=>x.id===q.id)))throw Error('Invalid session');
      session=a;session.questions=session.questions.map(q=>D.questions.find(x=>x.id===q.id));
      session.answers=session.answers.map(x=>db.events.find(v=>v.id===x.id&&v.at===x.at)||x);
      if(session.latestEvent)session.latestEvent=db.events.find(v=>v.id===session.latestEvent.id&&v.at===session.latestEvent.at)||session.latestEvent;
    }
  } catch (_) { db = blank(); storageOK = false; persistenceEnabled = false; }
  const e = value => String(value).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const save = () => { if(!persistenceEnabled)return;db.activeSession=session&&!session.finished?session:null;try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (_) {storageOK=false;toast('浏览器未能保存记录，当前训练仍可继续。');} };
  function toast(message) {const el=document.getElementById('toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),3200);}
  const icons = {
    lab:'<path d="M5 3h14v18H5zM8 7h8M8 12h2m4 0h2M8 16h2m4 0h2"/>',
    equity:'<path d="m6 18 12-12"/><circle cx="7" cy="7" r="3"/><circle cx="17" cy="17" r="3"/>',
    home:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    play:'<rect x="3" y="5" width="18" height="14" rx="7"/><path d="m12 8 3 4-3 4-3-4z"/>',
    hands:'<path d="M5 3h12v16H5zM17 7h3v15H8v-3M8 7h6M8 11h6"/>',
    lessons:'<path d="M3 4h6a4 4 0 0 1 3 2 4 4 0 0 1 3-2h6v16h-6a4 4 0 0 0-3 2 4 4 0 0 0-3-2H3z"/><path d="M12 6v16"/>',
    review:'<path d="M6 3h13v18H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z"/><path d="M6 3v18M10 8h5M10 12h5"/>',
    progress:'<path d="M3 3v18h18M7 16l5-6 4 2 5-7"/>'
  };
  const icon = name=>`<span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${icons[name]||icons.home}</svg></span>`;
  const baseEvents=()=>db.events.filter(x=>!x.isVariant);
  const dateKey = timestamp=>new Date(timestamp).toLocaleDateString('en-CA');
  const todayEvents=()=>baseEvents().filter(x=>dateKey(x.at)===dateKey(Date.now()));
  function stats(events) {return {count:events.length,correct:events.filter(x=>x.correct).length,rate:events.length?Math.round(events.filter(x=>x.correct).length/events.length*100):null};}
  const reviewIds=()=>Object.keys(db.review).filter(id=>D.questions.some(q=>q.id===id));
  const track = id=>D.tracks.find(t=>t.id===id);
  function shell(content) {
    const nav=[['home','训练大厅'],['equity','胜率练习'],['lab','GTO 研究'],['play','牌桌陪练'],['hands','牌局复盘'],['lessons','基础讲解'],['review','我的错题'],['progress','练习记录']];
    const active=view==='practice'||view==='summary'?'home':view==='replay'?'hands':view;
    app.innerHTML=`<div class="shell"><aside class="sidebar" aria-label="主导航">
      <a href="#home" class="brand" aria-label="RIVER 河岸，训练大厅"><span class="brand-mark" aria-hidden="true">♠</span><span class="brand-text"><span class="brand-name">RIVER</span><span class="brand-sub">河岸 · 德扑练习室</span></span></a>
      <div class="nav-label">你的练习空间</div><nav class="nav">${nav.map(([id,title])=>`<a href="#${id}" class="${active===id?'active':''}" ${active===id?'aria-current="page"':''} aria-label="${title}">${icon(id)}<span class="nav-text">${title}</span>${id==='review'&&reviewIds().length?`<span class="count">${reviewIds().length}</span>`:''}</a>`).join('')}</nav>
      <div class="sidebar-note"><div class="side-name">每次，看清一个决定。</div><p>练习的目标，是把思路带回牌桌。</p><div style="margin-top:20px"><span class="local-dot"></span>记录保存在本机</div><div style="margin-top:5px;font-family:var(--font-mono);font-size:10px">PERSONAL PRACTICE · V1.6</div></div>
      </aside><div class="workspace"><header class="topbar"><span class="topbar-title">♠ &nbsp; 你的个人德扑练习室</span><div class="topbar-right"><span class="tag">完整陪练 · 专项训练 · 牌局复盘</span><span class="avatar" aria-label="个人空间">ME</span></div></header>
      <main class="main view-enter" id="main" tabindex="-1">${!storageOK?'<div class="storage-warning">本机记录暂不可用。本次可以正常练习，结束后请导出记录。</div>':''}${content}</main></div></div>`;
  }
  function footer(){return `<footer class="footer"><span>RIVER 河岸 &nbsp; / &nbsp; 学会做决定。</span><button class="link-btn" data-action="about">训练方法与题目边界 ↗</button></footer>`;}
  function render(){
    if(view==='play')shell(play.html());
    else if(view==='equity')shell(equityPractice.html());
    else if(view==='lab')shell(gtoPage());
    else if(view==='hands')shell(play.historyHtml());
    else if(view==='replay')shell(play.replayHtml());
    else if(view==='practice'&&session)shell(practice());
    else if(view==='summary'&&session)shell(summary());
    else if(view==='lessons')shell(lessons());
    else if(view==='review')shell(review());
    else if(view==='progress')shell(progress());
    else {view='home';shell(home());}
    save();play.schedule(view==='play');equityPractice.schedule(view==='equity');chart.schedule(view==='lab'&&db.gtoMode!=='advanced');
  }
  function gtoPage(){const advanced=db.gtoMode==='advanced';return `<div class="gto-view-switch" role="group" aria-label="GTO 研究模式"><button data-gto-mode="auto" class="${advanced?'':'active'}" aria-pressed="${!advanced}">自动手牌图</button><button data-gto-mode="advanced" class="${advanced?'active':''}" aria-pressed="${advanced}">自定义多街（高级）</button></div>${advanced?lab.html():chart.html()}`;}
  function statRow(items){return `<div class="stat-row">${items.map(x=>`<div class="stat"><div><div class="stat-label">${x[0]}</div><small>${x[2]}</small></div><span class="stat-value">${x[1]}</span></div>`).join('')}</div>`;}
  function home(){
    const today=stats(todayEvents()), all=stats(baseEvents());
    return `<div class="page-head"><div><div class="eyebrow" style="margin-bottom:10px">A little practice. A better decision.</div><h1>下一手，想得更清楚。</h1><p>从一个小局面开始，把每一次选择练明白。</p></div><div class="date-stamp">${new Date().toLocaleDateString('zh-CN',{month:'2-digit',day:'2-digit',weekday:'short'})}</div></div>
      <section class="hero" aria-label="今日训练"><div class="hero-copy"><div class="eyebrow">YOUR PRACTICE TABLE</div><h2>从第一张牌，<br>练到最后一个决定。</h2><p>完整单挑对局，三种陪练风格。打完一手，再回到每次选择，看看当时的理由。</p><div class="hero-actions"><a class="btn paper" href="#play">${db.table?.hand?.status==='active'?'继续这手牌':'进入陪练桌'} ↗</a><button class="btn hero-secondary" data-start="daily">${session&&!session.finished?'继续专项练习':'开始今日训练'}</button></div></div><div class="hero-art" aria-hidden="true"><div class="orbit"></div><div class="hero-card">A<small>♠</small><span class="big-suit">♠</span></div><div class="hero-card second">Q<small>♦</small><span class="big-suit">♦</span></div><div class="art-note">ONE HAND. EVERY DECISION.</div></div></section>
      ${statRow([['今日已练',today.count,'每个决策，都是一次积累'],['判断符合题意',all.rate===null?'—':`${all.rate}%`,all.count?`基于 ${all.count} 次基础题作答`:'完成练习后开始记录'],['等待复习',reviewIds().length,'把没想清楚的地方，再练一次']])}
      <a href="#equity" class="eq-home-promo"><div><span class="eyebrow">NEW · EQUITY & OUTS</span><h2>看到两手牌，你能估准胜率吗？</h2><p>18 道设计题 · 随机出题 · 自己摆牌。先估胜率，再把每一张 outs 看明白。</p></div><span class="btn primary">开始胜率练习 ↗</span></a>
      <div class="section-head"><h2>今天，想练什么？</h2><span class="muted">3 个主题 · 18 道基础题</span></div>
      <div class="track-grid">${D.tracks.map(t=>{const done=new Set(baseEvents().filter(x=>x.kind===t.id).map(x=>x.id)).size;return `<article class="track-card"><div class="track-top"><div class="track-symbol ${t.color}" aria-hidden="true">${t.icon}</div><span class="tag">${t.level} · 专项 ${t.no}</span></div><h3>${t.title}</h3><p>${t.subtitle}</p><div class="track-meta"><span>6 个局面 · 约 ${t.minutes} 分钟</span><span>${done}/6 已练</span></div><div class="thin-bar" aria-label="已练 ${done} / 6"><i style="width:${done/6*100}%"></i></div><div class="track-actions"><button class="link-btn" data-lesson="${t.id}">先学一分钟</button><button class="btn secondary" data-start="${t.id}">开始练习 ↗</button></div></article>`;}).join('')}</div>
      <div class="bottom-note"><span class="note-icon" aria-hidden="true">↳</span><p><strong>先判断，后揭晓。</strong> 练习采用明确给定的教学条件，按决策依据反馈。单手牌的输赢不会变成你的成绩。</p></div>${footer()}`;
  }
  function resetQuestion(){session.answer=null;session.confidence='unsure';session.submitted=false;session.hint=false;session.reason=null;session.result=null;}
  function start(kind,force=false){
    if(kind==='daily'&&session&&!session.finished&&!force){view='practice';render();window.scrollTo(0,0);return;}
    let questions,title;
    if(kind==='daily'){
      // Rotate pairs after each completed daily session; keep the introduction ordered.
      const offset=(db.events.filter(x=>x.sessionEnd&&x.mode==='daily').length%3)*2;
      questions=D.tracks.flatMap(t=>D.questions.filter(q=>q.kind===t.id).slice(offset,offset+2));title='今日训练';
    }else if(kind==='review'){
      questions=reviewIds().sort((a,b)=>db.review[a].due-db.review[b].due).map(id=>D.questions.find(q=>q.id===id)).slice(0,6);title='错题复习';
    }else if(D.questions.some(q=>q.id===kind)){
      questions=[D.questions.find(q=>q.id===kind)];title='错题复习';kind='review';
    }else{questions=D.questions.filter(q=>q.kind===kind);title=track(kind).title;}
    if(!questions.length){toast('暂时没有需要复习的题目。');return;}
    session={questions,title,mode:kind,index:0,answers:[],variant:false,finished:false,started:Date.now()};resetQuestion();view='practice';render();window.scrollTo(0,0);
  }
  function current(){const q=session.questions[session.index];return session.variant?C.variant(q):q;}
  function card(code){const names={s:'黑桃',h:'红桃',d:'方块',c:'梅花'},suits={s:'♠',h:'♥',d:'♦',c:'♣'};const rank=code[0]==='T'?'10':code[0],s=code[1];return `<div class="card ${s==='h'||s==='d'?'red':''}" aria-label="${names[s]}${rank}"><div class="card-rank">${rank}</div><div class="card-suit" aria-hidden="true">${suits[s]}</div><span class="corner" aria-hidden="true">${suits[s]}</span></div>`;}
  function table(q){
    const facing=q.kind!=='bluff';
    return `<section class="table-area" aria-label="牌桌局面"><div class="table-top"><span><b>NLH</b> &nbsp; / &nbsp; 六人桌背景 · 单挑底池</span><span>RIVER &nbsp; 河牌</span></div><div class="poker-table"><div class="felt-oval"></div>
      <div class="seat villain s4"><div class="seat-avatar" aria-hidden="true">♙</div><strong>BB · 对手</strong><br><span>${80-(facing?q.bet:0)} bb</span><br><span class="opponent-bet">${facing?`下注 ${q.bet} bb`:'过牌'}</span></div>
      ${[['s0','UTG'],['s1','HJ'],['s2','CO'],['s3','SB']].map(([cl,p])=>`<div class="seat folded ${cl}"><div class="seat-avatar" aria-hidden="true">${p}</div><span>已弃牌</span></div>`).join('')}
      <div class="board-center"><div class="pot-label">${facing?'底池 · 含对手下注':'当前底池'}</div><div class="pot-value">${C.round(q.pot+(facing?q.bet:0))} <span style="font-size:11px">bb</span></div><div class="board" aria-label="公共牌">${q.board.map(card).join('')}</div></div><span class="dealer" aria-label="庄家位置">D</span><div class="hero-seat"><div class="hole-cards" aria-label="你的手牌">${q.hero.map(card).join('')}</div><div class="hero-name"><b>BTN</b> 你 · 80 bb</div></div></div>
      <div class="table-bottom"><span>下注前底池 <b>${q.pot} bb</b></span><span>${facing?'需跟注':'候选下注'} <b>${q.bet} bb</b> · ${C.pct(q.bet/q.pot)} 底池</span><span>1 bb = 1 个大盲</span></div></section>`;
  }
  function conditions(q){
    let body;
    if(q.kind==='odds')body=`<div class="condition-row"><span>对手下注前底池</span><strong>${q.pot} bb</strong></div><div class="condition-row"><span>对手下注 / 你的跟注</span><strong>${q.bet} bb / ${q.bet} bb</strong></div><p class="condition-note">只计算跟注需要的最低胜率；本题不估计你这手牌的实际胜率。</p>`;
    if(q.kind==='catch')body=`<div class="condition-row"><span>你打不赢的价值组合</span><strong>${q.value} 个</strong></div><div class="condition-row"><span>你能打赢的诈唬组合</span><strong>${q.bluffs} 个</strong></div><div class="range-strip" aria-label="对手设定范围"><span class="value-range" style="width:${q.value/(q.value+q.bluffs)*100}%"></span><span class="bluff-range" style="flex:1"></span></div><div class="range-legend"><span><i class="dot" style="background:#b99562"></i>价值组合</span><span><i class="dot" style="background:#527967"></i>诈唬组合</span></div><p class="condition-note">每个组合等概率，无平局。这个范围由题目给定，只比较跟注和弃牌。</p>`;
    if(q.kind==='bluff')body=`<div class="condition-row"><span>本题设定的对手弃牌率</span><strong>${C.pct(q.folds)}</strong></div><div class="condition-row"><span>被跟注时，你的胜率</span><strong>0%</strong></div><p class="condition-note">对手已过牌。你过牌就直接摊牌且一定输；对手面对下注只会跟注或弃牌。</p>`;
    return `<section class="conditions" aria-label="题目条件"><div class="condition-title"><span>本题已知条件</span><span>忽略抽水</span></div>${body}</section>`;
  }
  function practice(){
    const q=current(),a=session.submitted?C.analyse(q):null;
    return `<div class="session-top"><button class="btn ghost" data-action="pause">← 暂停返回</button><span class="muted" style="font-size:11px">${session.title} &nbsp; ${session.index+1} / ${session.questions.length}</span><div class="session-steps" aria-label="第 ${session.index+1} 题，共 ${session.questions.length} 题">${session.questions.map((_,i)=>`<span class="session-step ${i<session.index?'done':i===session.index?'current':''}"></span>`).join('')}</div></div>
      <div class="section-head"><div class="session-headline"><h1>${q.title}</h1><span>${track(q.kind).skill}</span></div><span class="tag">${session.variant?'变式练习':'教学场景'}</span></div>
      ${session.variant?`<div class="variant-banner"><strong>↻ ${q.change.label}</strong><p>${q.change.description} 先重新判断，再比较两次结果。</p></div>`:''}
      <div class="practice-grid"><div><div>${table(q)}${conditions(q)}</div><section class="decision" aria-labelledby="decision-title"><h2 id="decision-title">${q.prompt}</h2><div class="choices ${q.kind==='odds'?'four':''}" role="group" aria-label="选择你的答案">${C.choices(q).map((o,i)=>`<button class="choice ${session.answer===o.id?'selected':''} ${a?.best.includes(o.id)?'is-best':''} ${session.submitted&&session.answer===o.id&&!session.result.correct?'is-wrong':''}" data-answer="${o.id}" aria-pressed="${session.answer===o.id}" ${session.submitted?'disabled':''}><strong>${o.label}</strong><span>${o.sub}</span></button>`).join('')}</div>
      ${!session.submitted?`<div class="confidence" role="group" aria-label="对这个判断的把握"><span>你有多大把握？</span>${[['sure','很有把握'],['unsure','有点犹豫'],['guess','主要靠猜']].map(([id,label])=>`<button data-confidence="${id}" aria-pressed="${session.confidence===id}" class="${session.confidence===id?'selected':''}">${label}</button>`).join('')}</div><div class="decision-bottom"><span class="key-hint"><kbd>1</kbd>—<kbd>${C.choices(q).length}</kbd> 选择 &nbsp; <kbd>Enter</kbd> 提交</span><button class="btn primary" data-action="submit" ${!session.answer?'disabled':''}>确认选择 →</button></div>`:`<div class="decision-bottom" style="margin-top:18px"><span class="key-hint">${session.variant?'变式已完成，不计入基础题正确率。':'选择已记录。可以看讲解，也可以继续。'}</span><button class="btn primary" data-action="next">${session.index===session.questions.length-1?'查看本次回顾':'下一题'} →</button></div>`}</section></div>
      <aside class="coach-panel" aria-label="教练讲解"><div class="coach-top"><span class="coach-title"><span class="coach-icon" aria-hidden="true">r.</span>教练笔记</span><span class="eyebrow" style="font-size:8px;letter-spacing:1px">Learn by doing</span></div><div class="coach-body">${session.submitted?feedback(q):beforeFeedback(q)}</div></aside></div>${footer()}`;
  }
  function beforeFeedback(q){return `<div class="eyebrow" style="margin-bottom:10px">先判断 · 再理解</div><h3>给自己一点思考的空间。</h3><p>先读牌桌和已知条件，选出你的判断。提交后，我们一起把这一步算清楚。</p>${session.hint?`<div class="hint-box">${q.hint}</div>`:`<div class="coach-quiet">不用急着找“标准答案”。<br>先想一想：这次选择，依据是什么？</div><button class="btn secondary" style="width:100%" data-action="hint">给我一点提示</button>`}<hr class="coach-divider"><p class="coach-small">${track(q.kind).short} · 原创教学题</p><p class="coach-small" style="margin-top:8px">本题答案来自已知条件与数学计算。详细假设见左侧条件卡片。</p><button class="link-btn" style="margin-top:13px" data-lesson="${q.kind}">查看一分钟讲解 ↗</button>`;}
  function explanation(q,a){
    if(q.kind==='odds')return {text:`你需要投入 ${q.bet} bb，跟注后的总底池是 ${q.pot+2*q.bet} bb。因此最低所需胜率是 ${C.pct(a.threshold)}。`,left:['最低所需胜率',C.pct(a.threshold)],right:['跟注后底池',`${q.pot+2*q.bet} bb`],formula:`${q.bet} ÷ (${q.pot} + ${q.bet} + ${q.bet}) = ${C.pct(a.threshold)}`};
    const even=Math.abs(a.ev)<1e-8;
    if(q.kind==='catch')return {text:even?'你的胜率恰好等于跟注门槛。按题目给定的范围和无抽水条件，跟注与弃牌的期望收益相同，两个动作都接受。':`你能打赢 ${q.bluffs} / ${q.value+q.bluffs} 个等概率组合，胜率为 ${C.pct(a.equity)}，${a.ev>0?'高于':'低于'} ${C.pct(a.threshold)} 的跟注门槛。这个条件下，${a.ev>0?'跟注':'弃牌'}更合适。`,left:['你的设定胜率',C.pct(a.equity)],right:['跟注门槛',C.pct(a.threshold)],formula:`跟注 EV = ${C.pct(a.equity)} × ${q.pot+2*q.bet} − ${q.bet}\n= ${C.bb(a.ev)}；弃牌 EV = 0 bb`};
    return {text:even?'对手的弃牌率恰好处于盈亏平衡点。过牌与给定尺度的下注，期望收益都是 0 bb，两个动作都接受。':`这个下注尺度需要至少 ${C.pct(a.threshold)} 的弃牌率。题目给定 ${C.pct(q.folds)}，${a.ev>0?'足以覆盖':'不足以覆盖'}诈唬失败的成本，所以${a.ev>0?'下注':'过牌'}更合适。`,left:['设定弃牌率',C.pct(q.folds)],right:['所需弃牌率',C.pct(a.threshold)],formula:`下注 EV = ${C.pct(q.folds)} × ${q.pot} − ${C.pct(1-q.folds)} × ${q.bet}\n= ${C.bb(a.ev)}；过牌 EV = 0 bb`};
  }
  function reasonReply(q,id){
    const replies={
      odds:{price:'你的思路抓住了价格。记住分母是跟注后的总底池，包含原底池、对手下注和你的跟注。',hand:'手牌强弱决定实际胜率，但这道题只问需要达到的门槛；同样的下注价格，门槛相同。',guess:'下次先在心里补上自己的跟注，再用跟注额除以总底池。可以先练熟半池下注这个例子。'},
      catch:{price:'这是本题的关键：范围给出胜率，价格给出门槛，比较两者后再决定。',hand:'顶对也可能低于跟注门槛。需要把“我的牌还不错”转换成“能打赢对手范围中的多少组合”。',guess:'先把你能赢的组合数，除以对手总组合数。再和右侧的跟注门槛比一比。'},
      bluff:{price:'你已经在比较收益和成本。对手弃牌带来的收入，需要覆盖被跟注时损失的下注。',hand:'这道题已经限定摊牌胜率为零，关键是对手弃牌率是否足够；没牌本身不是下注的理由。',guess:'把两种结果各算一次：对手弃牌时赢底池，被跟注时亏下注。再用给定的概率加权。'}
    };return replies[q.kind][id];
  }
  function feedback(q){
    const a=session.result,ex=explanation(q,a),labels={price:q.kind==='bluff'?'比较收益与成本':'计算价格与胜率',hand:'主要看手牌强弱',guess:'凭感觉判断'};
    return `<div role="status" aria-live="polite"><div class="feedback-heading ${a.correct?'':'wrong'}"><span class="feedback-icon" aria-hidden="true">${a.correct?'✓':'↺'}</span>${a.correct?(a.best.length>1?'两个动作都合理':'这一步，有依据。'):'这一步，值得再看。'}</div><p>${ex.text}</p></div>
      <div class="metrics-pair">${[ex.left,ex.right].map(([label,value])=>`<div class="metric-box"><label>${label}</label><b>${value}</b></div>`).join('')}</div><div class="formula">${ex.formula.replace(/\n/g,'<br>')}</div>
      <div class="reason-title">回想一下，刚才主要依据什么？</div><div class="reason-options">${Object.entries(labels).map(([id,label])=>`<button data-reason="${id}" class="${session.reason===id?'selected':''}" aria-pressed="${session.reason===id}">${label}</button>`).join('')}</div>${session.reason?`<p class="reason-reply">${reasonReply(q,session.reason)}</p>`:''}
      <hr class="coach-divider"><div class="takeaway">${q.takeaway}</div>
      ${!session.variant?`<button class="variant-button" data-action="variant"><span>换一个条件，再练一次<small>${q.change.label}</small></span><span aria-hidden="true">↗</span></button>`:`<p class="coach-small">${variantComparison(q)}</p>`}
      <p class="sample-label">EV = 在本题条件下的期望收益，以当前决策点为起点。${q.kind==='odds'?'本题只考计算门槛。':'不代表真实牌局收益或完整 GTO 策略。'}</p>`;
  }
  function variantComparison(q){const orig=session.questions[session.index],a=C.analyse(orig),b=C.analyse(q);if(q.kind==='odds')return `对照原题：跟注门槛从 ${C.pct(a.threshold)} 变为 ${C.pct(b.threshold)}。`;return `对照原题：${q.kind==='catch'?'跟注':'下注'}的 EV 从 ${C.bb(a.ev)} 变为 ${C.bb(b.ev)}。条件改变时，要重新计算。`;}
  function submit(){
    if(!session||session.submitted||!session.answer)return;
    const q=current(),result=C.grade(q,session.answer);
    const event={id:q.id,baseId:q.baseId||q.id,kind:q.kind,answer:session.answer,correct:result.correct,confidence:session.confidence,hint:session.hint,evLoss:result.evLoss,at:Date.now(),isVariant:!!q.isVariant,isReview:session.mode==='review',mode:session.mode};
    db.events.push(event);db.review=C.queue(db.review,event);session.result=result;session.submitted=true;
    if(!session.variant)session.answers.push(event);
    session.latestEvent=event;save();render();
    if(window.innerWidth<=820)document.querySelector('.coach-panel').scrollIntoView({behavior:'auto',block:'start'});
    else document.querySelector('[data-action="next"]')?.focus({preventScroll:true});
  }
  function next(){
    if(!session?.submitted)return;
    if(session.index===session.questions.length-1){session.finished=true;const last=session.answers.at(-1);if(last)last.sessionEnd=true;save();view='summary';}
    else{session.index++;session.variant=false;resetQuestion();}
    render();window.scrollTo(0,0);
  }
  function summary(){
    const s=stats(session.answers),wrong=session.answers.filter(x=>!x.correct),highConfidence=wrong.filter(x=>x.confidence==='sure').length;
    const takeaway=wrong.length?D.questions.find(q=>q.id===wrong[0].id).takeaway:'尝试变式时，先找出改变的条件，再重新计算。';
    return `<div class="session-end"><div class="summary-hero"><div><div class="eyebrow" style="color:#bdccb8">SESSION COMPLETE</div><h1>今天，多想清楚了一点。</h1><p>${session.title}已完成。把这一点，带到下一手牌。</p></div><div class="summary-emblem" aria-hidden="true">♠</div></div>
      ${statRow([['完成基础题',s.count,'变式单独记录'],['符合题意',`${s.correct}/${s.count}`,'按题目条件评价'],['值得再看',wrong.length,highConfidence?`${highConfidence} 题曾很有把握`:'错误已进入复习清单']])}
      <div class="panel"><div class="eyebrow" style="margin-bottom:10px">带走一条提醒</div><h2 style="font-size:20px;margin-bottom:6px">${takeaway}</h2><p class="muted" style="font-size:11px">下一次先回想判断步骤，再看答案。</p></div>
      <div class="summary-table">${session.answers.map((x,i)=>{const q=D.questions.find(q=>q.id===x.id);return `<div class="summary-row"><div><span class="muted mono">${String(i+1).padStart(2,'0')}</span> &nbsp; ${q.title}<br><span class="muted" style="font-size:10px;margin-left:28px">${track(q.kind).short}${x.hint?' · 使用过提示':''}</span></div><span class="result-pill ${x.correct?'':'wrong'}">${x.correct?'符合题意':'需要复习'}</span></div>`;}).join('')}</div>
      <div class="decision-bottom"><a href="#home" class="btn secondary">返回训练大厅</a>${wrong.length?'<a class="btn primary" href="#review">看看我的错题 →</a>':'<button class="btn primary" data-start="daily" data-force="true">再来一组 →</button>'}</div>${footer()}</div>`;
  }
  function lessons(){return `<div class="page-head"><div><div class="eyebrow" style="margin-bottom:10px">THE FUNDAMENTALS</div><h1>先理解，再上桌。</h1><p>一分钟，一个概念。读完就用一道题试试。</p></div></div><div class="lesson-grid">${D.tracks.map(t=>`<article class="lesson-card"><div class="lesson-no">${t.no}</div><span class="tag" style="align-self:start">${db.read.includes(t.id)?'已阅读':'约 1 分钟'}</span><h2>${D.lessons[t.id].title}</h2><p>${D.lessons[t.id].intro}</p><button class="btn secondary" data-lesson="${t.id}">读一读，再练习 ↗</button></article>`).join('')}</div><div class="bottom-note"><span class="note-icon">↳</span><p>讲解与习题为本产品原创整理；教学方法参考 GTO Wizard 的专项训练与 PokerCoaching 的互动手牌问答。</p></div>${footer()}`;}
  function review(){
    const ids=reviewIds().sort((a,b)=>db.review[a].due-db.review[b].due),due=ids.filter(id=>db.review[id].due<=Date.now()).length;
    return `<div class="page-head"><div><div class="eyebrow" style="margin-bottom:10px">REVISIT & REFINE</div><h1>把犹豫，练成理解。</h1><p>${ids.length?`${ids.length} 个局面等待巩固，其中 ${due} 个已到建议复习时间。`:'还没有错题。完成练习后，需要巩固的局面会出现在这里。'}</p></div>${ids.length?'<button class="btn primary" data-start="review">开始复习 →</button>':''}</div>
      ${!ids.length?`<div class="empty"><div class="empty-icon">♧</div><h2>给进步，留一个位置。</h2><p>答错的基础题或变式会进入这里。复习基础题连续答对两次后，移出清单。</p><button class="btn primary" data-start="daily">去练几手 →</button></div>`:`<div class="review-list">${ids.map(id=>{const q=D.questions.find(x=>x.id===id),r=db.review[id],remaining=Math.max(1,Math.ceil((r.due-Date.now())/86400000));return `<article class="review-card"><div class="review-icon">${track(q.kind).icon}</div><div class="review-info"><h3>${q.title}</h3><p>${track(q.kind).short} · 错过 ${r.mistakes} 次 · 复习连续答对 ${r.streak}/2 次</p></div><span class="tag">${r.due<=Date.now()?'建议现在复习':`建议 ${remaining} 天后`}</span><button class="btn secondary" data-start="${id}">重练 →</button></article>`;}).join('')}</div><p class="muted" style="font-size:11px;margin-top:20px">错题建议 1 天后再练；第一次复习答对后，隔 3 天再检验。你也可以随时提前练习。</p>`}${footer()}`;
  }
  function progress(){
    const ev=baseEvents(),s=stats(ev),high=ev.filter(x=>x.confidence==='sure'),hs=stats(high);
    const days=Array.from({length:7},(_,i)=>{const day=new Date();day.setDate(day.getDate()-(6-i));return {label:day.toLocaleDateString('zh-CN',{weekday:'short'}).replace('周',''),count:ev.filter(x=>dateKey(x.at)===dateKey(day)).length};});
    const max=Math.max(...days.map(d=>d.count),1);
    return `<div class="page-head"><div><div class="eyebrow" style="margin-bottom:10px">YOUR PRACTICE JOURNAL</div><h1>进步，留得下痕迹。</h1><p>看一看练过什么，哪些判断还需要时间。</p></div></div>
      ${statRow([['累计基础题',s.count,`${db.events.filter(x=>x.isVariant).length} 次变式另行记录`],['判断符合题意',s.rate===null?'—':`${s.rate}%`,'包含重复练习，不代表实战胜率'],['有把握时的正确率',hs.rate===null?'—':`${hs.rate}%`,`${hs.count} 次选择“很有把握”`]])}
      <div class="progress-panels"><section class="panel"><h2>各主题的练习情况</h2>${D.tracks.map(t=>{const st=stats(ev.filter(x=>x.kind===t.id));return `<div class="skill-row"><div class="skill-label"><span>${t.short}</span><small>${st.count?`${st.rate}% · ${st.count} 次`:'还没开始'}</small></div><div class="thin-bar"><i style="width:${st.rate||0}%"></i></div></div>`;}).join('')}<p class="muted" style="font-size:10px;margin-top:23px">展示符合题意的比例。题库较小，重复做对不等于已掌握所有同类局面。</p></section><section class="panel"><h2>最近 7 天</h2><div class="week-chart" aria-label="每日完成基础题数">${days.map((d,i)=>`<div class="day-col ${i===6?'today':''}"><span>${d.count}</span><div class="day-bar" style="height:${Math.max(3,d.count/max*100)}px"></div><span>${i===6?'今天':`周${d.label}`}</span></div>`).join('')}</div></section></div>
      <a class="eq-home-promo" href="#equity"><div><span class="eyebrow">EQUITY JOURNAL</span><h2>胜率练习 · ${equityPractice.summary().count} 次判断</h2><p>查看估计偏差，或从最近的局面重新练起。</p></div><span class="btn secondary">查看胜率记录 ↗</span></a><div class="data-actions"><button class="btn secondary" data-action="export">导出练习记录 ↓</button><button class="btn secondary" data-action="import">导入练习记录 ↑</button><p>包含专项作答、胜率练习、牌局、笔记和本机求解结果。导入后可重新计算河牌策略。</p></div>${footer()}`;
  }
  function showDialog(html){previousFocus=document.activeElement;dialog.innerHTML=html;dialog.showModal();dialog.querySelector('button')?.focus();}
  function closeDialog(){dialog.close();previousFocus?.isConnected&&previousFocus.focus();}
  function showLesson(id){
    const l=D.lessons[id];if(!l)return;
    if(!db.read.includes(id)){db.read.push(id);save();}
    showDialog(`<div class="dialog-head"><div><div class="eyebrow" style="margin-bottom:12px">一分钟讲解 · ${track(id).short}</div><h2 id="lesson-title">${l.title}</h2></div><button class="close-dialog" data-action="close" aria-label="关闭讲解">×</button></div><div class="dialog-copy"><p>${l.intro}</p><div class="formula">${l.formula}</div><p>${l.example}</p><ul>${l.points.map(p=>`<li>${p}</li>`).join('')}</ul>${l.source?`<div class="dialog-source">延伸阅读：<a href="${l.source}" target="_blank" rel="noopener noreferrer">${l.sourceName} ↗</a></div>`:'<div class="dialog-source">本节由给定条件直接推导，示例与题目为原创。</div>'}</div><div class="dialog-actions"><button class="btn secondary" data-action="close">${session&&!session.finished?'返回当前练习':'先消化一下'}</button>${session&&!session.finished?'':`<button class="btn primary" data-start="${id}">练一道试试 →</button>`}</div>`);
  }
  function about(){showDialog(`<div class="dialog-head"><div><div class="eyebrow" style="margin-bottom:12px">RIVER · VERSION 1.6</div><h2 id="lesson-title">训练方法与题目边界</h2></div><button class="close-dialog" data-action="close" aria-label="关闭说明">×</button></div><div class="dialog-copy"><p>RIVER 河岸把完整牌局、专项训练和逐步复盘放在同一个练习空间。</p><ul><li>6 / 9 人桌自动图：支持座位、此前行动、多人跟注和摊牌，修正长时间运行的随机数精度问题；剩余两三人时遍历全部动作并平均 8 次公共牌抽样。标准与深入计算各做三组独立复算，分歧大的格子标灰；普通加注和全下分色，支持同花与不同花对比。只研究翻前，未提供 Nash 收敛保证。</li><li>自动手牌图：不需要输入范围，双方从全部 169 类起手牌开始，在单挑翻前简化模型中共同求解。点击矩阵查看加注、平跟、弃牌的频率和 EV。非全下跟注后也假设不再下注、直接发完公共牌；不等同完整多街 GTO。</li><li>完整陪练：无限注德州扑克单挑，每手初始 100 bb，按钮位轮换；支持翻前到河牌、全下、摊牌和平分底池。</li><li>三种本机模拟对手，根据自己的手牌和可见信息行动，不使用你的底牌。它们是启发式陪练，不是 GTO 对手。</li><li>胜率与 Outs：18 道原创设计题、随机题和自己摆牌，覆盖翻前、翻牌和转牌。双方明牌，先估最终权益，再查看独赢、平分、落败与逐张 outs。翻牌和转牌完整枚举，翻前使用 50,000 次抽样。</li><li>18 道基础题与 18 道变式，保留六人桌背景下的单挑河牌教学节点。范围和频率由题目明确给定。</li><li>所有训练忽略抽水。专项按公式评分；完整陪练保留决策与复盘提示。河牌复盘保留原有 CFR+ 求解器；GTO 研究室支持任意一街，包含后续发牌与下注。转牌、河牌完整枚举发牌；翻前、翻牌使用抽样发牌树，误差仅针对样本模型，不是完整德扑的精度。</li><li>陪练提示使用本机数学计算和规则讲解，尚未接入自由对话 AI。复盘求解器独立计算动作频率、EV 与最佳应对误差；你输入的范围是模型假设。</li><li>未完成的牌局与专项进度会在本机恢复；记录支持导入、导出。跨浏览器需要手动迁移。</li></ul><p>教学题和界面为原创。参考教学方式：</p><div class="dialog-source"><a href="https://help.gtowizard.com/how-to-use-the-trainer/" target="_blank" rel="noopener noreferrer">GTO Wizard：专项训练与反馈 ↗</a><br><a href="https://pokercoaching.com/welcome/" target="_blank" rel="noopener noreferrer">PokerCoaching：互动手牌问答 ↗</a><br><a href="https://www.pokerstars.com/poker/learn/news/strategy-to-play-heads-up-poker/" target="_blank" rel="noopener noreferrer">PokerStars：单挑位置与行动顺序 ↗</a></div></div><div class="dialog-actions"><button class="btn primary" data-action="close">明白了</button></div>`);}
  function exportData(){
    const json=JSON.stringify({...db,exportedAt:new Date().toISOString(),app:'RIVER 河岸',description:'给定教学条件下的练习记录'},null,2);
    const url=URL.createObjectURL(new Blob([json],{type:'application/json;charset=utf-8'}));
    showDialog(`<div class="dialog-head"><h2 id="lesson-title">导出练习记录</h2><button class="close-dialog" data-action="close" aria-label="关闭导出">×</button></div><div class="dialog-copy"><p>下载 JSON 文件，或直接复制下方内容保存。浏览器未开始下载时，复制方式仍然可用。</p><label for="export-json" class="muted" style="font-size:11px">你的练习记录 · JSON</label><textarea id="export-json" readonly spellcheck="false" style="display:block;width:100%;height:220px;margin-top:8px;padding:12px;background:var(--bg);border:1px solid var(--line);border-radius:7px;font-family:var(--font-mono);font-size:11px;resize:vertical">${e(json)}</textarea></div><div class="dialog-actions"><button class="btn secondary" data-action="select-export">选择全部内容</button><a class="btn primary" href="${url}" download="river-practice-${dateKey(Date.now())}.json">下载 JSON ↓</a></div>`);
    dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
  }
  function importDialog(){showDialog(`<div class="dialog-head"><h2 id="lesson-title">导入练习记录</h2><button class="close-dialog" data-action="close" aria-label="关闭导入">×</button></div><div class="dialog-copy"><p>选择导出的 JSON 文件，或粘贴记录内容。只合并新的作答和已完成牌局，保留你当前未完成的练习。</p><label for="import-file">选择记录文件</label><input id="import-file" type="file" accept=".json,application/json" style="display:block;margin:12px 0 20px;max-width:100%"><label for="import-json">或粘贴 JSON</label><textarea id="import-json" class="import-text" spellcheck="false" placeholder="把导出的 JSON 内容粘贴到这里"></textarea><p id="import-error" class="import-error" role="alert"></p></div><div class="dialog-actions"><button class="btn secondary" data-action="close">取消</button><button class="btn primary" data-action="apply-import">合并记录 →</button></div>`);}
  function applyImport(){
    try{
      const text=document.getElementById('import-json').value;if(text.length>5000000)throw Error('文件过大，请使用不超过 5 MB 的记录。');
      const result=RiverStorage.merge(db,JSON.parse(text),{core:C,data:D,poker:RiverPoker});
      db=result.db;persistenceEnabled=true;storageOK=true;save();closeDialog();render();toast(`已合并 ${result.addedEvents} 次专项作答、${result.addedEquity} 次胜率作答、${result.addedHands} 手牌局。`);
    }catch(error){document.getElementById('import-error').textContent=error instanceof SyntaxError?'JSON 格式不正确，记录尚未改变。':error.message;}
  }
  document.addEventListener('click',event=>{
    const el=event.target.closest('button');if(!el||el.disabled)return;
    if(el.dataset.gtoMode){db.gtoMode=el.dataset.gtoMode;save();render();return;}
    if(chart.handleClick(el)||lab.handleClick(el)||equityPractice.handleClick(el)||play.handleClick(el))return;
    if(el.dataset.start){if(dialog.open)closeDialog();start(el.dataset.start,el.dataset.force==='true');return;}
    if(el.dataset.lesson){showLesson(el.dataset.lesson);return;}
    if(el.dataset.answer&&session&&!session.submitted){session.answer=el.dataset.answer;render();document.querySelector(`[data-answer="${session.answer}"]`)?.focus({preventScroll:true});return;}
    if(el.dataset.confidence&&session&&!session.submitted){session.confidence=el.dataset.confidence;render();document.querySelector(`[data-confidence="${session.confidence}"]`)?.focus({preventScroll:true});return;}
    if(el.dataset.reason&&session?.submitted){session.reason=el.dataset.reason;if(session.latestEvent)session.latestEvent.reason=session.reason;save();render();document.querySelector(`[data-reason="${session.reason}"]`)?.focus({preventScroll:true});return;}
    const action=el.dataset.action;
    if(action==='submit')submit();
    if(action==='next')next();
    if(action==='hint'&&session){session.hint=true;render();}
    if(action==='variant'&&session?.submitted&&!session.variant){session.variant=true;resetQuestion();render();window.scrollTo(0,0);}
    if(action==='pause'){view='home';render();window.scrollTo(0,0);toast('已暂停，可从“继续这次练习”返回。');}
    if(action==='close')closeDialog();
    if(action==='about')about();
    if(action==='export')exportData();
    if(action==='import')importDialog();
    if(action==='apply-import')applyImport();
    if(action==='select-export'){const field=document.getElementById('export-json');field.focus();field.select();toast('内容已全选，按 Ctrl+C 复制；手机上可长按复制。');}
  });
  document.addEventListener('input',event=>{play.handleInput(event.target);equityPractice.handleInput(event.target);lab.handleInput(event.target);});
  document.addEventListener('change',async event=>{
    chart.handleInput(event.target);
    play.handleInput(event.target);
    equityPractice.handleInput(event.target);lab.handleInput(event.target);
    if(event.target.id==='import-file'&&event.target.files[0]){
      const file=event.target.files[0];
      if(file.size>5000000){document.getElementById('import-error').textContent='文件过大，请使用不超过 5 MB 的记录。';return;}
      try{document.getElementById('import-json').value=await file.text();document.getElementById('import-error').textContent='';}catch(_){document.getElementById('import-error').textContent='无法读取这个文件。';}
    }
  });
  document.addEventListener('keydown',event=>{
    if(!dialog.open&&chart.handleKey(event))return;
    if(dialog.open||view!=='practice'||!session||event.ctrlKey||event.metaKey||event.altKey||/INPUT|TEXTAREA|SELECT/.test(event.target.tagName))return;
    if(/^[1-4]$/.test(event.key)&&!session.submitted){const option=C.choices(current())[Number(event.key)-1];if(option){event.preventDefault();session.answer=option.id;render();document.querySelector(`[data-answer="${option.id}"]`)?.focus({preventScroll:true});}}
    if(event.key==='Enter'&&!session.submitted&&session.answer&&(!event.target.closest('button')||event.target.closest('[data-answer]'))){event.preventDefault();submit();}
  });
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeDialog();}});
  dialog.addEventListener('cancel',()=>previousFocus?.isConnected&&previousFocus.focus());
  function navigate(target){view=target;history.replaceState(null,'',`#${target}`);render();window.scrollTo(0,0);}
  function route(){const target=location.hash.slice(1);if(['home','equity','lab','play','hands','replay','lessons','review','progress'].includes(target)){view=target;render();window.scrollTo(0,0);}else{view='home';render();}}
  window.addEventListener('hashchange',route);
  // Intercept same-hash navigation so the home link also exits a training view.
  document.addEventListener('click',event=>{const a=event.target.closest('a[href^="#"]');if(a&&a.getAttribute('href')!=='#main'){const target=a.getAttribute('href').slice(1);if(location.hash===`#${target}`){event.preventDefault();view=target;render();window.scrollTo(0,0);}}});
  const play=RiverPlay.create({getData:()=>db,save,render,card,escape:e,showDialog,closeDialog,toast,navigate});
  const equityPractice=RiverEquityUI.create({getData:()=>db,save,render,card,escape:e,navigate});
  const lab=RiverLabUI.create({getData:()=>db,save,render,card,escape:e,navigate,showDialog});
  const chart=RiverChartUI.create({getData:()=>db,save,render,escape:e,showDialog});
  window.addEventListener('river:solve',event=>{db.gtoMode='advanced';lab.loadDecision(event.detail);});
  document.addEventListener('visibilitychange',()=>play.schedule(view==='play'));
  if(location.hash)route();else render();
})();
