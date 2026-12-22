'use strict';

const modes = globalThis.HSR_MODES;
const catalog = globalThis.HSR_CATALOG.characters;
const outfitsByCharacter = globalThis.HSR_OUTFITS ?? {};
const byId = new Map(catalog.map(character => [character.id, character]));
const copy = {
  ru:{
    subtitle:'Собери подборку любимых персонажей.', modeLabel:'Раздел коллажа', categoryLabel:'Категории',
    download:'Скачать PNG', picker:'Выбери персонажа', search:'Поиск по имени',
    filter:'Стихии', empty:'Никого не найдено.', upload:'Загрузить свой арт', clear:'Очистить панель',
    legal:'Неофициальный фан-проект. Персонажи и арты © HoYoverse.',
    loading:'Загружаем арты…', failed:'Не загрузился арт', error:'Ошибка создания PNG.',
    readError:'Не удалось открыть изображение. Выбери PNG или WebP.', uploaded:'Свой арт действует до перезагрузки.',
    selected:(n,total)=>'Выбрано ' + n + ' из ' + total, detail:(name,n)=>name + ' · ' + n + ' в каталоге',
    showNames:'Показывать имена персонажей',
    outfit:'Костюм', original:'Оригинал', customArt:'Загруженное изображение',
    crop:'Настроить кадр', cropX:'Влево / вправо', cropY:'Вверх / вниз', cropZoom:'Масштаб', cropReset:'Вернуть автокадр',
    preview:'Предпросмотр коллажа', regionGuide:'Группировка по сюжетной связи', blank:'СВОБОДНО'
  },
  en:{
    subtitle:'Build a collage of your favorite characters.', modeLabel:'Collage mode', categoryLabel:'Categories',
    download:'Download PNG', picker:'Choose a character', search:'Search by name',
    filter:'Elements', empty:'No characters found.', upload:'Upload your own art', clear:'Clear panel',
    legal:'Unofficial fan project. Characters and artwork © HoYoverse.',
    loading:'Loading artwork…', failed:'Artwork unavailable', error:'Could not create the PNG.',
    readError:'Could not open the image. Choose a PNG or WebP.', uploaded:'Custom art lasts until you reload.',
    selected:(n,total)=>n + ' of ' + total + ' selected', detail:(name,n)=>name + ' · ' + n + ' in the catalog',
    showNames:'Show character names',
    outfit:'Outfit', original:'Original', customArt:'Uploaded image',
    crop:'Adjust framing', cropX:'Left / right', cropY:'Up / down', cropZoom:'Zoom', cropReset:'Reset to auto',
    preview:'Collage preview', regionGuide:'Grouped by story affiliation', blank:'EMPTY'
  }
};
const $ = id => document.getElementById(id);
const canvas = $('poster');
const ctx = canvas.getContext('2d');
const cardFont = new FontFace('Jost', 'url(assets/fonts/Jost.ttf)', {weight:'100 900'});
const cardFontReady = cardFont.load().then(font=>document.fonts.add(font)).catch(()=>null);
const artLayer = document.createElement('canvas');
artLayer.width = canvas.width;
artLayer.height = canvas.height;
const artContext = artLayer.getContext('2d',{willReadFrequently:true});
const luminance = new Float32Array(canvas.width*canvas.height);
const layout = {margin:21,gap:12,top:21,height:1010,radius:31};
const key = 'hsr-favorites-v1';
let saved;
try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
const preferredLanguage = navigator.language?.split('-')[0].toLowerCase();
let lang = saved?.lang === 'ru' || saved?.lang === 'en'
  ? saved.lang
  : preferredLanguage === 'ru' ? 'ru' : 'en';
