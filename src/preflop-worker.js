self.onmessage=event=>{
  const start=performance.now();
  try{
    const game=RiverPreflop.create(event.data.config,RiverPreflopEquity);let reason='iterations';
    while(game.iterations<1500){
      game.step(1);
      if(game.iterations%50===0||performance.now()-start>25000){
        const accuracy=game.accuracy();self.postMessage({type:'progress',iterations:game.iterations,gap:accuracy.exploitability,elapsedMs:performance.now()-start});
        if(accuracy.exploitability<=.0075){reason='target';break;}
        if(performance.now()-start>=25000){reason='time';break;}
      }
    }
    const result=game.result();result.elapsedMs=performance.now()-start;result.reachedTarget=result.accuracy.exploitability<=.0075;result.reason=reason;self.postMessage({type:'result',result});
  }catch(err){self.postMessage({type:'error',message:err.message});}
};
