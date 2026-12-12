self.onmessage=event=>{
  const started=performance.now();
  try{
    const {input,maxIterations=1500,maxSeconds=20}=event.data;
    if(![300,1500,5000].includes(maxIterations)||![10,30,90].includes(maxSeconds))throw Error('无效的计算预算。');
    const game=RiverMulti.create(input);let accuracy,stopReason='iterations';
    self.postMessage({type:'progress',iterations:0,elapsedMs:performance.now()-started,message:'决策树已构建，开始迭代。'});
    while(game.iterations<maxIterations){
      game.step(1);
      if(game.iterations%25===0||performance.now()-started>maxSeconds*1000){
        accuracy=game.accuracy();const elapsedMs=performance.now()-started;
        self.postMessage({type:'progress',iterations:game.iterations,elapsedMs,percentPot:accuracy.percentPot});
        if(accuracy.percentPot<=.5){stopReason='target';break;}
        if(elapsedMs>=maxSeconds*1000){stopReason='time';break;}
      }
    }
    const result=game.result();result.elapsedMs=performance.now()-started;result.reachedTarget=result.accuracy.percentPot<=.5;result.stopReason=stopReason;
    self.postMessage({type:'result',result});
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