let showNames = saved?.showNames === true;
let mode = Object.hasOwn(modes,saved?.mode) ? saved.mode : 'elements';
const savedActive = saved?.activeByMode ?? {elements:saved?.active};
const activeByMode = Object.fromEntries(Object.entries(modes).map(([id,{panels}])=>[
  id, panels.some(([panel])=>panel===savedActive[id]) ? savedActive[id] : panels[0][0]
]));
let active = activeByMode[mode];
const selection = Object.fromEntries(Object.entries(modes).flatMap(([type,{panels}])=>panels.map(([id,,,,starter])=>{
  const selected = Object.hasOwn(saved?.selection ?? {},id) ? saved.selection[id] : starter;
  const displayId = type === 'regions' && id === 'express' ? expressFormId(selected) : selected;
  return [id,belongs(byId.get(displayId),type,id) ? displayId : null];
}))); 
const adjustments = saved?.adjustments && typeof saved.adjustments === 'object' && !Array.isArray(saved.adjustments)
  ? saved.adjustments : {};
const outfitSelections = saved?.outfitSelections && typeof saved.outfitSelections === 'object' && !Array.isArray(saved.outfitSelections)
  ? saved.outfitSelections : {};
const cropInputs = ['crop-x','crop-y','crop-zoom'].map($);
const autoFrame = [0,0,100];
const custom = new Map();
const cropCache = new WeakMap();
// Hand-checked face anchors for original artwork, as fractions of the source image.
const originalFrames = {
  1001:[.54,.28], 1002:[.51,.29], 1003:[.55,.32], 1004:[.49,.28,.76],
  1005:[.62,.33], 1008:[.49,.28,.78], 1009:[.49,.25,.74], 1013:[.44,.32,.76],
  1101:[.49,.33], 1102:[.45,.34], 1104:[.50,.33], 1105:[.50,.29],
  1106:[.49,.35,.82], 1107:[.53,.26], 1110:[.48,.27,.76], 1112:[.52,.25,.78],
  1201:[.48,.27,.78], 1202:[.52,.28,.76], 1203:[.43,.30,.71], 1204:[.53,.33],
  1205:[.48,.29,.80], 1207:[.45,.30,.74], 1210:[.51,.30,.77], 1212:[.47,.31,.78],
  1213:[.50,.32], 1217:[.46,.29,.72], 1222:[.49,.32,.79], 1224:[.44,.28,.74],
  1303:[.49,.32,.81], 1309:[.50,.34], 1310:[.54,.32,.79], 1313:[.55,.32,.79], 1315:[.43,.31,.76],
  1317:[.60,.35,.74], 1321:[.53,.33,.79], 1401:[.56,.34], 1403:[.47,.30,.87],
  1405:[.44,.32,.79], 1406:[.46,.34,.75], 1407:[.56,.34], 1408:[.49,.30,.78], 1409:[.50,.28,.76], 1410:[.50,.33,.75],
  1413:[.52,.31,.77], 1414:[.51,.34,.76], 1415:[.49,.30,.76], 1501:[.53,.36,.78],
  1502:[.45,.33,.78], 1503:[.50,.34,.78], 1507:[.49,.34,.81], 1508:[.50,.33,.83],
  1509:[.55,.32,.81], 1510:[.50,.30,.78], 1511:[.47,.34], 1512:[.56,.34,.75],
  1513:[.48,.31,.78], 1514:[.455,.414,1.66], 1515:[.586,.185,1.52], 8003:[.49,.29,.78], 8004:[.49,.32,.79],
  8009:[.50,.28,.78], 8010:[.48,.31,.77]
};
const imageCache = new Map();
let paintVersion = 0;
let ready = false;
let exporting = false;
let actionMessage = '';
let missing = [];

const t = () => copy[lang];
const panels = () => modes[mode].panels;
const panelName = id => panels().find(panel=>panel[0]===id)[lang==='ru'?1:2];
function expressFormId(id) {
  if (!/^80(?:0[1-9]|10)$/.test(id)) return id;
  return Number(id)%2 ? '8001' : '8002';
}
function belongs(character,type,id) {
  if (type==='elements') return character?.element === id;
  if (type==='regions') {
    const inRegion = character?.region === id || character?.extraRegions?.includes(id);
    return inRegion && (id !== 'express' || character.id === expressFormId(character.id));
  }
  return character?.path === id;
}
function characterName(character,language = lang) {
  const name = character?.[language] ?? '';
  return mode === 'regions' && (character?.id === '8001' || character?.id === '8002')
    ? name.split(' · ',1)[0] : name;
}
const matchName = value => value.toLocaleLowerCase().normalize('NFKC').replaceAll('ё','е');

