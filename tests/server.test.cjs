const {test}=require('node:test');const assert=require('node:assert/strict');const {createServer}=require('../server.cjs');const path=require('node:path');
test('local server serves the product and rejects unrelated paths and writes',async()=>{
  const server=createServer(path.join(__dirname,'..'));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const base=`http://127.0.0.1:${server.address().port}`;
    const page=await fetch(base);assert.equal(page.status,200);assert.match(await page.text(),/RIVER 河岸/);
    const health=await(await fetch(base+'/health')).json();assert.equal(health.app,'river-poker-local');
    assert.equal((await fetch(base+'/server.cjs')).status,404);
    assert.equal((await fetch(base,{method:'POST'})).status,405);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
