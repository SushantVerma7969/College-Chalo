import {createServer} from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {database,service,check} from './rides.ts';
import {pilotService} from './pilot.ts';
import {safetyService} from './safety.ts';
const pilot=process.env.APP_ENV==='pilot';
const demo=(process.env.APP_ENV??'demo')==='demo'&&process.env.NODE_ENV!=='production';
const publicOrigin=pilot&&process.env.PILOT_ORIGIN?new URL(process.env.PILOT_ORIGIN):null;
if(publicOrigin && (publicOrigin.protocol!=='https:' || publicOrigin.origin!==process.env.PILOT_ORIGIN))throw Error('PILOT_ORIGIN must be an HTTPS origin.');
if(pilot && (process.env.NODE_ENV==='production'&&!publicOrigin || publicOrigin&&process.env.PILOT_TEST_MAILBOX))throw Error('Use HTTPS and real mail delivery for a hosted pilot.');
const port=Number(process.env.PORT||3030);
const host='127.0.0.1';
const db=database(process.env.DB_PATH||(pilot?'data/pilot.sqlite':'data/college.sqlite'),demo,pilot);
const auth=pilot?pilotService(db,true):null;
const safety=auth?safetyService(db,{origin:publicOrigin?.origin||`http://${host}:${port}`,send:auth.sendSafety}):null;
if(auth){
  let running=false;
  setInterval(async()=>{
    if(running)return;
    running=true;
    try{expirePending();await auth.alerts.drain();}catch{console.error('Pilot notification worker unavailable.');}
    finally{running=false;}
  },5000).unref();
}
const cookieName=pilot?(publicOrigin?'__Host-pilot_sid':'pilot_sid'):'sid';
const attributes='; Path=/; HttpOnly; SameSite=Strict'+(publicOrigin?'; Secure':'');
const cookiePattern=new RegExp('(?:^|; *)'+cookieName+'=([a-f0-9]{64})(?:;|$)');
const sessionToken=(cookie:string|undefined)=>(cookie||'').match(cookiePattern)?.[1]||'';
const {act,pickups,expirePending}=service(db,pilot?{facultyStudents:process.env.PILOT_FACULTY_STUDENTS==='1'}:undefined);
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const attempts=new Map<string,{count:number,end:number}>();
const files=new Set(['index.html','style.css','app.js','en.js','transport.js','routes.js','symbol.svg','wordmark.svg','mono.svg','favicon.svg','corridor.svg',
  'install.js','manifest.webmanifest','app-icon-192.png','app-icon-512.png','campus-commute.webp','manrope.woff2']);