function persist() {
  try { localStorage.setItem(key,JSON.stringify({lang,mode,active,activeByMode,selection,adjustments,outfitSelections,showNames})); } catch {}
}
function characterKey(panel) {
  return panel + ':' + selection[panel];
}
function selectedOutfit(panel) {
  return outfitsByCharacter[selection[panel]]?.find(outfit=>outfit.id===outfitSelections[characterKey(panel)]);
}
function cropKey(panel) {
  const variant = custom.has(panel) ? 'custom' : selectedOutfit(panel)?.id;
  return characterKey(panel) + (variant ? ':' + variant : '');
}
function renderOutfitControl() {
  const outfits = outfitsByCharacter[selection[active]] ?? [];
  const uploaded = custom.has(active);
  $('outfit-control').hidden = !outfits.length && !uploaded;
  $('outfit').replaceChildren(new Option(t().original,''),
    ...outfits.map(outfit=>new Option(outfit[lang],outfit.id)),
    ...(uploaded ? [new Option(t().customArt,'custom')] : []));
  $('outfit').value = uploaded ? 'custom' : selectedOutfit(active)?.id ?? '';
}
function adjustment(element) {
  const values = adjustments[cropKey(element)];
  if (!Array.isArray(values) || values.length !== cropInputs.length) return autoFrame;
  return values.map((value,index) => {
    const {min,max} = cropInputs[index];
    return Number.isFinite(value) ? Math.min(Number(max),Math.max(Number(min),value)) : autoFrame[index];
  });
}
function renderCropControls() {
  renderOutfitControl();
  const character = byId.get(selection[active]);
  $('crop-title').textContent = t().crop + ' · ' + (character ? characterName(character) : panelName(active));
  $('crop-fields').disabled = !character && !custom.has(active);
  const values = adjustment(active);
  cropInputs.forEach((input,index)=>{input.value=values[index]});
  $('crop-reset').disabled = values.every((value,index)=>value===autoFrame[index]);
}
function imageFrom(src) {
  if (!imageCache.has(src)) {
    const promise = new Promise((resolve,reject) => {
      const img = new Image();
      const timer = setTimeout(()=>finish(new Error('Timeout')),8000);
      function finish(error) {
        clearTimeout(timer);
        img.onload = img.onerror = null;
        if (error) reject(error); else resolve(img);
      }
      img.onload = ()=>finish();
      img.onerror = ()=>finish(new Error('Image unavailable'));
      if (src.startsWith('https:')) img.crossOrigin = 'anonymous';
      img.src = src;
    });
    imageCache.set(src,promise);
    promise.catch(()=>imageCache.delete(src));
  }
  return imageCache.get(src);
}
async function resolveArt(character,outfit) {
  for (const src of outfit ? [outfit.art] : character.art) {
    try {
      const image = await imageFrom(src);
      return {image, anchor:outfit ? outfit.frame : originalFrames[character.id]};
    } catch {}
  }
  return null;
}
// Locate compact, warm-colored regions within the opaque part of the artwork.
function faceCandidate(data,w,h,top,bottom,bodyX) {
  const size = bottom-top;
  const first = Math.max(0,Math.floor(top-size*.08));
  const last = Math.min(h-1,Math.ceil(top+size*.66));
  const mask = new Uint8Array(w*h);
  const stack = [];
  for (let y=first;y<=last;y++) for (let x=1;x<w-1;x++) {
    const i = y*w+x;
    const [r,g,b,a] = data.subarray(i*4,i*4+4);
    if (a>220 && r>132 && g>80 && r-g>=9 && r-g<95 && g-b>=2 && g-b<80 &&
        r-b>21 && r-b<125 && g/r>.61) mask[i]=1;
  }
  let best, score=0, runnerUp=0;
  for (let y=first;y<=last;y++) for (let x=1;x<w-1;x++) {
    const start = y*w+x;
    if (!mask[start]) continue;
    mask[start]=0;
    stack.push(start);
    let count=0,minX=x,maxX=x,minY=y,maxY=y;
    while (stack.length) {
      const current = stack.pop();
      const px = current%w, py = Math.floor(current/w);
      count++;
      minX=Math.min(minX,px); maxX=Math.max(maxX,px);
      minY=Math.min(minY,py); maxY=Math.max(maxY,py);
      for (const neighbor of [current-1,current+1,current-w,current+w]) {
        if (!mask[neighbor]) continue;
        mask[neighbor]=0;
        stack.push(neighbor);
      }
    }
    const width=maxX-minX+1, height=maxY-minY+1;
    const centerX=(minX+maxX+1)/2, centerY=(minY+maxY+1)/2;
    const coverage=count/(width*height);
    if (width<size*.042 || width>size*.35 || height<size*.045 || height>size*.30 ||
        width/height<.57 || width/height>2.05 || coverage<.32 || centerY>top+size*.59) continue;
    const rank = Math.exp(-(((centerY-top-size*.26)/(size*.27))**2)) *
      Math.exp(-(((centerX-bodyX)/(size*.43))**2)) *
      Math.exp(-(Math.log(height/(size*.12))**2)) * coverage;
    if (rank>score) {
      runnerUp=score;
      score=rank;
      best=[centerX/w, (centerY-height*.16)/h, width];
    } else runnerUp=Math.max(runnerUp,rank);
  }
  return score>.22 && score>runnerUp*1.12 ? best : null;
}
function inferCrop(img) {
  if (cropCache.has(img)) return cropCache.get(img);
  const input = document.createElement('canvas');
  const scale = 256 / Math.max(img.naturalWidth,img.naturalHeight);
  input.width = Math.max(1,Math.round(img.naturalWidth * scale));
  input.height = Math.max(1,Math.round(img.naturalHeight * scale));
  const mask = input.getContext('2d',{willReadFrequently:true});
  mask.drawImage(img,0,0,input.width,input.height);
  const {width:w,height:h} = input;
  const {data} = mask.getImageData(0,0,w,h);
  const rows = new Array(h).fill(0);
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    if (data[(y*w+x)*4+3]>185) rows[y]++;
  }
  const peak = Math.max(1,...rows);
  const top = Math.max(0,rows.findIndex(count=>count>peak*.21));
  const bottom = Math.max(top+1,rows.findLastIndex(count=>count>peak*.12));
  const band = Math.max(3,Math.floor((bottom-top)*.09));
  const focusY = Math.min(h-1,Math.round(top+(bottom-top)*.27));
  let total=0, weighted=0;
  for (let y=Math.max(top,focusY-band);y<=Math.min(h-1,focusY+band);y++) {
    for (let x=0;x<w;x++) {
      const alpha = data[(y*w+x)*4+3]/255;
      const weight = alpha**2 * Math.exp(-((x/w-.5)**2)/.045);
      total += weight;
      weighted += (x+.5) * weight;
    }
  }
  const bodyX = total ? weighted/total : w*.5;
  const face = faceCandidate(data,w,h,top,bottom,bodyX);
  const baseZoom = .72*h/(bottom-top);
  const crop = face
    ? [face[0],face[1],Math.min(1.05,baseZoom,130*h/(1080*1.07*face[2]))]
    : [bodyX/w,(focusY+.5)/h,Math.min(.9,baseZoom)];
  cropCache.set(img,crop);
  return crop;
}
function panelBounds(index,count) {
  const size=(canvas.width-2*layout.margin+layout.gap)/count;
  const x=Math.round(layout.margin+index*size);
  const end=Math.round(layout.margin+(index+1)*size)-layout.gap;
  return {x,width:end-x};
}

