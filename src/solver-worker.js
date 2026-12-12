'use strict';
self.onmessage=event=>{
  try{
    const {input,maxIterations=4000,targetPercent=.5}=event.data;
    if(!Number.isInteger(maxIterations)||maxIterations<100||maxIterations>30000||!Number.isFinite(targetPercent)||targetPercent<=0)throw Error('无效的计算设置。');
    const start=performance.now(),solver=RiverSolver.create(input);let metrics;
    while(solver.iterations<maxIterations){
      solver.step(Math.min(100,maxIterations-solver.iterations));metrics=solver.accuracy();
      self.postMessage({type:'progress',iterations:solver.iterations,maxIterations,percentPot:metrics.percentPot,elapsedMs:performance.now()-start});
      if(solver.iterations>=200&&metrics.percentPot<=targetPercent)break;
    }
    self.postMessage({type:'result',result:{...solver.result(),elapsedMs:performance.now()-start,targetPercent,reachedTarget:metrics.percentPot<=targetPercent}});
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