const pilotRoutes=new Map([['/rides','index.html'],['/terms','terms.html'],['/privacy','privacy.html']]);
const pilotFiles=new Set(['pilot.html','pilot.js','terms.html','privacy.html']);
const escapeHtml=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
createServer(async(req,res)=>{
  const send=(code:number,data:unknown)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const images=pilot?"; img-src 'self' data:":'';
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"+images);
  res.setHeader('Referrer-Policy','no-referrer');
  if(pilot)res.setHeader('Permissions-Policy','geolocation=(self)');
  try{
    check(['localhost:'+port,host+':'+port,publicOrigin?.host].includes(req.headers.host||''),'Local access only.');
    const path=req.url||'/';
    if(pilot&&req.method==='GET'&&path==='/healthz'){
      db.prepare('SELECT 1 FROM setting').get();send(200,{ok:true});return;
    }
    if(safety&&req.method==='GET'&&path.startsWith('/share/')){
      const trip=safety.shared(path.slice('/share/'.length));
      res.writeHead(trip?200:404,{'Content-Type':'text/html; charset=utf-8','X-Robots-Tag':'noindex, nofollow'});
      const summary=trip?`<article><h2>${escapeHtml(trip.pickup)} → ${escapeHtml(trip.destination)}</h2><p>${escapeHtml(trip.date)} · ${escapeHtml(trip.time)} IST</p><p>${escapeHtml(trip.status)}</p></article>`:'<p>This trip link has expired or is unavailable.</p>';
      res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>College Chalo · Shared trip</title><link rel="stylesheet" href="/style.css"></head><body><main><h1>Shared College Chalo trip</h1>${summary}</main></body></html>`);
      return;
    }
    if(auth&&req.method==='GET'&&path.startsWith('/vehicle-photo/')){
      const id=Number(/^\/vehicle-photo\/(\d+)$/.exec(path)?.[1]);
      const token=sessionToken(req.headers.cookie);
      const row=token&&Number.isSafeInteger(id)&&db.prepare(`SELECT d.vehicle_photo AS photo
        FROM session s JOIN member m ON m.id=s.member JOIN booking b ON b.id=? AND b.status='Accepted'
        JOIN ride r ON r.id=b.ride JOIN member d ON d.id=r.driver
        WHERE s.hash=? AND s.expires>? AND m.mail=1 AND m.affiliation=1 AND m.adult=1 AND m.suspended=0
        AND (m.id=b.passenger OR m.id=r.driver)`).get(id,digest(token),Date.now());
      const photo=row&&String(row.photo);
      const prefix='data:image/jpeg;base64,';
      if(!photo||!photo.startsWith(prefix)){send(404,{});return;}
      res.writeHead(200,{'Content-Type':'image/jpeg'});res.end(Buffer.from(photo.slice(prefix.length),'base64'));
      return;
    }
    if(req.method==='GET'&&!path.startsWith('/api/')){
      const file=path==='/'?(pilot?'pilot.html':'index.html'):(pilot?pilotRoutes.get(path):undefined)??path.slice(1);
      if(!files.has(file)&&!(pilot&&pilotFiles.has(file))){send(404,{});return}
      const type=file.split('.').pop()!;
      res.setHeader('Content-Type',({html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',webmanifest:'application/manifest+json',png:'image/png',webp:'image/webp',woff2:'font/woff2'} as Record<string,string>)[type]);
      const content=await readFile(new URL('./static/'+file,import.meta.url));
      if(pilot&&file==='index.html')res.end(content.toString().replace('<body>','<body data-pilot>').replace('Classroom demo','Private pilot'));
      else res.end(content);
      return;
    }
    if(!demo&&!pilot){send(403,{error:'Classroom sign-in is disabled.'});return}
    if(req.method==='GET'&&path==='/api/stops'){send(200,pickups());return}
    if(demo&&req.method==='GET'&&path==='/api/accounts'){
      send(200,db.prepare('SELECT id,name,role,mod FROM member ORDER BY id').all());return;
    }
    check(req.method==='POST'&&path.startsWith('/api/')&&req.headers['content-type']==='application/json');
    if(req.headers.origin)check(req.headers.origin===(publicOrigin?.origin||'http://'+req.headers.host));
    const op=path.slice(5);
    const bodyLimit=pilot&&op==='pilot-request-driving'?300*1024:8192;
    const chunks:Buffer[]=[];let size=0;
    for await(const chunk of req){size+=chunk.length;check(size<bodyLimit);chunks.push(chunk);}
    const body=Buffer.concat(chunks).toString('utf8');
    const v=JSON.parse(body||'{}');
    if(auth&&op==='pilot-send')check(v.adultConfirmed===true,'Check the 18+ confirmation before requesting a sign-in code.');
    const raw=sessionToken(req.headers.cookie);
    const authOp=['login','pilot-send','pilot-redeem'].includes(op);
    const sessionKey=raw&&db.prepare('SELECT member FROM session WHERE hash=? AND expires>?').get(digest(raw),Date.now());
    const key=authOp?'auth:'+digest(String(v.email??v.id??'').trim().toLowerCase()):'api:'+String(sessionKey?.member??'guest');
    const now=Date.now();
    if(attempts.size>=5000)for(const [k,entry] of attempts)if(entry.end<=now)attempts.delete(k);
    const rate=attempts.get(key);
    if(!rate&&attempts.size>=5000){send(429,{error:'Please try again in a minute.'});return}
    if(!rate||rate.end<=now)attempts.set(key,{count:1,end:now+60000});
    else if(++rate.count>(authOp?20:120)){send(429,{error:'Please try again in a minute.'});return}
    if(auth&&op==='pilot-send'){await auth.sendCode(v.email);send(200,{});return}
    if(auth&&['accounts','login','onboard','verify'].includes(op)){send(403,{error:'Use pilot verification.'});return}
    if((demo&&op==='login')||(auth&&op==='pilot-redeem')){
      const id=auth?auth.redeem(v.email,v.code):v.id;
      check(Number.isInteger(id)&&db.prepare('SELECT id FROM member WHERE id=?').get(id));
      const token=randomBytes(32).toString('hex');
      db.prepare('DELETE FROM session WHERE hash=? OR expires<?').run(digest(raw),Date.now());
      db.prepare('INSERT INTO session VALUES(?,?,?)').run(digest(token),id,Date.now()+8*3600000);
      res.setHeader('Set-Cookie',cookieName+'='+token+attributes+'; Max-Age=28800');send(200,{ok:true});return;
    }
    const session=db.prepare('SELECT member FROM session WHERE hash=? AND expires>?').get(digest(raw),Date.now());
    if(!session){send(401,{error:pilot?'Sign in with your campus email.':'Choose a demo account to continue.'});return}
    if(op==='logout'){
      db.prepare('DELETE FROM session WHERE hash=?').run(digest(raw));
      res.setHeader('Set-Cookie',cookieName+'='+attributes+'; Max-Age=0');send(200,{});return;
    }
    if(auth){
      const member=Number(session.member);
      if(op.startsWith('pilot-')){send(200,auth.handle(member,op,v));return}
      const identity=auth.identity(member);
      if(!identity?.affiliation||!identity.adult||identity.suspended){send(403,{error:'Campus role and adult eligibility approval required.'});return}
      if(safety&&op.startsWith('safety-')){send(200,await safety.handle(member,op,v));return}
    }
    send(200,act(Number(session.member),op,v));
  }catch(e){const message=(e as Error).message;send(message==='Access unavailable.'?403:400,{error:/^(This match|Check the|Choose |An accepted|Access unavailable|Write |Local access)/.test(message)?message:'This action is unavailable. Refresh and try again.'})}
}).listen(port,host,()=>console.log('College - Chalo at http://'+host+':'+port));