function drawCharacter(image,x,y,scale,width) {
  const height=layout.height;
  artContext.clearRect(0,0,width,height);
  artContext.imageSmoothingQuality='high';
  artContext.drawImage(image,x,y,image.naturalWidth*scale,image.naturalHeight*scale);
  const frame=artContext.getImageData(0,0,width,height);
  const pixels=frame.data;
  const count=width*height;
  for(let i=0,p=0;i<count;i++,p+=4) {
    luminance[i]=.2126*pixels[p]+.7152*pixels[p+1]+.0722*pixels[p+2];
  }
  for(let i=0,p=0;i<count;i++,p+=4) {
    if(!pixels[p+3]) continue;
    const light=luminance[i];
    let detail=0;
    if(i>=width && i<count-width && i%width!==0 && i%width!==width-1) {
      // Ignore transparent neighbors so the PNG silhouette does not pick up a halo.
      detail=((light-luminance[i-1])*pixels[p-1]+(light-luminance[i+1])*pixels[p+7]+
        (light-luminance[i-width])*pixels[p-width*4+3]+(light-luminance[i+width])*pixels[p+width*4+3]) / 1020;
      detail=Math.max(-9,Math.min(9,detail*.21));
    }
    for(let c=0;c<3;c++) pixels[p+c]=light+(pixels[p+c]-light)*1.08+detail;
  }
  artContext.putImageData(frame,0,0);
}

