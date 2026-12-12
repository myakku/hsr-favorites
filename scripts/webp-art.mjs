import {readFileSync,writeFileSync,existsSync,mkdtempSync,rmSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const browser=process.env.WEBP_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const quality=0.95;
const batchSize=24;

export function activeArtPath(path) {
  return path.replace(/^(assets\/(?:art|portraits|outfits)\/[^/]+)\.png$/,'$1.webp');
}

export function convertPngs(paths) {
  // Existing WebP files are intentionally never recompressed.
  const originals=[...new Set(paths)].filter(path=>activeArtPath(path)!==path && !existsSync(resolve(root,activeArtPath(path))));
  if (!originals.length) return 0;
  const temporary=mkdtempSync(join(tmpdir(),'hsr-webp-'));
  try {
    for(let offset=0;offset<originals.length;offset+=batchSize) {
      const batch=originals.slice(offset,offset+batchSize);
      const images=batch.map(path=>'<img hidden src="'+pathToFileURL(resolve(root,path)).href+'">').join('');
      const html='<!doctype html><meta charset="utf-8"><body>'+images+`<script>
window.addEventListener('load', () => {
  try {
    for (const [index,image] of [...document.images].entries()) {
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Image failed: '+index);
      const canvas=document.createElement('canvas');
      canvas.width=image.naturalWidth;
      canvas.height=image.naturalHeight;
      canvas.getContext('2d').drawImage(image,0,0);
      const encoded=canvas.toDataURL('image/webp',${quality});
      if (!encoded.startsWith('data:image/webp;base64,')) throw new Error('WebP encoder unavailable');
      const out=document.createElement('output');
      out.id='image-'+index;
      out.textContent=encoded.split(',')[1];
      document.body.append(out);
    }
    document.body.dataset.ready='yes';
  } catch (error) {document.body.dataset.error=error.message;}
});</script></body>`;
      const page=join(temporary,'encode-'+offset+'.html');
      writeFileSync(page,html);
      const result=spawnSync(browser,[
        '--headless=new','--disable-gpu','--allow-file-access-from-files','--disable-background-networking',
        '--user-data-dir='+join(temporary,'profile-'+offset),'--virtual-time-budget=15000',
        '--dump-dom',pathToFileURL(page).href
      ],{windowsHide:true,encoding:'utf8',maxBuffer:45_000_000,timeout:120000});
      if(!result.stdout?.includes('data-ready="yes"'))throw Error('Conversion failed: '+result.stdout?.match(/<body[^>]*>/)?.[0]+' '+(result.error??''));
      for(const [index,path] of batch.entries()) {
        const match=result.stdout.match(new RegExp('<output id="image-'+index+'">([A-Za-z0-9+/=]+)</output>'));
        if(!match)throw Error('Missing conversion: '+path);
        const bytes=Buffer.from(match[1],'base64');
        if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('Invalid WebP: '+path);
        const target=resolve(root,activeArtPath(path));
        writeFileSync(target,bytes,{flag:'wx'});
        console.log(path,statSync(resolve(root,path)).size,bytes.length);
      }
    }
  } finally {
    const parent=resolve(tmpdir());
    const child=relative(parent,temporary);
    if(child.startsWith('..')||isAbsolute(child)||!child.startsWith('hsr-webp-')) throw Error('Unexpected temporary directory: '+temporary);
    rmSync(temporary,{recursive:true,force:true});
  }
  return originals.length;
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  await import('../assets/catalog.js');
  await import('../assets/outfits.js');
  const files=[
    ...HSR_CATALOG.characters.flatMap(c=>[...c.art,...c.icons]),
    ...Object.values(HSR_OUTFITS).flat().map(outfit=>outfit.art)
  ];
  // A previously migrated catalog contains WebP references; their original PNGs
  // can still be used to recover a missing WebP without re-encoding existing files.
  const inputs=files.map(path=>path.endsWith('.webp')&&existsSync(resolve(root,path.replace(/\.webp$/,'.png')))
    ? path.replace(/\.webp$/,'.png') : path);
  console.log('Converted '+convertPngs(inputs)+' PNGs at WebP quality 95. Originals retained.');
}
