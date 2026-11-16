import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, relative, sep } from 'node:path';
import { openVisitorCounter, handleVisitorRequest } from './visitor-counter.mjs';
import { fileURLToPath } from 'node:url';

const projectRoot=fileURLToPath(new URL('../',import.meta.url));
const root=resolve(projectRoot,process.argv[2]||'.');
const port=Number(process.env.PORT||4000);
const databasePath=resolve(projectRoot,process.env.VISITOR_DB || '.visitor-data/visitors.sqlite');
const counter=openVisitorCounter(databasePath);
const publicDirectories=new Set(['assets','data','src']);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.ttf':'font/ttf'};
const server=http.createServer(async(req,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(pathname==='/api/visitors')return await handleVisitorRequest(req,res,counter);
    let path=resolve(root,'.'+pathname);
    if(path!==root&&!path.startsWith(root+sep)){res.writeHead(403);res.end('Forbidden');return;}
    if(path===root)path=resolve(root,'index.html');
    if(path===databasePath || path.startsWith(databasePath+'-')){res.writeHead(404);res.end('Not found');return;}
    const parts=relative(root,path).split(sep);
    if(parts[0]!=='index.html'&&!publicDirectories.has(parts[0]) || parts.some(part=>part.startsWith('.'))){
      res.writeHead(404);res.end('Not found');return;
    }
    if((await stat(path)).isDirectory()){res.writeHead(404);res.end('Not found');return;}
    const file=await readFile(path);
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(file);
  }catch{res.writeHead(404,{'Content-Type':'text/plain'});res.end('Not found');}
});
server.listen(port,'0.0.0.0',()=>console.log(`Listening: http://0.0.0.0:${port}\nLocal: http://127.0.0.1:${port}`));