function drawPanelStars(index, x, width, color) {
  let seed = index + 47;
  const next = () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.save();
  ctx.fillStyle = color;
  for (let i=0;i<28;i++) {
    const starX = x + 12 + next() * (width-24);
    const depth = next() ** 1.65;
    const starY = layout.top + 13 + depth * (layout.height-26);
    const radius = 1 + next() * 1.5;
    ctx.globalAlpha = (.38 + next() * .34) * (1-depth*.52);
    ctx.beginPath();
    if (i%8===0) {
      const arm = radius*2.35;
      ctx.moveTo(starX,starY-arm);
      ctx.quadraticCurveTo(starX,starY,starX+arm,starY);
      ctx.quadraticCurveTo(starX,starY,starX,starY+arm);
      ctx.quadraticCurveTo(starX,starY,starX-arm,starY);
      ctx.quadraticCurveTo(starX,starY,starX,starY-arm);
    } else {
      ctx.arc(starX,starY,radius,0,Math.PI*2);
    }
    ctx.fill();
  }
  ctx.restore();
}
function drawCharacterName(character,x,width) {
  const name = characterName(character);
  if (!name) return;
  const bottom = layout.top + layout.height;
  ctx.save();
  const shade = ctx.createLinearGradient(0,bottom-125,0,bottom);
  shade.addColorStop(0,'#08142600');
  shade.addColorStop(1,'#081426cc');
  ctx.fillStyle=shade;
  ctx.fillRect(x,bottom-125,width,125);
  ctx.font='750 28px Jost, system-ui';
  ctx.textAlign='center';
  ctx.fillStyle='#edf6ff';
  ctx.shadowColor='#080f22';
  ctx.shadowBlur=5;
  const maxWidth=width-22;
  let lines=[name];
  if (ctx.measureText(name).width>maxWidth && name.includes(' ')) {
    const words=name.split(' ');
    let split=1,best=Infinity;
    for(let i=1;i<words.length;i++) {
      const size=Math.max(ctx.measureText(words.slice(0,i).join(' ')).width,ctx.measureText(words.slice(i).join(' ')).width);
      if(size<best){best=size;split=i;}
    }
    lines=[words.slice(0,split).join(' '),words.slice(split).join(' ')];
  }
  lines.forEach((line,i)=>ctx.fillText(line,x+width/2,bottom-27-(lines.length-1-i)*31,maxWidth));
  ctx.restore();
}

