let games=[];
self.onmessage=event=>{
  const request=event.data,start=performance.now(),presets={quick:{global:30000,focus:30000,samples:128,runs:1},standard:{global:60000,focus:90000,samples:512,runs:3},deep:{global:120000,focus:180000,samples:512,runs:3}},budget=presets[request.budget]||presets.standard;
  try{
    if(request.type==='solve')games=[];
    const results=[];
    for(let run=0;run<budget.runs;run++){
      const fresh=!games[run],seed=((request.config.seed||20260913)+run*1000003)>>>0;
      const game=games[run]||(games[run]=RiverMultiplayer.create({...request.config,seed})),path=request.path??game.scenePath(request.position,request.scene,request.opponent);game.stateAt(path);
      const progress=(phase,done,total)=>self.postMessage({type:'progress',phase:`第 ${run+1} / ${budget.runs} 组 · ${phase}`,done,total,run:run+1,runs:budget.runs,elapsedMs:performance.now()-start});
      if(fresh)for(let i=0;i<budget.global&&!game.limited;i+=1000){game.step(Math.min(1000,budget.global-i));progress('全桌训练',Math.min(i+1000,budget.global),budget.global);}
      let focusPasses=0;for(let i=0;i<budget.focus&&!game.limited;i+=1000){focusPasses=game.focus(path,Math.min(1000,budget.focus-i));if(i%5000===0)progress('当前行动线',Math.min(i+1000,budget.focus),budget.focus);}
      const samples=request.config.players===9&&budget.samples===512?2048:budget.samples;
      const node=game.inspect(path,samples,p=>progress('评估各手牌 EV',p.row,p.rows));
      results.push({...game.metadata(),node,focusPasses,budget:request.budget});
      const result={...results[0],elapsedMs:performance.now()-start,validation:RiverMultiplayer.compareRuns(results)};
      self.postMessage({type:run===budget.runs-1?'result':'preview',result});
    }
  }catch(err){self.postMessage({type:'error',message:err.message});}
};
