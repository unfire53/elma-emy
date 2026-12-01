import sharp from 'sharp';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const source=resolve(process.argv[2]||'D:/CODEX_file/yorushika_3d_web');
const output=resolve('public/assets/photos-hires');await mkdir(output,{recursive:true});
const selections=[
 ['stockholm-main','public/assets/stockholm.jpg','斯德哥尔摩老城街道'],
 ['stockholm-spire','blender/textures/stockholm-collage/spire.jpg','窄巷尽头的钟楼'],
 ['gotland-wall','public/assets/archive/home/gotland-wall.webp','夕阳下的维斯比城墙'],
 ['stockholm-moonboy','blender/textures/stockholm-collage/moonboy.webp','月亮男孩雕像'],
 ['gotland-rauk','public/assets/archive/home/gotland-rauk.webp','法罗岛海蚀柱'],
 ['stockholm-alley','blender/textures/stockholm-collage/alley.jpg','斯德哥尔摩窄巷'],
 ['gotland-church','public/assets/archive/home/gotland-church.webp','哥特兰白色教堂'],
 ['gotland-main','public/assets/archive/home/gotland-main.webp','维斯比城墙景色'],
];
const manifest=[];
for(const [order,[id,path,alt]] of selections.entries()){
 const input=resolve(source,path),bytes=await readFile(input),meta=await sharp(bytes).metadata();
 const width=Math.min(2560,meta.width,Math.floor(meta.height*2480/1750));const height=Math.round(width*1750/2480);
 await sharp(bytes).rotate().resize(width,height,{fit:'cover',position:'centre',withoutEnlargement:true}).webp({quality:94,effort:5}).toFile(resolve(output,id+'.webp'));
 manifest.push({id,src:'/assets/photos-hires/'+id+'.webp',width,height,order,alt,sourceProject:source,sourceFile:path,sourceWidth:meta.width,sourceHeight:meta.height,sourceSha256:createHash('sha256').update(bytes).digest('hex'),processing:'Center crop to existing 2480:1750 print ratio; max 2560px, no upscaling; WebP quality 94.'});
}
// Keep independently added photographs when regenerating the original selection.
const manifestPath='public/assets/photos-study/manifest.json';
let extra=[];
try {
 const previous=JSON.parse(await readFile(manifestPath,'utf8'));
 for(const photo of manifest) {
  const old=previous.find(item=>item.id===photo.id);
  if(old) for(const key of ['sourcePlatform','sourceAuthor','sourceUrl','attributionBasis']) if(old[key]) photo[key]=old[key];
 }
 extra=previous.filter(photo=>!manifest.some(item=>item.id===photo.id));
}
catch (error) { if(error.code!=='ENOENT') throw error; }
for(const photo of extra) manifest.push({...photo,order:manifest.length});
await writeFile(manifestPath,JSON.stringify(manifest,null,2)+'\n');await writeFile(resolve(output,'provenance.json'),JSON.stringify({selections:manifest},null,2));console.log(JSON.stringify(manifest.map(({id,width,height})=>({id,width,height}))));