function drawPanel(index, art, icon) {
  const [id,,, color] = panels()[index];
  const count = panels().length;
  const {x:start,width} = panelBounds(index,count);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(start,layout.top,width,layout.height,layout.radius);
  ctx.clip();
  ctx.fillStyle = '#132136';
  ctx.fillRect(start,layout.top,width,layout.height);
  const background = ctx.createLinearGradient(0,layout.top,0,layout.top+layout.height);
  background.addColorStop(0,'#182b4475');
  background.addColorStop(.20,color+'c4');
  background.addColorStop(.39,color+'75');
  background.addColorStop(1,'#10203475');
  ctx.fillStyle = background;
  ctx.fillRect(start,layout.top,width,layout.height);
  ctx.globalAlpha = 1;
  drawPanelStars(index,start,width,color);

  const character = byId.get(selection[id]);
  if (art) {
    const {image,anchor} = art;
    const [x,y,zoom] = anchor ? [anchor[0],anchor[1],anchor[2] ?? .81] : inferCrop(image);
    const [panX,panY,zoomPercent] = adjustment(id);
    const scale = 1080*zoom*1.07*zoomPercent/100/image.naturalHeight;
    ctx.shadowColor = '#080f2266';
    ctx.shadowBlur = 20;
    drawCharacter(image,width*.5+panX-image.naturalWidth*scale*x,
      485+panY-image.naturalHeight*scale*y-layout.top,scale,width);
    ctx.drawImage(artLayer,0,0,width,layout.height,start,layout.top,width,layout.height);
    ctx.shadowBlur = 0;
  } else {
    ctx.fillStyle = '#09162b80';
    ctx.fillRect(start,835,width,245);
    ctx.fillStyle = '#edf6ff';
    ctx.textAlign = 'center';
    ctx.font = '600 26px system-ui';
    ctx.fillText(characterName(character) || panelName(id),start+width/2,946,width-25);
    ctx.font = '17px system-ui';
    ctx.fillText(character ? t().failed : t().blank,start+width/2,983,width-30);
  }
  const center = start + width/2;
  const world = mode === 'regions';
  const badgeY = 201;
  if (icon) {
    const radius = world ? 28 : Math.min(60,width*.28);
    ctx.beginPath();
    ctx.arc(center,badgeY,radius+8,0,Math.PI*2);
    ctx.fillStyle = '#09162bdf';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    const scale = 2*radius/Math.max(icon.naturalWidth,icon.naturalHeight);
    const w=icon.naturalWidth*scale, h=icon.naturalHeight*scale;
    ctx.drawImage(icon,center-w/2,badgeY-h/2,w,h);
  }
  if (mode !== 'elements' || !icon) {
    ctx.font = '650 22px Jost, system-ui';
    ctx.textAlign = 'center';
    const label = panelName(id);
    const labelWidth = Math.min(width-20,ctx.measureText(label).width+24);
    const labelY = icon ? badgeY+(world ? 66 : 96) : badgeY;
    ctx.beginPath();
    ctx.roundRect(center-labelWidth/2,labelY-23,labelWidth,34,11);
    ctx.fillStyle = '#09162be8';
    ctx.fill();
    ctx.fillStyle = '#edf6ff';
    ctx.fillText(label,center,labelY,labelWidth-14);
  }
  if (showNames && art && character) drawCharacterName(character,start,width);
  ctx.restore();
}
function updateStatus() {
  $('download').disabled = !ready || exporting;
  $('status').textContent = actionMessage ? t()[actionMessage] : !ready ? t().loading :
    missing.length ? t().failed + ' · ' + missing.map(character=>characterName(character)).join(', ') : '';
  $('progress').textContent = t().selected(panels().filter(([id])=>selection[id]).length,panels().length);
}
async function paint() {
  const epoch = ++paintVersion;
  ready = false;
  updateStatus();
  await cardFontReady;
  if (epoch !== paintVersion) return;
  await Promise.all(panels().map(async panel => {
    const [id] = panel;
    const character = byId.get(selection[id]);
    const [art,icon] = await Promise.all([
      custom.get(id) ?? (character ? resolveArt(character,selectedOutfit(id)) : null), loadBadge(panel)
    ]);
    return {art,icon,character};
  })).then(results => {
    if (epoch !== paintVersion) return;
    ctx.fillStyle = '#0b1524';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    results.forEach(({art,icon},index)=>drawPanel(index,art,icon));
    ctx.save();
    const site = 'https://myakku.github.io/hsr-favorites/';
    ctx.font = '600 23px system-ui';
    ctx.fillStyle = '#d4eaff';
    ctx.textAlign = 'right';
    ctx.fillText(site,canvas.width-layout.margin,1064);
    ctx.restore();
    missing = results.flatMap(({character,art})=>character && !art ? [character] : []);
    ready = true;
    updateStatus();
  });
}

