const fs=require('node:fs'),P=require('./src/poker.js'),F=require('./src/preflop.js');
const hands=F.classes,all=hands.map(F.combos),samples=2048,upper=[],started=Date.now(),deck=P.deck();
for(let i=0;i<hands.length;i++){
  for(let j=i+1;j<hands.length;j++){
    const pairs=[];for(const a of all[i])for(const b of all[j])if(F.compatible(a,b))pairs.push({a,b,pool:deck.filter(c=>!a.includes(c)&&!b.includes(c))});
    const rng=P.random(20260912+i*9973+j*37);let equity=0;
    for(let t=0;t<samples;t++){
      const x=pairs[Math.floor(rng()*pairs.length)],swaps=[];
      for(let k=0;k<5;k++){const n=k+Math.floor(rng()*(48-k));swaps.push(n);[x.pool[k],x.pool[n]]=[x.pool[n],x.pool[k]];}
      const board=x.pool.slice(0,5),cmp=Math.sign(P.evaluate([...x.a,...board]).score-P.evaluate([...x.b,...board]).score);equity+=cmp>0?1:cmp===0?.5:0;
      for(let k=4;k>=0;k--){const n=swaps[k];[x.pool[k],x.pool[n]]=[x.pool[n],x.pool[k]];}
    }
    upper.push(Math.round(equity/samples*1000000));
  }
  if(i%20===0)console.log(JSON.stringify({row:i,pairs:upper.length,seconds:Math.round((Date.now()-started)/1000)}));
}
const data={version:1,samplesPerPair:samples,seed:20260912,method:'uniform compatible suits and five-card runouts; ties count half',hands,upper};
fs.writeFileSync(require('node:path').join(__dirname,'src/preflop-equity.js'),`(function(r){const d=${JSON.stringify(data)};r.RiverPreflopEquity=d;if(typeof module!=='undefined'&&module.exports)module.exports=d;})(typeof window==='undefined'?globalThis:window);\n`);
console.log(JSON.stringify({complete:true,pairs:upper.length,runouts:upper.length*samples,seconds:(Date.now()-started)/1000}));
