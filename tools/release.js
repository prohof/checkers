#!/usr/bin/env node
/* ===== Сборка релиза «Шашек» =====
   Запуск:  node tools/release.js
            node tools/release.js --bump minor
            node tools/release.js --out release --skip-tests

   Скрипт использует только встроенные модули Node.js:
   1) при --bump поднимает версию в package.json и переносит раздел [Unreleased]
      из CHANGELOG.md в раздел новой версии;
   2) запускает тесты tests/rules.test.js и tests/net.test.js;
   3) собирает dist/shahki-vВЕРСИЯ.zip и файл контрольной суммы .sha256;
   4) печатает подсказку по коммиту и тегу. Git скрипт не трогает. */
'use strict';
const fs=require('fs');
const path=require('path');
const zlib=require('zlib');
const crypto=require('crypto');
const {spawnSync}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const PKG_FILE=path.join(ROOT,'package.json');
const CHANGELOG_FILE=path.join(ROOT,'CHANGELOG.md');

// Что попадает в релизный архив (порядок не важен — файлы сортируются по пути)
const INCLUDE=[
 'index.html','css','js','server','server.js','start-server.bat','release.bat',
 'README.md','RELEASING.md','LICENSE','THIRD-PARTY.md','CHANGELOG.md','package.json',
 'docs','tests','tools'
];
const TESTS=['tests/rules.test.js','tests/chess.test.js','tests/net.test.js'];
const SEMVER=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function fail(message){
 console.error('Ошибка: '+message);
 process.exit(1);
}
function help(){
 console.log('Шашки — сборка релиза.\n\n'+
  'Запуск:  node tools/release.js [--bump patch|minor|major|X.Y.Z] [--skip-tests] [--out Папка]\n\n'+
  '  --bump         поднять версию в package.json и перенести раздел [Unreleased]\n'+
  '                 из CHANGELOG.md в раздел новой версии с сегодняшней датой;\n'+
  '                 можно указать patch, minor, major или точную версию X.Y.Z\n'+
  '  --skip-tests   не запускать тесты перед сборкой\n'+
  '  --out Папка    куда положить архив (по умолчанию dist)\n\n'+
  'Скрипт создаёт АрхивПапка/shahki-vВЕРСИЯ.zip и shahki-vВЕРСИЯ.zip.sha256,\n'+
  'если раздел [Unreleased] в CHANGELOG.md не пуст — предупреждает об этом.\n'+
  'Git скрипт не изменяет: команды для коммита и тега он печатает в конце.');
}
function parseArgs(argv){
 const opts={bump:null,skipTests:false,out:'dist',help:false};
 for(let i=0;i<argv.length;i++){
  const a=argv[i];
  if(a==='--help'||a==='-h')opts.help=true;
  else if(a==='--skip-tests')opts.skipTests=true;
  else if(a==='--bump'){
   const v=argv[++i];
   if(!v)fail('После --bump укажите patch, minor, major или версию X.Y.Z');
   opts.bump=v;
  }else if(a.startsWith('--bump='))opts.bump=a.slice(7);
  else if(a==='--out'){
   const v=argv[++i];
   if(!v)fail('После --out укажите папку');
   opts.out=v;
  }else if(a.startsWith('--out='))opts.out=a.slice(6);
  else fail(`Неизвестный параметр: ${a}. Справка: node tools/release.js --help`);
 }
 return opts;
}
function nextVersion(current,bump){
 const parts=v=>{
  const m=SEMVER.exec(String(v||''));
  if(!m)fail(`Версия «${v}» не похожа на X.Y.Z — проверьте package.json`);
  return m.slice(1).map(Number);
 };
 const cur=parts(current);
 if(bump==='major')return `${cur[0]+1}.0.0`;
 if(bump==='minor')return `${cur[0]}.${cur[1]+1}.0`;
 if(bump==='patch')return `${cur[0]}.${cur[1]}.${cur[2]+1}`;
 if(!SEMVER.test(bump))fail(`Неверная версия «${bump}»: нужна patch, minor, major или X.Y.Z`);
 const nxt=parts(bump);
 const cmp=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2];
 if(cmp(nxt,cur)<=0)fail(`Новая версия ${bump} должна быть больше текущей ${current}`);
 return bump;
}
function today(){
 const d=new Date();
 const p=n=>String(n).padStart(2,'0');
 return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}