function setActive(id, focus) {
  active = id;
  activeByMode[mode] = id;
  $('search').value = '';
  persist();
  renderPicker();
  if (focus) $('elements').querySelector('[aria-pressed=true]').focus({preventScroll:true});
}
function panelButton([id,,,color],preview) {
  const button = document.createElement('button');
  button.type = 'button';
  button.style.setProperty('--accent',color);
  button.setAttribute('aria-pressed',String(id===active));
  if (preview) {
    button.setAttribute('aria-label',panelName(id));
    button.onclick = ()=>{
      setActive(id,true);
      $('picker').scrollIntoView({block:'nearest'});
    };
  } else {
    const dot = document.createElement('span');
    dot.className = 'dot';
    button.append(dot,panelName(id));
    button.onclick = ()=>setActive(id,true);
  }
  return button;
}
function renderPicker() {
  renderCropControls();
  $('elements').replaceChildren(...panels().map(panel=>panelButton(panel,false)));
  $('preview-controls').replaceChildren(...panels().map((panel,index,all)=>{
    const button=panelButton(panel,true);
    const {x,width}=panelBounds(index,all.length);
    button.style.left=100*x/canvas.width+'%';
    button.style.width=100*width/canvas.width+'%';
    button.style.top=100*layout.top/canvas.height+'%';
    button.style.height=100*layout.height/canvas.height+'%';
    return button;
  }));
  const available = catalog.filter(character=>belongs(character,mode,active));
  $('picker-detail').textContent = t().detail(panelName(active),available.length) + (mode==='regions' ? ' · ' + t().regionGuide : '');
  $('clear').disabled = !selection[active];
  $('upload').disabled = !selection[active];
  const query = matchName($('search').value.trim());
  const filtered = available.filter(character=>[characterName(character,'ru'),characterName(character,'en'),...character.aliases].some(name=>matchName(name).includes(query)));
  filtered.sort((a,b)=>characterName(a).localeCompare(characterName(b),lang));
  const color = panels().find(([id])=>id===active)[3];
  $('choices').replaceChildren(...filtered.map(character=>{
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.dataset.id = character.id;
    button.setAttribute('aria-pressed',String(selection[active]===character.id));
    const portrait = document.createElement('span');
    portrait.className = 'portrait';
    portrait.style.setProperty('--accent',color+'55');
    portrait.setAttribute('aria-hidden','true');
    const initial = document.createElement('span');
    initial.textContent = characterName(character).charAt(0);
    const img = new Image();
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    let index = 0;
    img.onload = ()=>{initial.hidden=true;img.hidden=false};
    img.onerror = ()=>{if (index<character.icons.length) img.src=character.icons[index++];else img.hidden=true};
    portrait.append(initial,img);
    img.hidden = false;
    if (character.icons.length) img.src=character.icons[index++];
    else img.hidden=true;
    button.append(portrait,characterName(character));
    button.onclick = ()=>{
      if (selection[active] !== character.id) custom.delete(active);
      selection[active]=character.id;
      actionMessage='';
      persist();
      renderPicker();
      $('choices').querySelector('[data-id="'+character.id+'"]')?.focus({preventScroll:true});
      paint();
    };
    return button;
  }));
  if (!filtered.length) $('choices').textContent = t().empty;
}
function localize() {
  document.documentElement.lang = lang;
  for (const [id,label] of Object.entries({
    subtitle:'subtitle','download-label':'download','picker-title':'picker','search-label':'search',
    upload:'upload',clear:'clear',legal:'legal','outfit-label':'outfit','show-names-label':'showNames',
    'crop-x-label':'cropX','crop-y-label':'cropY','crop-zoom-label':'cropZoom','crop-reset':'cropReset'
  })) $(id).textContent=t()[label];
  $('show-names').checked = showNames;
  $('search').placeholder=t().search;
  $('elements').setAttribute('aria-label',t().categoryLabel);
  renderModes();
  canvas.setAttribute('aria-label',t().preview);
  document.querySelectorAll('[data-lang]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.lang===lang)));
  renderPicker();
  paint();
}

function renderModes() {
  $('modes').setAttribute('aria-label',t().modeLabel);
  $('modes').replaceChildren(...Object.entries(modes).map(([id,{labels}])=>{
    const button=document.createElement('button');
    button.type='button';
    button.dataset.mode=id;
    button.textContent=labels[lang==='ru'?0:1];
    button.setAttribute('aria-pressed',String(id===mode));
    button.onclick=()=>{
      if (mode===id) return;
      mode=id;
      active=activeByMode[mode];
      $('search').value='';
      actionMessage='';
      persist();
      localize();
      $('modes').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    };
    return button;
  }));
}

function loadBadge([id,,,,,src]) {
  if (mode === 'regions') src = 'assets/worlds/' + id + '.webp';
  return src ? imageFrom(src).catch(()=>null) : null;
}
$('show-names').onchange=()=>{
  showNames = $('show-names').checked;
  persist();
  paint();
};
$('search').addEventListener('input',renderPicker);
for (const input of cropInputs) {
  input.addEventListener('input',()=>{
    if (!selection[active] && !custom.has(active)) return;
    adjustments[cropKey(active)] = cropInputs.map(control=>control.valueAsNumber);
    $('crop-reset').disabled = false;
    persist();
    paint();
  });
}
$('outfit').onchange=()=>{
  const value = $('outfit').value;
  if (value === 'custom') return;
  custom.delete(active);
  if (value) outfitSelections[characterKey(active)] = value;
  else delete outfitSelections[characterKey(active)];
  actionMessage = '';
  persist();
  renderCropControls();
  paint();
};
$('crop-reset').onclick=()=>{
  delete adjustments[cropKey(active)];
  persist();
  renderCropControls();
  paint();
};
$('clear').onclick=()=>{
  selection[active]=null;
  custom.delete(active);
  actionMessage='';
  persist();
  renderPicker();
  paint();
};
$('upload').onclick=()=>$('file').click();
$('file').accept = 'image/png,image/webp';
$('file').onchange=async ()=>{
  const [file] = $('file').files;
  $('file').value='';
  if (!file) return;
  const id = active;
  const selected = selection[id];
  const uploadMode = mode;
  const outfit = selectedOutfit(id);
  const url = URL.createObjectURL(file);
  try {
    if (!['image/png','image/webp'].includes(file.type)) throw new Error('Unsupported art');
    const image = await imageFrom(url);
    if (selection[id]!==selected || selectedOutfit(id)!==outfit) return;
    custom.set(id,{image});
    if (uploadMode===mode) {
      actionMessage='uploaded';
      renderCropControls();
      paint();
    }
  } catch {
    actionMessage='readError';
    updateStatus();
  } finally { URL.revokeObjectURL(url);imageCache.delete(url); }
};
document.querySelectorAll('[data-lang]').forEach(button=>{
  button.onclick=()=>{
    lang=button.dataset.lang;
    persist();
    localize();
  };
});
$('download').onclick=()=>{
  if (!ready || exporting) return;
  exporting=true;
  const fileMode=mode;
  updateStatus();
  try {
    canvas.toBlob(blob=>{
      if (blob) {
        const url=URL.createObjectURL(blob);
        const link=document.createElement('a');
        link.href=url;
        link.download='hsr-favorites-'+fileMode+'-1920x1080.png';
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      } else actionMessage='error';
      exporting=false;
      updateStatus();
    },'image/png');
  } catch {
    actionMessage='error';
    exporting=false;
    updateStatus();
  }
};
localize();
