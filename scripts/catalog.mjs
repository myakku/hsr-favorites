import {execFile} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {promisify} from 'node:util';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {activeArtPath,convertPngs} from './webp-art.mjs';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const run = promisify(execFile);
const revision = '03907e798b46f9eb109a1f882055cdf49ce3d374';
const source = 'https://raw.githubusercontent.com/Mar-7th/StarRailRes/' + revision + '/';
async function download(remote, local) {
  await run('curl', ['--fail', '--location', '--silent', '--show-error', '--retry', '2',
    '--max-time', '20', '--output', local, source + remote]);
}
async function index(lang, name) {
  const {stdout} = await run('curl', ['-fLsS', '--retry', '2', '--max-time', '20', source + 'index_new/' + lang + '/' + name + '.json']);
  return JSON.parse(stdout);
}

const worlds = [
  ['express','Звёздный экспресс','Astral Express','#8B6B50','1001','1001 1002 1003 1004 1510 8001 8002 8003 8004 8005 8006 8007 8008 8009 8010'],
  ['station','Станция «Герта»','Herta Space Station','#5D719D','1401','1008 1009 1013 1303 1401'],
  ['jarilo','Ярило-VI','Jarilo-VI','#6D8DA1','1101','1101 1102 1103 1104 1105 1106 1107 1108 1109 1110 1111'],
  ['xianzhou','Альянс Сяньчжоу','Xianzhou Alliance','#468875','1204','1201 1202 1204 1205 1206 1207 1208 1209 1210 1211 1212 1213 1214 1215 1217 1218 1220 1221 1222 1223 1225 1502 1507'],
  ['penacony','Пенакония','Penacony','#94765C','1309','1301 1309 1312 1313 1512'],
  ['amphoreus','Амфореус','Amphoreus','#9A7259','1407','1402 1403 1404 1405 1406 1407 1408 1409 1410 1412 1413 1414 1415'],
  ['planarcadia','Двумерния','Planarcadia','#8C659D','1511','1501 1503 1504 1505 1511'],
  ['cosmos','Другие миры','Other Worlds','#736784','1005','1005 1006 1014 1015 1112 1203 1302 1304 1305 1306 1307 1308 1310 1314 1315 1317 1321 1506 1508 1509 1513']
];
const elements = [
  ['Physical','#848493','1107'], ['Fire','#AD5F55','1003'], ['Ice','#6597B8','1001'],
  ['Thunder','#8B74AC','1005'], ['Wind','#588E80','1002'], ['Quantum','#706FB6','1102'],
  ['Imaginary','#AA8E58','1213']
];
const paths = [
  ['Warrior','#9A6469','1107'], ['Rogue','#568986','1102'], ['Mage','#826EAA','1401'],
  ['Shaman','#A9845E','1101'], ['Warlock','#6C72A1','1005'], ['Knight','#9E8055','1104'],
  ['Priest','#628D72','1105'], ['Memory','#7893A8','1407'], ['Elation','#AC6D89','1511']
];
const [en,ru,elementEn,elementRu,pathEn,pathRu] = await Promise.all(
  ['en/characters','ru/characters','en/elements','ru/elements','en/paths','ru/paths']
    .map(entry => index(...entry.split('/')))
);
const regions = new Map();
for (const [region,,,,, ids] of worlds) {
  for (const id of ids.split(' ')) {
    if (!en[id] || regions.has(id)) throw new Error('Invalid region assignment: ' + id);
    regions.set(id, region);
  }
}
const extraRegions = {1313:['express']};
const combatOnly = new Set(['1224']);
const assets = new Map();
function asset(remote, local) {
  assets.set(local, remote);
  return activeArtPath(local);
}
function combatMode(categories, enLabels, ruLabels, prefix) {
  return categories.map(([id,color,starter]) => [
    id, ruLabels[id].name, enLabels[id].name, color, starter,
    asset(enLabels[id].icon_middle || enLabels[id].icon, 'assets/badges/' + prefix + '-' + id + '.png')
  ]);
}
const modes = {
  elements: {labels:['Тип урона','Combat Type'], panels:combatMode(elements,elementEn,elementRu,'element')},
  regions: {labels:['Мир / регион','World / Region'], panels:worlds.map(world => world.slice(0,5))},
  paths: {labels:['Путь','Path'], panels:combatMode(paths,pathEn,pathRu,'path')}
};
const characters = Object.values(en).map(raw => {
  const {id,element,path,preview,icon} = raw;
  const region = regions.get(id) ?? null;
  if ((!region && !combatOnly.has(id)) || !ru[id]?.name || !elementEn[element] || !pathEn[path]) throw new Error('Incomplete entry: ' + id);
  const trailblazer = Number(id) >= 8001;
  const name = trailblazer ? (Number(id) % 2 ? ['Caelus','Келус'] : ['Stelle','Стелла']) : [raw.name,ru[id].name];
  const variant = trailblazer || id === '1001' || id === '1224';
  const baseNames = {
    '1413':['March 7th','Март 7'],
    '1225':['Tingyun','Тинъюнь'],
    '1501':['Sparkle','Искорка']
  };
  return {
    id, element, path, region,
    ...(extraRegions[id] ? {extraRegions:extraRegions[id]} : {}),
    en: name[0] + (variant ? ' · ' + pathEn[path].name : ''),
    ru: name[1] + (variant ? ' · ' + pathRu[path].name : ''),
    aliases: trailblazer ? ['Trailblazer','Первопроходец','Первопроходица'] : baseNames[id] ?? [],
    art:[asset(preview,'assets/art/' + id + '.png')],
    icons:[asset(icon,'assets/portraits/' + id + '.png')]
  };
});

const names = [...assets];
let next = 0;
async function downloadAssets() {
  while (next < names.length) {
    const [local,remote] = names[next++];
    await mkdir(dirname(local), {recursive:true});
    const png = Buffer.from('89504e470d0a1a0a','hex');
    let bytes = await readFile(local).catch(() => null);
    if (!bytes?.subarray(0,8).equals(png)) {
      await download(remote, local);
      bytes = await readFile(local);
    }
    if (!bytes.subarray(0,8).equals(png)) throw new Error('Invalid PNG: ' + local);
  }
}
await Promise.all(Array.from({length:10}, downloadAssets));
convertPngs([...assets.keys()]);
const emit = (file, global, data) => writeFile(file, 'globalThis.' + global + ' = ' + JSON.stringify(data,null,2) + ';\n');
await Promise.all([
  emit('assets/catalog.js','HSR_CATALOG',{version:'4.7.0',revision,characters}),
  emit('assets/modes.js','HSR_MODES',modes),
  writeFile('assets/sources.json', JSON.stringify({source,files:Object.fromEntries([...assets].map(([local,remote])=>[activeArtPath(local),remote]))},null,2) + '\n')
]);
console.log(characters.length + ' character entries and ' + assets.size + ' verified original PNG files; active character WebP assets generated.');
