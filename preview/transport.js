import {service,day} from './domain.js';
import {ensureSampleRides} from './fixtures.js';
export {demoGates} from './fixtures.js';

export const prototype=true;
export const profileHint='Try Priya as passenger and Meera as driver in two tabs of this browser. Profiles and ride activity here are fictional.';
const memberKey='prototype-member';
const engine=globalThis.initSqlJs();
const seed=fetch('./fictional.sqlite').then(async r=>{
  if(!r.ok)throw Error('Demo data could not load. Refresh to retry.');
  return new Uint8Array(await r.arrayBuffer());
});
const upgrades=Promise.all([4,5,6].map(async version=>{
  const r=await fetch(`./${String(version).padStart(3,'0')}.sql`);
  if(!r.ok)throw Error('Refresh to update the demo.');
  return [version,await r.text()];
}));
const storage=new Promise((resolve,reject)=>{
  const open=indexedDB.open('college-chalo-prototype-v1',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('snapshots');
  open.onsuccess=()=>resolve(open.result);
  open.onerror=()=>reject(open.error);
});

function adapter(db){
  function rows(sql,args){
    const statement=db.prepare(sql);
    try{
      statement.bind(args);
      const result=[];
      while(statement.step())result.push(statement.getAsObject());
      return result;
    }finally{statement.free();}
  }
  return {
    exec:sql=>db.run(sql),
    prepare:sql=>({
      get:(...args)=>rows(sql,args)[0],
      all:(...args)=>rows(sql,args),
      run:(...args)=>{
        db.run(sql,args);
        return {lastInsertRowid:db.exec('SELECT last_insert_rowid()')[0].values[0][0]};
      }
    })
  };
}

function dispatch(sql,op,body){
  const {act,pickups}=service(sql,undefined,{facultyStudents:false,prototype:true});
  if(op==='accounts')return sql.prepare('SELECT id,name,role,mod FROM member ORDER BY id').all();
  if(op==='stops')return pickups();
  if(op==='login'){
    if(!sql.prepare('SELECT id FROM member WHERE id=?').get(body.id))throw Error('Choose a demo profile.');
    sessionStorage.setItem(memberKey,String(body.id));
    return {ok:true};
  }
  if(op==='logout'){sessionStorage.removeItem(memberKey);return {};}
  const member=Number(sessionStorage.getItem(memberKey));
  if(!member)throw Object.assign(Error('Choose a demo account to continue.'),{status:401});
  return act(member,op,body);
}

export async function request(path,options={}){
  try{
    const [SQL,initial,cache,migrationList]=await Promise.all([engine,seed,storage,upgrades]);
    const result=await new Promise((resolve,reject)=>{
      // Read and replace the snapshot inside one transaction so concurrent tabs share seat counts.
      const transaction=cache.transaction('snapshots','readwrite');
      const store=transaction.objectStore('snapshots');
      const read=store.get('current');
      let result;
      transaction.oncomplete=()=>resolve(result);
      transaction.onabort=()=>reject(transaction.error||Error('Browser storage unavailable.'));
      read.onsuccess=()=>{
        let db;
        try{
          db=new SQL.Database(read.result||initial);
          db.run('PRAGMA foreign_keys=ON');
          const version=db.exec('PRAGMA user_version')[0].values[0][0];
          for(const [target,sql] of migrationList)if(target>version)db.run(sql);
          if(!read.result)db.run("UPDATE member SET driver_until=?,vehicle_until=? WHERE driver_until<>''",[day(365),day(365)]);
          const sql=adapter(db);
          ensureSampleRides(sql,day(1));
          result=dispatch(sql,path.slice(5),JSON.parse(options.body||'{}'));
          store.put(db.export(),'current');
        }catch(error){reject(error);transaction.abort();}
        finally{db?.close();}
      };
    });
    return Response.json(result??{});
  }catch(error){return Response.json({error:error.message},{status:error.status||400});}
}
