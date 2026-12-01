import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const sunlit = process.argv.includes('--sunlit');
const warmSun = sunlit || process.argv.includes('--warm-sun');
const variant = sunlit ? 'sunlit' : 'warm-sun';
const root = resolve('public/assets/site', warmSun ? variant : '.');
const intermediate = resolve('../renders/site-integration', warmSun ? variant : '.');
const deskOnly = warmSun || process.argv.includes('--desk-only');
const files = deskOnly ? ['desk'] : ['desk','props','washi-color','washi-normalgl','washi-roughness'];
for(const name of files){
  let pipeline=sharp(resolve(intermediate,name+'.png'));
  if(name==='props'){
    const foreground=await pipeline.ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const baseline=await sharp(resolve(intermediate,'props-room-shadow.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    if(foreground.info.width!==baseline.info.width||foreground.info.height!==baseline.info.height)throw Error('Props shadow baseline dimensions differ');
    // Restrict residual Monte Carlo noise to the props' immediate surroundings.
    // The widened opaque-object matte includes their soft contact shadows.
    const localMatte=await sharp(foreground.data,{raw:foreground.info}).extractChannel(3).threshold(250).blur(35).threshold(2).raw().toBuffer();
    for(let p=0;p<foreground.data.length;p+=4){
      const roomAlpha=baseline.data[p+3]/255,combinedAlpha=foreground.data[p+3]/255;
      // Tcombined = Troom * Tprops. Opaque objects retain their original color.
      foreground.data[p+3]=localMatte[p/4]?Math.round(255*Math.max(0,Math.min(1,(combinedAlpha-roomAlpha)/Math.max(1/255,1-roomAlpha)))):0;
    }
    pipeline=sharp(foreground.data,{raw:foreground.info});
  }
  await pipeline.webp(name==='desk'||name==='props'?{quality:94,alphaQuality:100}:{lossless:true}).toFile(resolve(root,name+'.webp'));
}
const report=JSON.parse(await readFile(resolve(root,'provenance.json'),'utf8'));
const packaged = await Promise.all(files.map(async name => {
  const file = name + '.webp';
  const data = await readFile(resolve(root, file));
  return {name:file, bytes:data.length};
}));
report.webFiles = deskOnly
  ? [...packaged, ...(report.webFiles ?? []).filter(file => file.name !== 'desk.webp')]
  : packaged;
await writeFile(resolve(root,'provenance.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report.webFiles));
