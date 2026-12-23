import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {readdir,readFile,realpath,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=await realpath(resolve(import.meta.dirname,'../dist-site'));
const library=await realpath(resolve(import.meta.dirname,'../../artifacts/local-music/albums'));
const prefix='/elma-emy';
const port=Number(process.env.DESK_MUSIC_PORT || 4402);
const mime={'.mp3':'audio/mpeg','.m4a':'audio/mp4','.flac':'audio/flac','.wav':'audio/wav','.ogg':'audio/ogg',
 '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.txt':'text/plain; charset=utf-8','.json':'application/json','.webp':'image/webp','.avif':'image/avif',
 '.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const urls=new Map();
const pools={letters:[],elma:[]};
for (const [key, dir] of [['letters','03-ongaku'],['elma','04-elma']]) {
 const folder=resolve(library,dir);
 for(const entry of (await readdir(folder,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
  if(!entry.isFile())continue;
  const ext=extname(entry.name).toLowerCase();
  const id=entry.name.match(/^(\d\d) - /)?.[1];
  if(!id || !mime[ext]?.startsWith('audio/'))continue;
  const url='/__desk_music/'+key+'/'+id+ext;
  if(urls.has(url))throw Error('Duplicate track number: '+url);
  const file=await realpath(resolve(folder,entry.name));
  if(!file.startsWith(folder+sep))throw Error('Unexpected library location');
  urls.set(url,file);
  pools[key].push(url);
 }
}
const escaped=JSON.stringify(pools).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
async function serve(req,res,file,asAudio=false) {
 const ext=extname(file).toLowerCase();
 const info=await stat(file);
 const headers={'content-type':mime[ext] || 'application/octet-stream','cache-control':'private, no-store'};
 if(ext==='.html') {
   const original=await readFile(file,'utf8');
   const body=Buffer.from(original.replace(/data-desk-music="[^"]*"/,'data-desk-music="'+escaped+'"'));
   headers['content-length']=body.length;
   res.writeHead(200,headers).end(req.method==='HEAD'?undefined:body);return;
 }
 const range=asAudio && req.headers.range;
 if(asAudio)headers['accept-ranges']='bytes';
 let start=0,end=info.size-1;
 if(range) {
   const match=range.match(/^bytes=(\d+)-(\d*)$/);
   if(match){start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]));}
   if(!match || start>end){
     res.writeHead(416,{'content-range':'bytes */'+info.size}).end();return;
   }
   headers['content-range']='bytes '+start+'-'+end+'/'+info.size;
 }
 headers['content-length']=end-start+1;
 res.writeHead(range?206:200,headers);
 if(req.method==='HEAD'||info.size===0){res.end();return;}
 const stream=createReadStream(file,{start,end});
 stream.on('error',()=>res.destroy());
 res.on('close',()=>stream.destroy());
 stream.pipe(res);
}
const server=createServer(async (req,res)=>{
 try{
  if(req.headers.host!=='127.0.0.1:'+port || !['GET','HEAD'].includes(req.method)) {
   res.writeHead(403).end();return;
  }
  const target=new URL(req.url,'http://127.0.0.1:'+port).pathname;
  if(target==='/' || target===prefix || target===prefix+'/'){
   res.writeHead(302,{location:prefix+'/site/'}).end();return;
  }
  if(target.startsWith('/__desk_music/')){
   const file=urls.get(target);
   if(!file){res.writeHead(404).end();return;}
   await serve(req,res,file,true);return;
  }
  if(!target.startsWith(prefix+'/')){res.writeHead(404).end();return;}
  const raw=decodeURIComponent(target.slice(prefix.length+1));
  const file=await realpath(resolve(root,raw,target.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  await serve(req,res,file);
 }catch(e){if(!res.headersSent)res.writeHead(e.code==='ENOENT'?404:500);res.end();}
});
server.listen(port,'127.0.0.1',()=>console.log('Private desk preview http://127.0.0.1:'+port+prefix+'/site/; 音辞 '+pools.letters.length+' / Elma '+pools.elma.length));

