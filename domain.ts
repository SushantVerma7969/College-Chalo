import type {DatabaseSync} from 'node:sqlite';
export const roles=['Student','Faculty','Staff'];
import {stops,campusGates,scheduledDates} from './static/routes.js';
const driverPreferences=['Any','Woman driver','Man driver','Women-only ride'];
const vehicleTypes=['Car','Bike','Unspecified'];
const launchCorridor='Corridor A';
export type Launch={facultyStudents:boolean,prototype?:boolean};
function passengerRoles(u:any,values:any){
  const selected=roleList(values);
  check(roles.includes(u.role)&&(!values?.length||selected.every(role=>role===u.role)),'Choose your own campus community for your ride.');
  return [u.role];
}
function passengerAudience(v:any){
  const audience=v.audience??(v.women?'Woman':'Any');
  check(['Any','Woman','Man'].includes(audience),'Choose a passenger preference.');
  return audience;
}
function visibleGender({declaration,share_declaration}:any){
  return share_declaration&&(declaration==='Woman'||declaration==='Man')?declaration:'Undisclosed';
}
function genderMatch(r:any,d:any,p:any,f:any,confirmed:any[]){
  const womenOnly=f.gender==='Women-only ride'||confirmed.some(b=>b.womenOnly);
  return (r.audience==='Any'||p.declaration===r.audience)
    &&(f.gender==='Any'||f.gender==='Women-only ride'||(f.gender==='Man driver'&&d.declaration==='Man')
      ||(f.gender==='Woman driver'&&d.declaration==='Woman'))
    &&(!womenOnly||(d.declaration==='Woman'&&p.declaration==='Woman'&&confirmed.every(b=>b.declaration==='Woman')));
}
export function day(offset=0){return new Date(Date.now()+19800000+offset*86400000).toISOString().slice(0,10)}
export function check(ok:unknown,message='This match is unavailable. Review your settings or choose another ride.'){if(!ok)throw new Error(message)}
export function roleList(value:any=[]){
  check(Array.isArray(value)&&value.every(r=>roles.includes(r)),'Choose valid campus roles.');
  return [...new Set<string>(value.length?value:roles)];
}
function number(v:any,min:number,max:number){check(Number.isInteger(v)&&v>=min&&v<=max,'Check the route, seats and time.');return v}
function route(v:any){
  const a=number(v.a,0,1000000),b=number(v.b,0,1000000);

  check(typeof v.day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v.day)&&new Date(v.day+'T00:00Z').toISOString().startsWith(v.day),'Choose two different stops and a valid date.');
  return {a,b,day:v.day,minute:number(v.minute,0,1439)};
}
export function filters(v:any,user:any){
  check(driverPreferences.includes(v.gender)&&(v.gender!=='Women-only ride'||user.declaration==='Woman'));
  return {...route(v),width:number(v.width,0,240),roles:roleList(v.roles),gender:v.gender};
}
export function service(db:DatabaseSync, support={contact:"",hours:""},launch?:Launch){
  const prototype=launch?.prototype===true;
  const one=(sql:string,...args:any[])=>db.prepare(sql).get(...args) as any;
  const all=(sql:string,...args:any[])=>db.prepare(sql).all(...args) as any[];
  const run=(sql:string,...args:any[])=>db.prepare(sql).run(...args);
  const pickups=()=>launch
    ?all('SELECT * FROM pickup WHERE corridor=? ORDER BY id',launchCorridor)
    :all('SELECT * FROM pickup ORDER BY id');
  const location=(id:number)=>one('SELECT * FROM stop_location WHERE stop=?',id);
  function enabledRoute(a:number,b:number){
    const gate=campusGates.includes(a)?a:campusGates.includes(b)?b:null;
    if(gate===null)return false;
    const stop=gate===a?b:a;
    const point=one('SELECT * FROM pickup WHERE id=? AND enabled=1',stop);
    return !!point&&(!launch||(point.corridor===launchCorridor&&point.minutes>0&&!!location(stop)&&!!location(gate)));
  }
  function minutesBetween(a:number,b:number){
    const distance=(id:number)=>Number(one('SELECT minutes FROM pickup WHERE id=?',id)?.minutes??0);
    return Math.abs(distance(a)-distance(b));
  }
  function scheduledConflict(uid:number,date:string,start:number,end:number,except:number){
    const overlaps=(a:number,b:number)=>a<end&&start<b;
    const offers=all('SELECT * FROM ride WHERE driver=? AND day=? AND closed=0 AND id<>?',uid,date,except);
    if(offers.some(r=>overlaps(r.minute,r.minute+minutesBetween(r.a,r.b))))return true;
    return all("SELECT r.*,b.filters FROM booking b JOIN ride r ON b.ride=r.id WHERE b.passenger=? AND r.day=? AND b.status='Accepted' AND r.id<>?",uid,date,except).some(r=>{
      const f=JSON.parse(r.filters),pickup=r.minute+minutesBetween(r.a,f.a);
      return overlaps(pickup,pickup+minutesBetween(f.a,f.b));
    });
  }
  function weekdays(value:any){
    check(Array.isArray(value)&&value.length>0&&value.length<=7&&value.every(x=>Number.isInteger(x)&&x>=0&&x<=6),'Choose commute days.');
    return [...new Set<number>(value)];
  }
  const member=(id:number)=>one('SELECT * FROM member WHERE id=?',id);
  const ride=(id:number)=>one('SELECT * FROM ride WHERE id=?',id);
  const free=(id:number)=>ride(id).capacity-one("SELECT count(*) n FROM booking WHERE ride=? AND status='Accepted'",id).n;
  const blocked=(a:number,b:number)=>!!one('SELECT 1 FROM block WHERE (actor=? AND other=?) OR (actor=? AND other=?)',a,b,b,a);
  const valid=(u:any)=>u&&u.mail&&u.affiliation&&u.adult&&!u.suspended&&roles.includes(u.role);
  const approved=(u:any,date:string)=>valid(u)&&u.driver_until>=date&&u.vehicle_until>=date&&(!launch||prototype||!!u.vehicle_photo);
  const future=(r:any)=>Date.parse(r.day+'T00:00:00+05:30')+r.minute*60000>Date.now();
  const paused=()=>!!one('SELECT paused FROM setting').paused;
  const notes=(u:number,msg:string)=>run('INSERT INTO notice(member,message) VALUES(?,?)',u,msg);
  const active=(id:number)=>all("SELECT * FROM booking WHERE ride=? AND status IN ('Pending','Accepted')",id);
  const confirmed=(id:number)=>all(`SELECT b.passenger,b.seat,b.filters,m.declaration,m.share_declaration,m.role FROM booking b
    JOIN member m ON m.id=b.passenger WHERE b.ride=? AND b.status='Accepted'`,id)
    .map(b=>({...b,womenOnly:JSON.parse(b.filters).gender==='Women-only ride'}));
  function change(b:any,status:string){
    run('UPDATE booking SET status=? WHERE id=?',status,b.id);
    for(const u of [ride(b.ride).driver,b.passenger])notes(u,'Booking #'+b.id+' · '+status);
  }
  function compatible(driver:any,passenger:any){
    if(roles.includes(driver.role)&&driver.role===passenger.role)return true;
    if(!launch)return false;
    if((driver.role==='Faculty'&&passenger.role==='Staff')||(driver.role==='Staff'&&passenger.role==='Faculty'))return true;
    return launch.facultyStudents&&driver.role==='Faculty'&&driver.carry_students===1&&passenger.role==='Student';
  }
  const requestedFilters=(v:any,u:any)=>filters(launch?{...v,width:15}:v,u);
  const offeredRoles=(u:any,v:any)=>launch?u.role:passengerRoles(u,v).join(',');
  function eligible(r:any,p:any,f:any,seats=confirmed(r.id)){
    const d=member(r.driver),towardCampus=campusGates.includes(r.b);
    const origin=towardCampus?r.a:r.b,requested=towardCampus?f.a:f.b;
    const includesStop=origin===requested||one(`SELECT 1 FROM pickup outerStop JOIN pickup innerStop
      ON outerStop.corridor=innerStop.corridor AND outerStop.corridor<>'' AND outerStop.minutes>innerStop.minutes
      WHERE outerStop.id=? AND innerStop.id=?`,origin,requested);
    const pickup=r.minute+minutesBetween(r.a,f.a);
    return !r.closed&&future(r)&&valid(p)&&approved(d,r.day)&&d.id!==p.id&&!blocked(d.id,p.id)
      &&(!launch||r.vehicle_type==='Car')
      &&compatible(d,p)&&(launch||f.roles.includes(d.role))&&seats.every(b=>compatible(d,b))
      &&genderMatch(r,d,p,f,seats)&&enabledRoute(r.a,r.b)&&enabledRoute(f.a,f.b)
      &&includesStop
      &&!scheduledConflict(p.id,r.day,pickup,pickup+minutesBetween(f.a,f.b),r.id)
      &&(campusGates.includes(r.a)?r.a===f.a:r.b===f.b)
      &&r.day===f.day
      &&Math.abs(f.minute-pickup)<=(launch?15:f.width)
      &&!seats.some(b=>blocked(b.passenger,p.id));
  }
  function quote(a:number,b:number){
    return one('SELECT baseline-discount AS amount FROM reference_fare WHERE a=? AND b=?',a,b)?.amount??null;
  }
  function card(r:any){
    const d=member(r.driver),seats=confirmed(r.id),seatGenders=Array(r.capacity).fill(null);
    for(const seat of seats)seatGenders[seat.seat-1]=visibleGender(seat);
    const womenOnly=d.declaration==='Woman'&&(r.audience==='Woman'||seats.some(b=>b.womenOnly));
    return {...r,roles:d.role,verified:one('SELECT verified FROM reference_fare WHERE a=? AND b=?',r.a,r.b)?.verified??null,
      women:Number(womenOnly),womenOnly,estimate:quote(r.a,r.b),ordinal:one('SELECT ordinal FROM completed_trip WHERE ride=?',r.id)?.ordinal??null,
      driverName:d.name,driverRole:d.role,driverGender:visibleGender(d),vehicleType:r.vehicle_type,seats:r.capacity-seats.length,seatGenders,
      costShare:r.cost_share,carryStudents:!!launch?.facultyStudents&&d.role==='Faculty'&&d.carry_students===1};
  }
  function requestRide(u:any,r:any,f:any,series:number|null=null){
    check(r&&!paused()&&eligible(r,u,f));
    if(active(r.id).some(b=>b.passenger===u.id))return;
    check(free(r.id)>0);
    const result=run("INSERT INTO booking(ride,passenger,filters,status,quoted_rupees,cost_share,request_series) VALUES(?,?,?,'Pending',?,?,?)",
      r.id,u.id,JSON.stringify(f),launch?null:quote(f.a,f.b),launch?r.cost_share:null,series);
    notes(r.driver,'A seat request is ready to review.');
    return Number(result.lastInsertRowid);
  }
  function acceptBooking(u:any,b:any){
    const r=ride(b.ride),passenger=member(b.passenger);
    check(u.id===r.driver&&passenger&&compatible(u,passenger));
    if(b.status==='Accepted')return;
    const seats=confirmed(r.id),f=JSON.parse(b.filters);
    check(b.status==='Pending'&&!paused()&&seats.length<r.capacity&&eligible(r,passenger,f,seats));
    const seat=Array.from({length:r.capacity},(_,i)=>i+1).find(slot=>!seats.some(b=>b.seat===slot));
    check(seat);
    check(!launch||!b.cost_share||u.upi,'Choose a UPI ID in Account before accepting a cost share.');
    run('UPDATE booking SET seat=?,payee_upi=? WHERE id=?',seat,launch&&b.cost_share?u.upi:null,b.id);
    change(b,'Accepted');
    const updatedSeats=confirmed(r.id);
    for(const pending of active(r.id)){
      if(pending.status==='Pending'&&!genderMatch(r,u,member(pending.passenger),JSON.parse(pending.filters),updatedSeats))change(pending,'Unavailable');
    }
  }
  function operate(u:any,op:string,v:any):any{
    const id=v.id??0;
    if(op==='home'){
      const {defaults,vehicle,vehicle_photo,...rest}=u;
      const bookings=all('SELECT b.* FROM booking b JOIN ride r ON r.id=b.ride WHERE b.passenger=? OR r.driver=? ORDER BY b.id DESC',u.id,u.id).map(b=>{
        const r=ride(b.ride),d=member(r.driver),mine=u.id===d.id,f=JSON.parse(b.filters);
        const accepted=b.status==='Accepted';
        return {ride:r.id,arrived:b.arrived,boarded:b.boarded,estimate:b.quoted_rupees,id:b.id,status:b.status,mine,other:mine?member(b.passenger).name:d.name,a:f.a,b:f.b,day:r.day,minute:r.minute+minutesBetween(r.a,f.a),vehicle:accepted?d.vehicle:null,
          costShare:b.cost_share,upi:!mine&&(accepted||b.status==='Completed')?b.payee_upi:null,vehiclePhoto:launch&&!prototype&&accepted&&d.vehicle_photo?'/vehicle-photo/'+b.id:null,
          requestSeries:b.request_series};
      });
      const labels=[...stops];for(const point of all('SELECT id,name FROM pickup'))labels[point.id]=point.name;
      const saved=one('SELECT days,minute,a,b FROM commute WHERE member=?',u.id);
      const completedTrips=one('SELECT count(*) AS n FROM completed_trip WHERE driver=?',u.id).n;
      const completedRides=completedTrips+one("SELECT count(*) AS n FROM booking WHERE passenger=? AND status='Completed'",u.id).n;
      return {launch:!!launch,facultyStudents:!!launch?.facultyStudents,configuredGates:launch?campusGates.filter(id=>location(id)):campusGates,
        meetingPoints:all('SELECT * FROM meeting_point'),points:pickups(),commute:saved?{days:JSON.parse(saved.days),minute:saved.minute,...(saved.a!=null?{a:saved.a,b:saved.b}:{})}:null,completedTrips,completedRides,user:{...rest,vehicle_ready:!launch||prototype||!!vehicle_photo,defaults:JSON.parse(defaults)},offers:all('SELECT * FROM ride WHERE driver=? ORDER BY id DESC',u.id).map(r=>{
        const amounts=one("SELECT count(*) AS passengers,count(quoted_rupees) AS priced,sum(quoted_rupees) AS total FROM booking WHERE ride=? AND status='Completed'",r.id);
        return {...card(r),completedPassengers:amounts.passengers,gross:amounts.passengers===amounts.priced?amounts.total:null};
      }),bookings,notices:all('SELECT message FROM notice WHERE member=? ORDER BY id DESC LIMIT 30',u.id),paused:paused(),tomorrow:day(1),stops:labels,roles,support:support.contact,hours:support.hours};
    }
    if(op==='identity'){
      const declaration=v.declaration??(v.woman===undefined?u.declaration:v.woman?'Woman':'Undisclosed');
      check(['Man','Woman','Undisclosed'].includes(declaration));
      check(v.shareGender===undefined||typeof v.shareGender==='boolean','Choose whether to show your declaration on ride cards.');
      const share=declaration==='Undisclosed'?0:Number(v.shareGender??u.share_declaration);
      const updated={...u,declaration,woman:Number(declaration==='Woman')};
      if(updated.declaration===u.declaration){
        if(share!==u.share_declaration)run('UPDATE member SET share_declaration=? WHERE id=?',share,u.id);
        return;
      }
      if(u.woman&&!updated.woman)check(!one("SELECT 1 FROM ride WHERE driver=? AND audience='Woman' AND closed=0 AND day>=?",u.id,day()),'An accepted or open ride requires the current declaration. Close it first.');
      const affected=all("SELECT DISTINCT b.ride FROM booking b JOIN ride r ON r.id=b.ride WHERE (b.passenger=? OR r.driver=?) AND b.status IN ('Pending','Accepted')",u.id,u.id);
      for(const affectedRide of affected){
        const r=ride(affectedRide.ride),driver=r.driver===u.id?updated:member(r.driver);
        const seats=confirmed(r.id).map(seat=>seat.passenger===u.id?{...seat,declaration:updated.declaration}:seat);
        for(const b of active(r.id)){
          const passenger=b.passenger===u.id?updated:member(b.passenger);
          if(genderMatch(r,driver,passenger,JSON.parse(b.filters),seats))continue;
          check(b.status!=='Accepted','An accepted booking needs the current declaration. Cancel it first.');change(b,'Unavailable');
        }
      }
      const defaults=JSON.parse(u.defaults);
      if(!updated.woman&&defaults.gender==='Women-only ride')defaults.gender='Any';
      run('UPDATE member SET declaration=?,woman=?,defaults=?,share_declaration=? WHERE id=?',declaration,updated.woman,JSON.stringify(defaults),share,u.id);return;
    }
    if(op==='onboard'){
      check(!u.suspended);
      if(!one("SELECT 1 FROM incident WHERE actor=? AND kind='verification' AND resolved=0",u.id))
        run("INSERT INTO incident(actor,subject,kind,note) VALUES(?,?,'verification','Review fictional campus, age and driver records.')",u.id,u.id);
      return;
    }
    if(op==='defaults'){
      const prefs={drivers:[u.role],passengers:launch?[u.role]:passengerRoles(u,v.passengers),gender:v.gender,audience:passengerAudience(v)};
      check(driverPreferences.includes(prefs.gender)&&(u.declaration==='Woman'||prefs.gender!=='Women-only ride'));
      run('UPDATE member SET defaults=? WHERE id=?',JSON.stringify(prefs),u.id);return;
    }
    if(launch&&op==='student-carry'){
      check(launch.facultyStudents&&valid(u)&&u.role==='Faculty'&&typeof v.value==='boolean','Access unavailable.');
      if(!v.value){
        const studentBookings=all(`SELECT b.*,r.day,r.minute FROM booking b JOIN ride r ON r.id=b.ride
          JOIN member m ON m.id=b.passenger WHERE r.driver=? AND m.role='Student' AND r.closed=0
          AND b.status IN ('Pending','Accepted') AND r.day>=?`,u.id,day()).filter(future);
        check(!studentBookings.some(b=>b.status==='Accepted'),'An accepted booking relies on your student opt-in. Cancel it before changing this preference.');
        for(const b of studentBookings)change(b,'Unavailable');
      }
      run('UPDATE member SET carry_students=? WHERE id=?',Number(v.value),u.id);return;
    }
    if(launch&&op==='upi'){
      check(valid(u)&&typeof v.address==='string','Choose a valid UPI ID.');
      const address=v.address.trim();
      check(!address||(address.length<=100&&/^[a-z0-9][a-z0-9._-]*@[a-z0-9][a-z0-9.-]*$/i.test(address)),'Choose a valid UPI ID.');
      run('UPDATE member SET upi=? WHERE id=?',address,u.id);return;
    }
    if(op==='commute'){
      const days=weekdays(v.days),minute=number(v.minute,0,1439);
      if(v.a!=null||v.b!=null)check(enabledRoute(v.a,v.b),'Choose an open pickup and campus gate.');
      run(`INSERT INTO commute(member,days,minute,a,b) VALUES(?,?,?,?,?) ON CONFLICT(member) DO UPDATE
        SET days=excluded.days,minute=excluded.minute,a=coalesce(excluded.a,commute.a),b=coalesce(excluded.b,commute.b)`,u.id,JSON.stringify(days),minute,v.a??null,v.b??null);return;
    }
    if(op==='search'){
      const f=requestedFilters(v,u);check(enabledRoute(f.a,f.b),'Choose an open pickup and campus gate.');
      if(paused())return [];
      const matches=all('SELECT * FROM ride WHERE day=? AND closed=0',f.day).filter(r=>eligible(r,u,f)&&free(r.id)>0&&!active(r.id).some(b=>b.passenger===u.id)).map(r=>({...card(r),verified:one('SELECT verified FROM reference_fare WHERE a=? AND b=?',f.a,f.b)?.verified??null,estimate:quote(f.a,f.b)}));
      if(v.submitted===true)run(`INSERT INTO search_day VALUES(?,1,?) ON CONFLICT(day) DO UPDATE SET searches=searches+1,matched=matched+excluded.matched`,day(),Number(matches.length>0));
      return matches;
    }
    if(op==='offer'||op==='edit'){
      check(!paused()&&valid(u));const rolesCsv=offeredRoles(u,v.roles),audience=passengerAudience(v),women=Number(audience==='Woman'&&u.declaration==='Woman');
      if(op==='offer'){
        const f=route(v);check(enabledRoute(f.a,f.b),'Choose an open pickup and campus gate.');check(future(f)&&approved(u,f.day)&&f.minute+minutesBetween(f.a,f.b)<1440);
        const vehicleType=v.vehicleType??(launch?'Car':'Unspecified');
        check(launch?vehicleType==='Car':vehicleTypes.includes(vehicleType),'Choose a valid vehicle type.');
        const capacity=number(v.capacity,1,4);
        check(vehicleType!=='Bike'||capacity===1,'Choose one passenger seat for a bike.');
        const weeks=number(v.weeks??1,1,4);
        const days=weekdays(v.days??[new Date(f.day+'T00:00Z').getUTCDay()]);
        const costShare=launch&&v.costShare!=null?number(v.costShare,0,10000)||null:null;
        check(!costShare||u.upi,'Choose a UPI ID in Account before offering a cost share.');
        const dates=scheduledDates(f.day,weeks,days);
        let series=null;
        for(const date of dates){
          check(approved(u,date));
          check(!scheduledConflict(u.id,date,f.minute,f.minute+minutesBetween(f.a,f.b),0),'Choose another time. You already have an overlapping trip.');
          const result=run('INSERT INTO ride(driver,a,b,day,minute,capacity,roles,women,audience,vehicle_type,series,cost_share) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
            u.id,f.a,f.b,date,f.minute,capacity,rolesCsv,women,audience,vehicleType,series,costShare);
          if(launch&&dates.length>1&&series===null){
            series=Number(result.lastInsertRowid);
            run('UPDATE ride SET series=? WHERE id=?',series,series);
          }
        }
      }else{
        const r=ride(id);check(r?.driver===u.id&&!r.closed&&approved(u,r.day)&&future(r));
        run('UPDATE ride SET roles=?,women=?,audience=? WHERE id=?',rolesCsv,women,audience,id);
        for(const b of active(id)){
          if(eligible(ride(id),member(b.passenger),JSON.parse(b.filters)))continue;
          check(b.status!=='Accepted','An accepted booking needs the current ride conditions.');
          change(b,'Unavailable');
        }
      }return;
    }
    if(op==='request'){
      const r=ride(id),f=requestedFilters(v,u);
      const weeks=launch?number(v.weeks??1,1,4):1;
      if(weeks===1&&(!launch||v.days==null)){requestRide(u,r,f);return}
      check(r?.series&&f.day===r.day,'Choose a ride from a recurring offer.');
      const days=weekdays(v.days??[new Date(f.day+'T00:00Z').getUTCDay()]);
      const dates=scheduledDates(f.day,weeks,days);
      check(dates[0]===r.day,'Choose a schedule that includes the selected ride.');
      if(dates.length===1){requestRide(u,r,f);return}
      const instances=dates.map(date=>{
        const instance=one('SELECT * FROM ride WHERE series=? AND day=?',r.series,date);
        check(instance,'Choose days covered by the recurring offer.');
        return instance;
      });
      const existing=instances.map(instance=>active(instance.id).find(b=>b.passenger===u.id));
      if(existing.some(Boolean)){
        const series=existing[0]?.request_series;
        check(series&&existing.every(b=>b?.request_series===series)&&
          one('SELECT count(*) AS n FROM booking WHERE request_series=?',series).n===instances.length,
          'Choose recurring dates without an existing booking.');
        return;
      }
      let series=null;
      for(const instance of instances){
        const booking=requestRide(u,instance,{...f,day:instance.day},series);
        if(series===null){
          series=booking;
          run('UPDATE booking SET request_series=? WHERE id=?',series,series);
        }
      }
      return;
    }
    if(op==='close'){
      const r=ride(id);check(r?.driver===u.id);run('UPDATE ride SET closed=1 WHERE id=?',id);
      for(const b of active(id))change(b,'Cancelled');return;
    }
    if(['accept','accept-series','decline','withdraw','cancel','report','feedback','block','complete','arrive','board','no-show'].includes(op)){
      check(!launch||(op!=='feedback'&&(prototype||!['arrive','board'].includes(op))),'Access unavailable.');
      const b=one('SELECT * FROM booking WHERE id=?',id);check(b);
      const r=ride(b.ride),driver=u.id===r.driver,other=driver?b.passenger:r.driver;
      check(driver||u.id===b.passenger);
      if(['arrive','board','no-show'].includes(op)){
        check((op==='board'?!driver:driver)&&valid(u));
        if(op==='no-show'&&b.status==='No-show')return;
        check(b.status==='Accepted');
        const f=JSON.parse(b.filters);
        const pickup=Date.parse(r.day+'T00:00:00+05:30')+(r.minute+minutesBetween(r.a,f.a))*60000;
        const now=Date.now();
        if(op==='arrive'){
          if(b.arrived)return;
          check(prototype||(now>=pickup-15*60000&&now<pickup+120*60000),'Check the pickup time before recording arrival.');
          run('UPDATE booking SET arrived=? WHERE id=?',now,id);notes(b.passenger,'Driver arrived at your pickup.');
        }else if(op==='board'){
          if(b.boarded)return;
          check(b.arrived);run('UPDATE booking SET boarded=? WHERE id=?',now,id);notes(b.passenger,'Boarding recorded.');
        }else{
          check(b.arrived&&!b.boarded&&now>=Math.max(pickup,b.arrived)+300000,'Check the five-minute pickup wait before marking a no-show.');
          change(b,'No-show');
        }
        return;
      }
      if(op==='accept')acceptBooking(u,b);
      else if(op==='accept-series'){
        check(launch&&driver&&b.request_series,'Choose a recurring request to accept.');
        for(const booking of all('SELECT * FROM booking WHERE request_series=? ORDER BY id',b.request_series))acceptBooking(u,booking);
      }else if(op==='block'){
        run('INSERT OR IGNORE INTO block VALUES(?,?)',u.id,other);
        for(const row of all("SELECT b.* FROM booking b JOIN ride r ON r.id=b.ride WHERE ((b.passenger=? AND r.driver=?) OR (b.passenger=? AND r.driver=?)) AND b.status IN ('Accepted','Pending')",u.id,other,other,u.id))change(row,'Cancelled');
        // Release the blocking member's place if the pair also shares a future ride as passengers.
        for(const row of all("SELECT b.* FROM booking b JOIN booking c ON b.ride=c.ride WHERE b.passenger=? AND c.passenger=? AND b.status IN ('Pending','Accepted') AND c.status IN ('Pending','Accepted')",u.id,other))change(row,'Cancelled');
      }else if(op==='report'||op==='feedback'){
        check(typeof v.note==='string'&&v.note.trim().length>0&&v.note.length<=500,'Write 1–500 characters.');
        run('INSERT INTO incident(booking,actor,subject,kind,note) VALUES(?,?,?,?,?)',id,u.id,other,op,v.note.trim());
        run('INSERT INTO audit(actor,action,object) VALUES(?,?,?)',u.id,op,id);
      }else{
        const rule={decline:[driver,'Pending','Declined'],withdraw:[!driver,'Pending','Withdrawn'],cancel:[true,'Accepted','Cancelled'],complete:[driver&&(prototype||!future({...r,minute:r.minute+minutesBetween(r.a,r.b)})),'Accepted','Completed']}[op]!;
        check(rule[0]);if(op==='complete'&&b.status!=='Completed')check(b.boarded,'Check boarding before recording completion.');if(b.status===rule[2])return;check(b.status===rule[1]);change(b,String(rule[2]));
        if(op==='complete'&&!one('SELECT 1 FROM completed_trip WHERE ride=?',r.id)){
          run('INSERT INTO completed_trip(ride,driver,ordinal) SELECT ?,?,coalesce(max(ordinal),0)+1 FROM completed_trip WHERE driver=?',r.id,r.driver,r.driver);
        }
      }return;
    }
    if(op==='privacy-request'){
      check(['Access','Correction','Deletion'].includes(v.kind),'Choose a request type.');
      check(typeof v.note==='string'&&v.note.length<=500,'Write up to 500 characters.');
      const kind='Privacy · '+v.kind;
      if(!one('SELECT 1 FROM incident WHERE actor=? AND kind=? AND resolved=0',u.id,kind))
        run('INSERT INTO incident(actor,subject,kind,note) VALUES(?,?,?,?)',u.id,u.id,kind,v.note);
      return;
    }
    check(u.mod&&!u.suspended,'Access unavailable.');
    if(op==='cases')return {stopLocations:launch?all('SELECT * FROM stop_location ORDER BY stop'):[],demand:one('SELECT coalesce(sum(searches),0) searches,coalesce(sum(matched),0) matched FROM search_day WHERE day>=?',day(-6)),summary:one(`SELECT count(*) AS requests,count(CASE WHEN status='Completed' THEN 1 END) AS completed,
      count(CASE WHEN status='No-show' THEN 1 END) AS absent,count(CASE WHEN status='Cancelled' THEN 1 END) AS cancelled FROM booking`),fares:all('SELECT * FROM reference_fare ORDER BY a,b'),cases:all('SELECT * FROM incident ORDER BY id DESC'),members:all('SELECT id,name,suspended FROM member WHERE mod=0'),audit:all('SELECT * FROM audit ORDER BY id DESC LIMIT 50')};
    if(op==='meeting-point'){
      check(campusGates.includes(id)||one('SELECT id FROM pickup WHERE id=?',id));
      const instruction=String(v.instruction??'').trim();
      check(instruction.length>0&&instruction.length<=180,'Write a meeting instruction of up to 180 characters.');
      run('INSERT OR REPLACE INTO meeting_point(stop,instruction) VALUES(?,?)',id,instruction);
    }else if(op==='add-stop'){
      const name=typeof v.name==='string'?v.name.trim():'';
      check(name.length>=2&&name.length<=80&&!stops.some(s=>s.toLowerCase()===name.toLowerCase()),'Choose a unique stop name.');
      check(!one('SELECT 1 FROM pickup WHERE name=?',name),'Choose a unique stop name.');
      const corridor=launch?launchCorridor:String(v.corridor??'').trim();
      check(corridor.length<=60);
      run('INSERT INTO pickup(id,name,minutes,corridor,enabled) SELECT max(5,coalesce(max(id),5))+1,?,?,?,? FROM pickup',name,number(v.minutes,1,180),corridor,launch?0:1);
    }else if(launch&&op==='stop-location'){
      const point=one('SELECT * FROM pickup WHERE id=? AND corridor=?',id,launchCorridor);
      check(point||campusGates.includes(id),'Choose a Corridor A pickup or campus gate.');
      check(Number.isFinite(v.latitude)&&v.latitude>=-90&&v.latitude<=90&&
        Number.isFinite(v.longitude)&&v.longitude>=-180&&v.longitude<=180,'Choose valid latitude and longitude.');
      if(point)run('UPDATE pickup SET minutes=? WHERE id=?',number(v.minutes,1,180),id);
      run('INSERT OR REPLACE INTO stop_location(stop,latitude,longitude) VALUES(?,?,?)',id,v.latitude,v.longitude);
    }else if(op==='stop-state'){
      const point=one('SELECT * FROM pickup WHERE id=?',id);
      check(point&&typeof v.value==='boolean');
      check(!launch||(point.corridor===launchCorridor&&(!v.value||(point.minutes>0&&location(id)))),'Choose a configured Corridor A pickup.');
      run('UPDATE pickup SET enabled=? WHERE id=?',Number(v.value),id);
    }else if(op==='fare'){
      check(!launch,'Access unavailable.');
      check(enabledRoute(v.a,v.b),'Choose one listed public stop and one CU gate.');
      const baseline=number(v.baseline,5,10000),discount=number(v.discount,5,Math.min(10,baseline));
      run('INSERT INTO reference_fare(a,b,baseline,discount,verified) VALUES(?,?,?,?,?) ON CONFLICT(a,b) DO UPDATE SET baseline=excluded.baseline,discount=excluded.discount,verified=excluded.verified',v.a,v.b,baseline,discount,day());
    }
    else if(op==='pause')run('UPDATE setting SET paused=?',Number(!!v.value));
    else if(['suspend','revoke-driver','revoke-vehicle'].includes(op)){
      check(member(id)&&!member(id).mod&&id!==u.id);
      if(op==='suspend'){
        check(typeof v.value==='boolean');run('UPDATE member SET suspended=? WHERE id=?',Number(v.value),id);
      }else{
        const field=op==='revoke-driver'?'driver_until':'vehicle_until';
        run('UPDATE member SET '+field+"='' WHERE id=?",id);
      }
      if(op!=='suspend'||v.value){
        if(one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='driving_review'")){
          run("UPDATE driving_review SET status='Replaced' WHERE member=? AND status='Pending' AND (?='suspend' OR kind=?)",id,op,op==='revoke-driver'?'Driver':'Vehicle');
        }
        const affected=all(`SELECT b.* FROM booking b JOIN ride r ON r.id=b.ride
          WHERE (r.driver=? OR (? AND b.passenger=?)) AND b.status IN ('Accepted','Pending')`,id,Number(op==='suspend'),id);
        for(const booking of affected){
          if(booking.boarded){
            if(!one("SELECT 1 FROM incident WHERE booking=? AND kind='On-trip assistance' AND resolved=0",booking.id)){
              run("INSERT INTO incident(booking,actor,subject,kind,note) VALUES(?,?,?,'On-trip assistance','Contact participants and arrange a safe conclusion.')",booking.id,u.id,id);
              for(const recipient of [booking.passenger,ride(booking.ride).driver])notes(recipient,'Booking #'+booking.id+' needs operator assistance.');
            }
          }else change(booking,'Cancelled');
        }
        run('UPDATE ride SET closed=1 WHERE driver=? AND closed=0',id);
      }
    }
    else if(op==='verify'){
      const c=one("SELECT * FROM incident WHERE id=? AND kind='verification' AND resolved=0",id);check(c);
      run('UPDATE member SET mail=1,affiliation=1,adult=1,driver_until=?,vehicle_until=? WHERE id=?',day(90),day(90),c.subject);
      run('UPDATE incident SET resolved=1 WHERE id=?',id);notes(c.subject,'Your fictional verification records were approved.');
    }
    else if(op==='resolve'){
      const item=one('SELECT * FROM incident WHERE id=?',id);check(item);
      if(item.resolved)return;
      if(item.kind==='On-trip assistance'){
        check(v.safeConclusion===true,'Check that the operator contacted the participants.');
        const booking=one('SELECT * FROM booking WHERE id=?',item.booking);
        if(booking?.status==='Accepted')change(booking,'Ended with assistance');
      }
      run('UPDATE incident SET resolved=1 WHERE id=?',id);
      if(item.kind.startsWith('Privacy · '))notes(item.actor,'Your '+item.kind+' request was closed. Contact the operator for the outcome.');
    }
    else throw new Error('Unknown action.');
    run('INSERT INTO audit(actor,action,object) VALUES(?,?,?)',u.id,op+' '+String(v.value??''),id);
  }
  function expireRequests(){
    for(const row of all("SELECT b.*,r.day,r.minute FROM booking b JOIN ride r ON r.id=b.ride WHERE b.status='Pending' AND r.day<=?",day())){
      if(!future(row))change(row,'Expired');
    }
  }
  function act(uid:number,op:string,v:any={}){
    db.exec('BEGIN IMMEDIATE');
    try{expireRequests();const result=operate(member(uid),op,v);db.exec('COMMIT');return result??{ok:true}}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  function expirePending(){
    db.exec('BEGIN IMMEDIATE');
    try{expireRequests();db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
  }
  return {act,member,pickups,expirePending};
}
