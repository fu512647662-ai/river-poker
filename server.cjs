'use strict';
const http=require('node:http');const fs=require('node:fs');const path=require('node:path');
function createServer(root=__dirname){
  return http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end('Method not allowed');}
    if(url.pathname==='/health'){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});return res.end(req.method==='HEAD'?'':JSON.stringify({app:'river-poker-local',version:'1.6.0'}));}
    if(!['/','/index.html','/favicon.ico'].includes(url.pathname)){res.writeHead(404);return res.end('Not found');}
    if(url.pathname==='/favicon.ico'){res.writeHead(204);return res.end();}
    const file=path.join(root,'index.html');
    if(!fs.existsSync(file)){res.writeHead(503);return res.end('Run npm run build first.');}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    if(req.method==='HEAD')res.end();else fs.createReadStream(file).pipe(res);
  });
}
if(require.main===module){
  const at=process.argv.indexOf('--port');const port=at>=0?Number(process.argv[at+1]):8787;
  if(!Number.isInteger(port)||port<1024||port>65535){console.error('Invalid port.');process.exit(1);}
  const server=createServer();server.on('error',error=>{console.error(error.code==='EADDRINUSE'?`Port ${port} is already in use. Try: node server.cjs --port 8788`:error.message);process.exitCode=1;});
  server.listen(port,'127.0.0.1',()=>console.log(`RIVER is running: http://127.0.0.1:${port}/\nPress Ctrl+C to stop.`));
}
module.exports={createServer};
