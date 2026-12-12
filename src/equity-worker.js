self.onmessage=event=>{
  try{const {question,target}=event.data;const result=RiverEquity.analyse(question,{target,onProgress:progress=>self.postMessage({type:'progress',...progress})});self.postMessage({type:'result',result});}
  catch(error){self.postMessage({type:'error',message:error.message});}
};