function changelogStatus(version){
 if(!fs.existsSync(CHANGELOG_FILE))return {exists:false,unreleased:false,hasVersion:false};
 const text=fs.readFileSync(CHANGELOG_FILE,'utf8');
 const hasVersion=new RegExp('^## \\['+version.replace(/\./g,'\\.')+'\\]','m').test(text);
 let unreleased=false;
 const m=/^## \[Unreleased\][ \t]*\r?\n([\s\S]*?)(?=^## \[|$)/m.exec(text);
 if(m)unreleased=m[1].trim().length>0;
 return {exists:true,unreleased,hasVersion};
}
function bumpChangelog(newVersion){
 if(!fs.existsSync(CHANGELOG_FILE)){
  console.log('  CHANGELOG.md: файла нет — раздел новой версии не добавлен.');
  return;
 }
 const raw=fs.readFileSync(CHANGELOG_FILE,'utf8').replace(/\r\n/g,'\n');
 const lines=raw.split('\n');
 const start=lines.findIndex(l=>/^## \[Unreleased\]\s*$/.test(l));
 if(start<0){
  console.log('  CHANGELOG.md: раздела [Unreleased] нет — раздел новой версии не добавлен.');
  return;
 }
 if(raw.includes(`## [${newVersion}]`))fail(`CHANGELOG.md: раздел [${newVersion}] уже есть`);
 let end=start+1;
 while(end<lines.length&&!/^## \[/.test(lines[end]))end++;
 const body=lines.slice(start+1,end);
 while(body.length&&!body[0].trim())body.shift();
 while(body.length&&!body[body.length-1].trim())body.pop();
 const head=['','## ['+newVersion+'] - '+today(),''];
 const block=body.length?[...head,...body,'']:head;
 const out=[...lines.slice(0,start+1),...block,...lines.slice(end)].join('\n').replace(/\n{3,}/g,'\n\n').replace(/\n*$/,'\n');
 fs.writeFileSync(CHANGELOG_FILE,out,'utf8');
 if(body.length)console.log(`  CHANGELOG.md: раздел [${newVersion}] создан.`);
 else console.log(`  CHANGELOG.md: раздел [${newVersion}] создан, но пуст — добавьте записи об изменениях.`);
}
function runTests(){
 for(const test of TESTS){
  console.log(`▶ ${test}`);
  const r=spawnSync(process.execPath,[test],{cwd:ROOT,stdio:'inherit'});
  if(r.error)fail(`не удалось запустить ${test}: ${r.error.message}`);
  if(r.status!==0)fail(`тесты не пройдены (${test}), архив не собран`);
 }
 console.log('Тесты пройдены.\n');
}
function walk(rel){
 const abs=path.join(ROOT,rel);
 if(!fs.existsSync(abs))return [];
 const st=fs.statSync(abs);
 if(st.isFile())return [rel];
 if(!st.isDirectory())return [];
 let out=[];
 for(const name of fs.readdirSync(abs).sort()){
  if(name==='.DS_Store'||name==='Thumbs.db')continue;
  out=out.concat(walk(rel+'/'+name));
 }
 return out;
}
function crc32(buf){
 if(!crc32.table){
  const t=new Uint32Array(256);
  for(let i=0;i<256;i++){
   let c=i;
   for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);
   t[i]=c>>>0;
  }
  crc32.table=t;
 }
 const t=crc32.table;
 let c=0xFFFFFFFF;
 for(let i=0;i<buf.length;i++)c=(c>>>8)^t[(c^buf[i])&0xFF];
 return (c^0xFFFFFFFF)>>>0;
}
/** Простейший ZIP (методы store/deflate) без внешних зависимостей. */
function buildZip(entries){
 const now=new Date();
 const dosTime=((now.getHours()&31)<<11)|((now.getMinutes()&63)<<5)|((now.getSeconds()/2)|0);
 const dosDate=(((now.getFullYear()-1980)&127)<<9)|(((now.getMonth()+1)&15)<<5)|(now.getDate()&31);
 const local=[],central=[];
 let offset=0;
 for(const {name,data} of entries){
  const nameBuf=Buffer.from(name,'utf8');
  const crc=crc32(data);
  const comp=zlib.deflateRawSync(data,{level:9});
  const useDeflate=comp.length<data.length;
  const body=useDeflate?comp:data;
  const method=useDeflate?8:0;
  const lh=Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50,0);
  lh.writeUInt16LE(20,4);
  lh.writeUInt16LE(0x0800,6); // имена в UTF-8
  lh.writeUInt16LE(method,8);
  lh.writeUInt16LE(dosTime,10);
  lh.writeUInt16LE(dosDate,12);
  lh.writeUInt32LE(crc>>>0,14);
  lh.writeUInt32LE(body.length,18);
  lh.writeUInt32LE(data.length,22);
  lh.writeUInt16LE(nameBuf.length,26);
  lh.writeUInt16LE(0,28);
  local.push(lh,nameBuf,body);
  const ch=Buffer.alloc(46);
  ch.writeUInt32LE(0x02014b50,0);
  ch.writeUInt16LE(0x031e,4); // сделано в UNIX, версия 2.0
  ch.writeUInt16LE(20,6);
  ch.writeUInt16LE(0x0800,8);
  ch.writeUInt16LE(method,10);
  ch.writeUInt16LE(dosTime,12);
  ch.writeUInt16LE(dosDate,14);
  ch.writeUInt32LE(crc>>>0,16);
  ch.writeUInt32LE(body.length,20);
  ch.writeUInt32LE(data.length,24);
  ch.writeUInt16LE(nameBuf.length,28);
  ch.writeUInt16LE(0,30); // extra
  ch.writeUInt16LE(0,32); // comment
  ch.writeUInt16LE(0,34); // номер диска
  ch.writeUInt16LE(0,36); // внутренние атрибуты
  ch.writeUInt32LE((0o100644<<16)>>>0,38); // обычный файл rw-r--r--
  ch.writeUInt32LE(offset,42);
  central.push(ch,nameBuf);
  offset+=lh.length+nameBuf.length+body.length;
 }
 const cd=Buffer.concat(central);
 const eocd=Buffer.alloc(22);
 eocd.writeUInt32LE(0x06054b50,0);
 eocd.writeUInt16LE(0,4);
 eocd.writeUInt16LE(0,6);
 eocd.writeUInt16LE(entries.length,8);
 eocd.writeUInt16LE(entries.length,10);
 eocd.writeUInt32LE(cd.length,12);
 eocd.writeUInt32LE(offset,16);
 eocd.writeUInt16LE(0,20);
 return Buffer.concat([...local,cd,eocd]);
}
function main(){
 const opts=parseArgs(process.argv.slice(2));
 if(opts.help){help();return}
 if(!fs.existsSync(PKG_FILE))fail('package.json не найден — запускайте скрипт из папки проекта');
 let pkg;
 try{pkg=JSON.parse(fs.readFileSync(PKG_FILE,'utf8'))}catch(e){fail('package.json повреждён: '+e.message)}
 let version=pkg.version;
 if(!SEMVER.test(String(version)))fail(`Версия в package.json «${version}» не похожа на X.Y.Z`);
 if(!pkg.license)fail('В package.json не указана лицензия (поле license)');

 if(!opts.skipTests)runTests();

 if(opts.bump){
  const newVersion=nextVersion(version,opts.bump);
  pkg.version=newVersion;
  fs.writeFileSync(PKG_FILE,JSON.stringify(pkg,null,2)+'\n','utf8');
  console.log(`Версия: ${version} → ${newVersion} (package.json обновлён)`);
  version=newVersion;
  bumpChangelog(version);
  console.log('');
 }else{
  const st=changelogStatus(version);
  if(st.unreleased)console.log(`Внимание: в CHANGELOG.md есть записи в [Unreleased] — они не попали в раздел [${version}]. Запустите с --bump, если это новый релиз.\n`);
  if(st.exists&&!st.hasVersion)console.log(`Внимание: в CHANGELOG.md нет раздела [${version}].\n`);
 }

 const relFiles=[];
 for(const item of INCLUDE)relFiles.push(...walk(item));
 if(!relFiles.length)fail('не найдено файлов для архива');
 const prefix=`shahki-v${version}/`;
 const entries=relFiles.map(rel=>({name:prefix+rel,data:fs.readFileSync(path.join(ROOT,rel))}));
 const zip=buildZip(entries);
 const outDir=path.isAbsolute(opts.out)?opts.out:path.join(ROOT,opts.out);
 fs.mkdirSync(outDir,{recursive:true});
 const zipPath=path.join(outDir,`shahki-v${version}.zip`);
 fs.writeFileSync(zipPath,zip);
 const hash=crypto.createHash('sha256').update(zip).digest('hex');
 const shaPath=zipPath+'.sha256';
 fs.writeFileSync(shaPath,`${hash}  ${path.basename(zipPath)}\n`,'utf8');

 const relOut=path.relative(ROOT,zipPath)||path.basename(zipPath);
 const relSha=path.relative(ROOT,shaPath)||path.basename(shaPath);
 console.log(`Шашки v${version} — релиз собран.`);
 console.log(`  Файлов:   ${entries.length}`);
 console.log(`  Архив:    ${relOut} (${(zip.length/1024).toFixed(1)} КБ)`);
 console.log(`  SHA-256:  ${hash}`);
 console.log(`  Сумма:    ${relSha}`);
 console.log('');
 console.log('Проверьте архив: распакуйте его, откройте index.html или запустите');
 console.log('start-server.bat из распакованной папки.');
 console.log('');
 console.log('Git скрипт не изменяет. Когда будете готовы опубликовать:');
 console.log('  git status');
 console.log('  git add -A');
 console.log(`  git commit -m "Release v${version}"`);
 console.log(`  git tag -a v${version} -m "Шашки v${version}"`);
 console.log('  git push --follow-tags');
}
try{main()}catch(e){console.error('Ошибка сборки релиза:',e&&e.message||e);process.exitCode=1}
