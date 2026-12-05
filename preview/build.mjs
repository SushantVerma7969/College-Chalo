import {createHash} from 'node:crypto';
import {cp,copyFile,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {database} from '../rides.ts';
import {day} from '../domain.ts';
import {seedPrototype} from './fixtures.mjs';

const output=new URL('../dist/',import.meta.url);
const file=name=>new URL(name,output);
const source=name=>new URL('../'+name,import.meta.url);
async function engine(){
  if(process.env.SQL_JS_PATH)return readFile(process.env.SQL_JS_PATH);
  const response=await fetch('https://raw.githubusercontent.com/sql-js/sql.js/3067bdf1a0e292d5ad2bf2835358a5379fe878b4/dist/sql-asm.js');
  if(!response.ok)throw Error('Could not download pinned sql.js engine: '+response.status);
  return Buffer.from(await response.arrayBuffer());
}
const bytes=await engine();
if(createHash('sha256').update(bytes).digest('hex')!=='324cef184b1de000194bcc8ef31b0d8d1e12f14c6c07a462db21f8eae1840e79')throw Error('Unexpected sql.js checksum');
const pilotFiles=new Set(['pilot.html','pilot.js','terms.html','privacy.html']);
await cp(source('static'),output,{recursive:true,filter:path=>!pilotFiles.has(basename(path))});
await writeFile(file('sql-asm.js'),bytes);
await copyFile(source('preview/sql-js-LICENSE.txt'),file('sql-js-LICENSE.txt'));
await copyFile(source('preview/transport.js'),file('transport.js'));
await copyFile(source('preview/fixtures.mjs'),file('fixtures.js'));
for(const version of ['004','005','006'])await copyFile(source(`migrations/${version}.sql`),file(`${version}.sql`));
const domain=await readFile(source('domain.ts'),'utf8');
await writeFile(file('domain.js'),stripTypeScriptTypes(domain).replace('./static/routes.js','./routes.js'));
const html=await readFile(file('index.html'),'utf8');
await writeFile(file('index.html'),html
  .replace('<body>','<body data-prototype>')
  .replace('Classroom demo','Public prototype')
  .replace('<script type="module"', '<script src="./sql-asm.js"></script>\n  <script type="module"'));
const tmp=await mkdtemp(join(tmpdir(),'college-chalo-'));
try{
  const seed=join(tmp,'fictional.sqlite');
  const db=database(seed,false);
  try{
    db.exec('PRAGMA journal_mode=DELETE');
    seedPrototype(db,day(365));
  }finally{db.close();}
  await copyFile(seed,file('fictional.sqlite'));
}finally{await rm(tmp,{recursive:true,force:true});}
