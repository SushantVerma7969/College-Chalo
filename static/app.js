import * as transport from './transport.js';
import {en as t} from './en.js';
import {stops,campusGates,scheduledDates} from './routes.js';
const {request,profileHint,prototype=false,demoGates=campusGates}=transport;
let points=[],publicStops=[],corridorStops=[],availableGates=campusGates;
function setPoints(rows,gates=campusGates){
 points=rows;publicStops=rows.filter(p=>p.enabled).map(p=>p.id);corridorStops=[...stops];availableGates=gates;
 for(const point of rows)corridorStops[point.id]=point.name;
}
function campusRoute(a,b){return (publicStops.includes(a)&&availableGates.includes(b))||(publicStops.includes(b)&&availableGates.includes(a))}
const hasRoutes=()=>publicStops.length>0&&availableGates.length>0;
function minutesBetween(a,b){const distance=id=>points.find(p=>p.id===id)?.minutes||0;return Math.abs(distance(a)-distance(b))}
const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function dayFields(selected=[],legend='Commute days',hidden=false){
 return '<fieldset'+(hidden?' hidden disabled':'')+'><legend>'+legend+'</legend><div class="checks">'+weekdays.map((name,i)=>'<label><input type="checkbox" name="days" value="'+i+'" '+(selected.includes(i)?'checked':'')+'>'+name+'</label>').join('')+'</div></fieldset>';
}
const app=document.querySelector('#app'),status=document.querySelector('#status');
const pilot=document.body.hasAttribute('data-pilot');
document.body.toggleAttribute('data-prototype',prototype);
if(prototype){
 document.querySelector('.demo').textContent='Interactive demo';
 document.querySelector('.emergency-footer').hidden=true;
}
let guestRoute=null;
let home,view='find',matches=[],query,cases,busy=false,safetyContacts=[],sosSending=false;
const boardingCodes=new Map(),sharedTrips=new Map();
const launch=()=>pilot&&home?.launch;
const corridorPolicy=()=>launch()||prototype;
const esc=value=>String(value==null?'':value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const mins=s=>{const [h,m]=s.split(':').map(Number);return h*60+m};
const msg=s=>status.textContent=s;
async function api(op,data={},options={}){
 const r=await request('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),...options});
 const j=await r.json();if(!r.ok){if(r.status===401||(pilot&&op==='home'&&r.status===403)){home=null;await chooser()}throw Error(j.error||'Please try again.')}return j;
}
function action(label,cmd,id='',primary=false){return '<button type="button" data-cmd="'+cmd+'" data-id="'+id+'" class="'+(primary?'primary':'')+'">'+esc(label)+'</button>'}
const submit=label=>'<button class="primary">'+esc(label)+'</button>';
function hero(title,sub){
 return '<section class="hero"><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></section>';
}
function welcome(){
 return '<section class="commute-hero" aria-labelledby="welcome-title"><div class="hero-copy"><p class="hero-kicker">'+t.campus+'</p><h1 id="welcome-title">Your campus.<br><em>Your carpool.</em></h1><p>'+t.campusCommute+'</p></div><div class="hero-image" aria-hidden="true"></div></section>';
}
function mapButtons(ids,route){
 return ids.map(id=>'<button type="button" data-cmd="point" data-id="'+id+'" aria-pressed="'+(id===route.a||id===route.b)+'">'+esc(corridorStops[id])+'</button>').join('');
}
function corridor(route){
 const label=corridorPolicy()?'Corridor A route':'Select on route map';
 return '<details class="corridor" '+(window.matchMedia('(min-width:741px)').matches?'open':'')+'><summary class="map-head"><span class="map-mark" aria-hidden="true">↗</span> '+label+'</summary><div class="route-map"><section class="route-side"><h3>Public pickup points</h3>'+mapButtons(publicStops,route)+'</section><span class="route-connector" aria-hidden="true">⇄</span><section class="route-side"><h3>Campus gates</h3>'+mapButtons(availableGates,route)+'</section></div><div class="map-foot">Select a stop or gate to update your ride search.</div></details>';
}
function markRoute(form){
 const planner=form.closest('.planner');
 if(!planner)return;
 const selected=[form.elements.a.value,form.elements.b.value];
 for(const button of planner.querySelectorAll('[data-cmd="point"]'))button.setAttribute('aria-pressed',String(selected.includes(button.dataset.id)));
}
function profiles(accounts){
 return '<section class="profiles" id="profiles" aria-labelledby="profile-title"><h2 id="profile-title">'+t.chooseProfile+'</h2><p>'+esc(profileHint)+'</p><div class="accounts">'+
   accounts.map(a=>'<button type="button" class="profile-card" data-cmd="login" data-id="'+a.id+'"><span class="avatar" aria-hidden="true">'+esc(a.name[0])+'</span><span class="profile-name"><strong>'+esc(a.name)+'</strong><small>'+esc(a.role)+(a.mod?' · Moderator':'')+'</small></span><span aria-hidden="true" class="arrow">→</span></button>').join('')+'</div></section>';
}
async function chooser(){
 if(pilot){location.replace('/');return}
 document.body.removeAttribute('data-signed-in');
 const [accountsResponse,stopsResponse]=await Promise.all([request('/api/accounts'),request('/api/stops')]);
 if(!accountsResponse.ok||!stopsResponse.ok){app.innerHTML=hero('Campus rides','Demo profiles are unavailable. Refresh to try again.');return}
 const [accounts,pickups]=await Promise.all([accountsResponse.json(),stopsResponse.json()]);
 setPoints(pickups,demoGates||campusGates);
 const tomorrow=new Date(Date.now()+86400000+19800000).toISOString().slice(0,10);
 const route=guestRoute||{a:publicStops[0],b:availableGates[0],minute:480,day:tomorrow};
 const planner=hasRoutes()?'<div class="planner"><form data-op="guest" class="planner-form planner-card"><div class="planner-heading"><h2>Where to?</h2></div>'+routeFields(route)+submit(t.find)+'</form>'+corridor(route)+'</div>':routesPending;
 app.innerHTML=welcome()+planner+profiles(accounts);
}
const communityName=role=>role==='Student'?'Students':role;
function rideCommunity(role=home.user.role,carriesStudents=home.user.carry_students,searching=false){
 if(corridorPolicy()){
   if(role==='Student'&&home.facultyStudents&&searching)return 'Students and participating faculty';
   if(role==='Faculty'||role==='Staff'){
     return role==='Faculty'&&home.facultyStudents&&carriesStudents&&!searching?'Faculty, staff, and students':'Faculty and staff';
   }
 }
 return communityName(role)+' only';
}
function genderField(selected='Any',forSearch=false){
 const options=['Any','Woman driver','Man driver',...(!forSearch&&home.user.woman?['Women-only ride']:[])];
 const womenOnly=forSearch&&selected==='Women-only ride';
 return '<label>'+(forSearch?'Driver preference':'Travel group')+'<select name="gender"'+(womenOnly?' disabled':'')+'>'+options.map(x=>'<option '+(x===selected?'selected':'')+'>'+x+'</option>').join('')+'</select></label>';
}
function womenOnlyField(selected){
 if(!home.user.woman)return '<p class="conditions">Women can enable women-only searches by updating their gender declaration in Account.</p>';
 return '<label class="women-only-filter"><input type="checkbox" name="womenOnly" aria-describedby="women-only-help" '+(selected?'checked':'')+'> '+t.womenOnly+'</label><small id="women-only-help">'+t.womenOnlyHelp+'</small>';
}
function audienceField(value='Any'){
 return '<label>Passenger preference<select name="audience">'+[['Any','Any gender'],['Woman','Women passengers only'],['Man','Men passengers only']].map(([v,label])=>'<option value="'+v+'" '+(value===v?'selected':'')+'>'+label+'</option>').join('')+'</select></label><small>Based on voluntary self-declaration. Unrestricted rides accept undisclosed members.</small>';
}
function stopOptions(ids,value){
 return ids.map(i=>'<option value="'+i+'" '+(i===value?'selected':'')+'>'+esc(corridorStops[i])+'</option>').join('');
}
function routeFields(f,withTime=true){
 const stop=(name,title)=>'<label class="stop stop-'+name+'"><span>'+title+ '</span><select aria-label="'+title+'" name="'+name+'" required>'+stopOptions(campusGates.includes(f[name])?availableGates:publicStops,f[name])+'</select></label>';
 return '<div class="stops">'+stop('a','Pickup landmark')+stop('b','Destination')+'<button class="swap" type="button" data-cmd="swap" aria-label="Swap pickup and destination">⇅</button></div>'+(withTime?'<div class="grid date-time"><label>Date<input type="date" name="day" required value="'+esc(f.day)+'"></label><label>Pickup time · IST<input name="time" type="time" required value="'+clock(f.minute)+'"></label></div>':'');
}
const defaults=()=>home.user.defaults;
function defaultQuery(){const commute=home.commute;const savedRoute=commute&&campusRoute(commute.a,commute.b);return {a:savedRoute?commute.a:publicStops[0],b:savedRoute?commute.b:availableGates[0],day:commute?scheduledDates(home.tomorrow,1,commute.days)[0]||home.tomorrow:home.tomorrow,minute:commute?commute.minute:480,width:corridorPolicy()?15:30,roles:[home.user.role],gender:defaults().gender||'Any'}}
const routesPending='<p class="panel">Ride planning opens once the campus team activates a pickup landmark and confirms a campus gate.</p>';
function schedule(r){return '<strong>'+esc(home.stops[r.a])+' → '+esc(home.stops[r.b])+'</strong><p>'+esc(r.day)+' · '+clock(r.minute)+' IST</p>'}
const genderLabel=gender=>gender==='Woman'?'Female':gender==='Man'?'Male':'Gender undisclosed';
function passengerSeats(genders){
 return '<ul class="passenger-seats" aria-label="Passenger seats">'+genders.map((gender,i)=>{
   const state=gender===null?'available':gender==='Woman'?'female':gender==='Man'?'male':'undisclosed';
   const label=gender===null?'Available':genderLabel(gender)+' · Booked';
   return '<li class="seat seat-'+state+'"><strong>Seat '+(i+1)+'</strong><small>'+label+'</small></li>';
 }).join('')+'</ul>';
}
const costShareLabel=amount=>amount?'₹'+esc(amount)+' cost share':'No cost share';
function repeatFields(day,requesting=false){
 const weekday=new Date(day+'T00:00:00Z').getUTCDay();
 const options=requesting?'<option value="selected">Selected weekdays</option><option value="daily">Every day</option>':'<option value="once">Once</option><option value="daily">Every day</option><option value="selected">Selected weekdays</option>';
 return '<label>Schedule<select name="repeat">'+options+'</select></label>'+
   '<label'+(requesting?'':' hidden')+'>Number of weeks<select name="weeks"'+(requesting?'':' disabled')+'><option>1</option><option>2</option><option>3</option><option selected>4</option></select></label>'+
   dayFields([weekday],'Repeat on',!requesting);
}
function requestSeat(r){
 return action('Request one seat','request',r.id,true)+(corridorPolicy()&&r.series?'<details><summary>Request recurring seats</summary><form data-op="recurring-request" data-id="'+r.id+'" data-day="'+esc(r.day)+'">'+repeatFields(r.day,true)+'<p>Choose offered days, including '+weekdays[new Date(r.day+'T00:00:00Z').getUTCDay()]+'. The driver can accept the series together or one ride at a time.</p>'+submit('Request recurring seats')+'</form></details>':'');
}
function rideCard(r,own){
 const f=own?r:{...r,a:query.a,b:query.b,minute:r.minute+minutesBetween(query.a,r.a)};
 const arrival=clock(f.minute+minutesBetween(f.a,f.b));
 const vehicle=r.vehicleType==='Car'||r.vehicleType==='Bike'?r.vehicleType:'Vehicle type unspecified';
 let audience='Mixed group permitted';
 if(r.audience==='Man')audience='Men passengers only';
 if(r.audience==='Woman')audience='Women passengers only';
 if(!own&&query.gender==='Women-only ride')audience='Women-only once your request is accepted';
 if(r.womenOnly)audience='Women-only ride';
 return '<article class="ride"><div class="ticket-top"><strong>'+esc(f.day)+' · IST · '+vehicle+'</strong><span class="chip">'+r.seats+(r.seats===1?' seat':' seats')+' available</span></div><div class="itinerary"><div><b>'+clock(f.minute)+'</b><span>'+esc(home.stops[f.a])+'</span></div><div><b>'+arrival+'</b><span>'+esc(home.stops[f.b])+'</span></div></div><div class="driver"><span class="avatar" aria-hidden="true">'+esc(r.driverName[0])+'</span><span><strong>'+esc(r.driverName)+'</strong><small>'+esc(r.driverRole)+' driver · '+genderLabel(r.driverGender)+'</small></span><b class="fare">'+(launch()?costShareLabel(r.costShare):prototype&&r.costShare?'Demo · '+costShareLabel(r.costShare):'Demo ₹0')+'</b></div><p class="conditions">'+esc(rideCommunity(r.driverRole,Boolean(r.carryStudents)))+' · '+audience+'</p>'+
 passengerSeats(r.seatGenders)+
 (!pilot&&!prototype?'<p class="conditions">'+(r.estimate==null?'Reference fare pending':'Pilot estimate ₹'+r.estimate+' per passenger')+(r.estimate!=null?' · Verified: '+esc(r.verified||'Unknown'):'')+' · No charge</p>':'')+
 (own&&r.ordinal&&!corridorPolicy()?'<p>Completed trip #'+r.ordinal+' · '+r.completedPassengers+' completed seats · '+(r.ordinal<=5?'Platform fee ₹0'+(r.gross==null?'':' · Estimated driver share ₹'+r.gross):'Future fee undecided')+'</p>':'')+
 '<div class="ride-actions">'+(own?(r.closed?'<b>Offer cancelled</b>':'<details><summary>Edit ride conditions</summary><form data-op="edit" data-id="'+r.id+'">'+audienceField(r.audience)+submit('Save ride conditions')+'</form></details>'+action('Cancel offer','close',r.id)):requestSeat(r))+'</div></article>';
}
function find(){
 const f=query;
 const intro=hero('Where to?','Find a shared ride to campus or back home. '+rideCommunity(home.user.role,home.user.carry_students,true)+'.');
 if(corridorPolicy()&&!hasRoutes())return intro+routesPending;
 const windowField=corridorPolicy()?'<p class="conditions">Search includes rides within 15 minutes of this time.</p>':'<label>Time window in minutes (±)<input name="width" type="number" min="0" max="240" required value="'+f.width+'"></label>';
 const resultCount=matches.length?'<p>'+matches.length+(matches.length===1?' match':' matches')+'</p>':'';
 return '<div class="planner"><form data-op="search" class="planner-form">'+intro+routeFields(f)+womenOnlyField(f.gender==='Women-only ride')+'<details><summary>Other preferences</summary>'+genderField(f.gender,true)+windowField+'</details>'+submit('Find matching rides')+'</form>'+corridor(f)+'</div><section class="results"><div class="result-heading"><h2>Available rides</h2>'+resultCount+'</div>'+(matches.length?matches.map(r=>rideCard(r,false)).join(''):'<article class="empty"><strong>No matching rides.</strong><p>Try another departure time with the same travel preferences.</p>'+(corridorPolicy()?'':action('Widen time window','widen'))+'</article>')+'</section>';
}
function offer(){
 const intro=hero(t.offer,'Share a spare seat with your campus community. '+rideCommunity()+'.');
 if(corridorPolicy()&&!hasRoutes())return intro+routesPending;
 const route=defaultQuery();
 const schedule=corridorPolicy()?repeatFields(route.day):'<label>Schedule<select name="weeks"><option value="1">Once</option><option value="4">Repeat for 4 weeks</option></select></label>'+dayFields()+'<small>For repeats, choose weekdays or leave empty for the starting weekday.</small>';
 const vehicle=corridorPolicy()?'<input type="hidden" name="vehicleType" value="Car"><p>Vehicle type · Car</p>':'<label>Vehicle type<select name="vehicleType" required><option>Car</option><option>Bike</option></select></label>';
 const costShare=launch()?'<label>Cost share per passenger (₹)<input name="costShare" type="number" min="0" max="10000" step="1" placeholder="Optional"></label><small>Add your UPI ID in Account to offer a cost share. Passengers pay you directly.</small>':'';
 return '<div class="planner"><form data-op="offer" class="planner-form">'+intro+routeFields(route)+schedule+'<div class="grid vehicle-fields">'+vehicle+'<label>Seats available<input name="capacity" value="2" type="number" min="1" max="4" required></label></div>'+audienceField(defaults().audience||(defaults().women?'Woman':'Any'))+costShare+submit('Publish offer')+'</form>'+corridor(route)+'</div>';
}
function tripStart(b){return Date.parse(b.day+'T00:00:00+05:30')+b.minute*60000}
function pickupLocation(){
 if(!navigator.geolocation)throw Error('This browser cannot verify your pickup location.');
 return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(({coords})=>{
   const {latitude,longitude,accuracy}=coords;
   resolve({latitude,longitude,accuracy});
 },error=>reject(Error(error.code===1?'Allow location access to check in at pickup.':'Your location could not be verified. Move into an open area and try again.')),
 {enableHighAccuracy:true,maximumAge:0,timeout:10000}));
}
function launchPickup(b){
 if(b.mine){
   const saved=boardingCodes.get(b.id);
   const code=saved&&saved.expiresAt>Date.now()?'<p class="boarding-pass" data-code-expiry="'+saved.expiresAt+'">Boarding code <strong class="boarding-code">'+esc(saved.code)+'</strong><br><small>Show this to your passenger at pickup.</small></p>':'';
   return code+action(b.arrived?'Get a new boarding code':'Check in and get boarding code','safety-code',b.id,true);
 }
 if(!b.arrived)return '<p>Awaiting driver check-in</p>';
 return '<form class="boarding-form" data-op="safety-board" data-id="'+b.id+'"><label>Boarding code<input name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label><p class="conditions">Enter the driver’s six-digit code at pickup. Your browser will ask for your location.</p>'+submit('Confirm boarding')+'</form>';
}
function pickupPanel(b){
 if(b.status!=='Accepted')return '';
 if(b.boarded)return '<p>Passenger boarded</p>';
 if(launch())return '<section class="pickup-checkin">'+launchPickup(b)+(b.arrived?'<p>Driver at pickup · Suggested wait: 5 minutes</p><span data-wait="'+(Math.max(b.arrived,tripStart(b))+300000)+'"></span>'+(b.mine?'<div class="actions">'+action('Mark no-show','no-show',b.id)+'</div>':''):'')+'</section>';
 if(prototype){
   if(!b.arrived)return b.mine?action('Simulate arrival','arrive',b.id):'<p>Awaiting the driver’s demo check-in</p>';
   return b.mine?'<p>Demo check-in recorded. The passenger can simulate boarding.</p>':action('Simulate boarding','board',b.id,true);
 }
 if(!b.arrived)return b.mine?action('I’ve arrived at pickup','arrive',b.id):'<p>Awaiting driver arrival</p>';
 const until=Math.max(b.arrived,tripStart(b))+300000;
 return '<p>Driver at pickup · Suggested wait: 5 minutes</p><span data-wait="'+until+'"></span>'+
 (b.mine?'<div class="actions">'+action('Mark no-show','no-show',b.id)+'</div>':action('Confirm I boarded this vehicle','board',b.id,true));
}
function updateWait(){
 for(const label of document.querySelectorAll('[data-wait]')){
   const left=Math.max(0,Math.ceil((Number(label.dataset.wait)-Date.now())/1000));
   label.textContent=left?'Remaining '+Math.floor(left/60)+'m '+left%60+'s':'Suggested wait finished. Booking remains active.';
   const button=label.parentElement.querySelector('[data-cmd="no-show"]');if(button)button.disabled=left>0;
 }
 for(const code of app.querySelectorAll('[data-code-expiry]')){
   if(Number(code.dataset.codeExpiry)<=Date.now()){
     code.textContent='Boarding code expired. Get a new code for your passenger.';
     delete code.dataset.codeExpiry;
   }
 }
}
setInterval(updateWait,1000);
function meetingDetails(b){
 const point=home.meetingPoints.find(p=>p.stop===b.a);
 return '<section class="meeting"><strong>Meet at '+esc(home.stops[b.a])+'</strong><p>'+esc(point?.instruction||'Exact meeting instruction pending.')+'</p>'+
   (home.support&&home.hours?'<p>Campus support · '+esc(home.support)+' · '+esc(home.hours)+'</p>':'')+'</section>';
}
function vehicleDetails(b){
 const photo=launch()&&b.vehiclePhoto==='/vehicle-photo/'+b.id?'<img class="boarding-vehicle" loading="lazy" src="'+b.vehiclePhoto+'" alt="Approved car for this ride">':'';
 return (b.vehicle?'<p>Boarding vehicle · '+esc(b.vehicle)+'</p>':'')+photo;
}
function bookingCost(b){
 if(prototype)return '<p>Demo '+(b.costShare?costShareLabel(b.costShare):'₹0')+'</p>';
 if(!launch())return '<p>'+(pilot?'Free pilot · You pay ₹0':'Demo ₹0 · '+(b.estimate==null?'Reference fare pending':'Booking estimate ₹'+b.estimate))+'</p>';
 if(b.mine||!['Accepted','Completed'].includes(b.status)||!b.costShare||!b.upi)return '<p>'+costShareLabel(b.costShare)+'</p>';
 const params=new URLSearchParams({pa:b.upi,pn:b.other,am:String(b.costShare),cu:'INR'});
 return '<p>'+costShareLabel(b.costShare)+' · <a href="upi://pay?'+esc(params.toString())+'">Open UPI app</a></p>';
}
function emergencyActions(id=''){
 return '<div class="actions emergency"><a class="button-link" href="tel:112" data-cmd="safety-sos-call" data-id="'+id+'">SOS · Call 112 and alert contacts</a>'+action('Alert trusted contacts','safety-sos',id)+'</div>';
}
function tripSafety(b){
 if(!launch()||b.status!=='Accepted')return '';
 const link=sharedTrips.get(b.id);
 const share=link&&link.expiresAt>Date.now()?'<label>Trip link<input data-trip-link readonly value="'+esc(link.url)+'"></label>'+action('Copy link','copy-trip-link',b.id):action('Create trip link','safety-share',b.id);
 return '<details><summary>Share this trip</summary><p>Send a temporary trip link to someone you trust.</p>'+share+'</details>'+emergencyActions(b.id);
}
function bookingCard(b){
 const series=b.requestSeries?action('Accept series','accept-series',b.id):'';
 const buttons=b.status==='Pending'?(b.mine?action('Accept','accept',b.id,true)+series+action('Decline','decline',b.id):action('Withdraw request','withdraw',b.id)):b.status==='Accepted'?action('Cancel booking','cancel',b.id)+(b.mine&&b.boarded?action(prototype?'Simulate completion':'Mark completed after arrival','complete',b.id):''):'';
 const noteLabel=prototype?'Fictional report':'Private message to moderator';
 const report='<details><summary>'+(corridorPolicy()?'Report or block':'Feedback & safety')+'</summary><form data-op="case" data-id="'+b.id+'"><label>'+noteLabel+'<textarea name="note" required maxlength="500"></textarea></label><div class="actions">'+(corridorPolicy()?'':'<button value="feedback">Send feedback</button>')+'<button value="report">Report trip</button></div></form><p>Blocking cancels your active bookings together. You can leave without contacting the other person.</p>'+action('Block member','block',b.id)+'</details>';
 return '<article><div class="row"><h3>'+esc(b.other)+'</h3><span class="chip">'+esc(b.status)+'</span></div>'+schedule(b)+(b.status==='Accepted'?meetingDetails(b):'')+bookingCost(b)+vehicleDetails(b)+pickupPanel(b)+'<div class="actions">'+buttons+'</div>'+tripSafety(b)+report+'</article>';
}
function trips(){
 const upcoming=home.bookings.filter(b=>b.status==='Accepted'&&tripStart(b)+120*60000>Date.now()).sort((a,b)=>tripStart(a)-tripStart(b));
 const offers=home.offers.filter(r=>!r.closed&&tripStart(r)+minutesBetween(r.a,r.b)*60000>Date.now()).sort((a,b)=>tripStart(a)-tripStart(b));
 const first=upcoming[0],offer=offers[0];
 const showBooking=first&&(!offer||tripStart(first)<=tripStart(offer)||first.mine&&first.ride===offer.id);
 return hero(t.trips,'Your offers, seat requests and booking history.')+
 ((first||offer)?'<h2>Next trip</h2>'+(showBooking?bookingCard(first):rideCard(offer,true)):'')+
 '<h2>My offers</h2>'+(home.offers.filter(r=>showBooking||r!==offer).map(r=>rideCard(r,true)).join('')||'<p>No other offers.</p>')+
 '<h2>Bookings</h2>'+(home.bookings.filter(b=>!showBooking||b!==first).map(bookingCard).join('')||'<p>No other bookings.</p>');
}
function account(){
 const u=home.user,d=defaults();
 const commute=corridorPolicy()&&!hasRoutes()?routesPending:'<form class="panel" data-op="commute"><h2>My weekly commute</h2>'+routeFields(defaultQuery(),false)+dayFields(home.commute?.days||[])+'<label>Usual pickup time · IST<input name="time" type="time" required value="'+clock(home.commute?.minute??480)+'"></label>'+submit('Save weekly commute')+'</form>';
 const verification='<section class="panel"><h2>Verification</h2><p>Mailbox access · '+(u.mail?'Confirmed':'Pending')+'<br>Campus affiliation · '+(u.affiliation?'Verified '+esc(u.role):'Pending')+'<br>Adult eligibility · '+(u.adult?'18+ confirmed':'Pending')+'<br>Driver approval · '+esc(u.driver_until||'Not approved')+'<br>Vehicle approval · '+esc(u.vehicle_until||'Not approved')+'</p><p>Ride community · '+esc(rideCommunity())+'</p><form data-op="identity"><label>Gender declaration (optional)<select name="declaration" aria-describedby="declaration-help">'+['Undisclosed','Woman','Man'].map(x=>'<option '+(u.declaration===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label class="tick"><input type="checkbox" name="shareGender" aria-describedby="declaration-help" '+(u.share_declaration?'checked ':'')+(u.declaration==='Undisclosed'?'disabled':'')+'> Share my gender on ride cards</label><p id="declaration-help">Your declaration is used for matching. When you share it, eligible members can see it beside your driver name or as a passenger seat status.</p>'+submit('Save declaration')+'</form>'+
   (corridorPolicy()?'<p>Completed rides: '+home.completedRides+'</p>':'<p>Completed driving trips: '+home.completedTrips+' · First five journeys have zero platform fee.</p>')+(!pilot&&!prototype&&!u.driver_until?action('Submit fictional records for review','onboard'):'')+'</section>';
 const carry=launch()&&home.facultyStudents&&u.role==='Faculty'?'<form class="panel" data-op="student-carry"><h2>Faculty driver preferences</h2><label class="tick"><input name="value" type="checkbox" '+(u.carry_students?'checked':'')+'> Allow student passengers on my rides</label>'+submit('Save passenger access')+'</form>':'';
 const pilotSettings=launch()?'<form class="panel" data-op="upi"><h2>UPI cost sharing</h2><label>UPI ID<input name="address" maxlength="100" spellcheck="false" autocapitalize="none" value="'+esc(u.upi)+'"></label><p>Confirmed passengers can open your UPI ID in their payment app.</p>'+submit('Save UPI ID')+'</form><section class="panel"><form data-op="safety-contacts"><h2>Trusted contacts</h2><p>Add up to three people who agree to receive an SOS email from you.</p>'+[0,1,2].map(i=>'<label>Email '+(i+1)+'<input type="email" name="email" maxlength="254" value="'+esc(safetyContacts[i])+'"></label>').join('')+submit('Save trusted contacts')+'</form>'+emergencyActions()+'</section>':'';
 const privacy=pilot?'<form class="panel" data-op="privacy-request"><h2>Your data</h2><label>Request<select name="kind"><option>Access</option><option>Correction</option><option>Deletion</option></select></label><label>Details (optional)<textarea name="note" maxlength="500"></textarea></label>'+submit('Send private request')+'</form><p><a href="/">Member, driver and vehicle verification</a></p>':'';
 return hero(u.name+' · '+u.role,pilot?'Private pilot · Campus verification records':'Fictional campus member')+commute+verification+carry+pilotSettings+
   '<form data-op="defaults" class="panel"><h2>Future trip defaults</h2>'+genderField(d.gender)+audienceField(d.audience||(d.women?'Woman':'Any'))+submit('Save defaults')+'</form><section class="panel"><h2>In-app notifications</h2>'+(home.notices.map(n=>'<p>'+esc(n.message)+'</p>').join('')||'No updates yet.')+'</section><p>Campus support · '+(home.support&&home.hours?esc(home.support)+' · '+esc(home.hours):(pilot?'Contact not configured':'Unstaffed demo'))+'</p>'+privacy+
   (launch()?'<p><a href="/terms">Terms</a> · <a href="/privacy">Privacy notice</a></p>':'')+(prototype?'':action(pilot?'Sign out':t.switchProfile,'logout'));
}
function stopLocation(id,point){
 const location=cases.stopLocations.find(entry=>entry.stop===id);
 const minutes=point?'<label>Estimated minutes to campus<input type="number" name="minutes" min="1" max="180" value="'+esc(point.minutes||'')+'" required></label>':'';
 return '<details><summary>'+esc(corridorStops[id])+' · '+(location?'Coordinates saved':'Coordinates needed')+'</summary><form data-op="stop-location" data-id="'+id+'"><div class="grid"><label>Latitude<input type="number" name="latitude" min="-90" max="90" step="any" value="'+esc(location?.latitude)+'" required></label><label>Longitude<input type="number" name="longitude" min="-180" max="180" step="any" value="'+esc(location?.longitude)+'" required></label></div>'+minutes+submit('Save verified coordinates')+'</form>'+
   (point&&(point.enabled||location)?action(point.enabled?'Close stop':'Reopen stop','stop-state',id):'')+'</details>';
}
function moderateStops(){
 const corridorField=corridorPolicy()?'':'<label>Corridor (same name for intermediate stops)<input name="corridor" maxlength="60"></label>';
 const entries=launch()?points.map(p=>stopLocation(p.id,p)).join(''):points.map(p=>'<div class="row">'+esc(p.name)+action(p.enabled?'Close stop':'Reopen stop','stop-state',p.id)+'</div>').join('');
 const gates=launch()?'<section class="panel"><h2>Campus gates</h2>'+campusGates.map(id=>stopLocation(id)).join('')+'</section>':'';
 const add=prototype?'':'<form data-op="add-stop"><label>Public landmark<input name="name" required maxlength="80"></label>'+corridorField+'<label>Estimated minutes to campus<input type="number" name="minutes" min="1" max="180" required></label>'+submit('Add pickup point')+'</form>';
 return '<section class="panel"><h2>Public pickup points</h2>'+add+entries+'</section>'+gates;
}
function moderation(){
 const fares=corridorPolicy()?'':'<form class="panel" data-op="fare"><h2>One-way fare reference</h2><p>Enter a checked local fare for this direction. Demo estimates only.</p>'+routeFields(defaultQuery(),false)+'<label>Reference fare (₹)<input type="number" name="baseline" min="5" max="10000" required></label><label>Discount (₹)<input type="number" name="discount" value="5" min="5" max="10" required></label>'+submit('Save fare reference')+cases.fares.map(f=>'<p>'+esc(home.stops[f.a])+' → '+esc(home.stops[f.b])+': ₹'+f.baseline+' − ₹'+f.discount+' = ₹'+(f.baseline-f.discount)+' · Last verified: '+esc(f.verified||'Unknown')+'</p>').join('')+'</form>';
 return hero('Moderator desk','Private case queue and booking controls.')+'<p>Last seven days: '+cases.demand.matched+' of '+cases.demand.searches+' submitted searches found an eligible ride.</p><p>Requests '+cases.summary.requests+' · Completed '+cases.summary.completed+' · No-shows '+cases.summary.absent+' · Cancelled '+cases.summary.cancelled+'</p><section class="panel"><h2>Meeting instructions</h2><form data-op="meeting-point"><label>Stop or gate<select name="id">'+stopOptions([...points.map(p=>p.id),...campusGates],3)+'</select></label><label>Where to stand<input name="instruction" maxlength="180" required></label>'+submit('Save meeting instruction')+'</form></section>'+moderateStops()+fares+
   '<section class="panel">'+action(home.paused?'Resume bookings':'Pause bookings','pause')+'<h2>Members</h2>'+cases.members.map(m=>'<div class="row">'+esc(m.name)+action(m.suspended?'Restore account':'Suspend account','suspend',m.id)+action('Revoke driver approval','revoke-driver',m.id)+action('Revoke vehicle approval','revoke-vehicle',m.id)+'</div>').join('')+'</section><h2>Cases</h2>'+(cases.cases.map(c=>'<article><b>Case '+c.id+' · '+esc(c.kind)+'</b><p>Booking #'+c.booking+' · Member '+c.actor+' regarding '+c.subject+'</p><p>'+esc(c.note)+'</p>'+(c.resolved?'Resolved':(c.kind==='verification'?action('Approve fictional checks','verify',c.id):'')+action(c.kind==='On-trip assistance'?'Confirm safe conclusion':'Resolve case','resolve',c.id))+'</article>').join('')||'<p>Queue is clear.</p>')+'<details><summary>Audit trail</summary>'+cases.audit.map(a=>'<p>'+esc(a.at)+' UTC · Member '+a.actor+' · '+esc(a.action)+' · #'+a.object+'</p>').join('')+'</details>';
}
const navPaths={
 find:'M20 20l-4.2-4.2 M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
 offer:'M5 12h14 M12 5v14',
 trips:'M4 6h16v13H4z M8 6V4h8v2 M8 11h8 M8 15h5',
 account:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21a8 8 0 0 1 16 0',
 cases:'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z'
};
function navButton(k){
 const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+navPaths[k]+'"/></svg>';
 return '<button type="button" data-cmd="nav" data-view="'+k+'" '+(view===k?'class="active" aria-current="page"':'')+'>'+icon+t[k]+'</button>';
}
async function refresh(){
 home=await api('home');setPoints(home.points,launch()?home.configuredGates:demoGates);
 if(pilot&&!sessionStorage.getItem('screen')&&home.bookings.some(b=>b.status==='Accepted'&&tripStart(b)+7200000>Date.now()))view='trips';
 const todayIST=new Date(Date.now()+19800000).toISOString().slice(0,10);
 if(!query){
   const saved=sessionStorage.getItem('find-'+home.user.id);
   query=saved?JSON.parse(saved):defaultQuery();
 }
 if(!campusRoute(query.a,query.b)||query.day<todayIST)query=defaultQuery();
 query.roles=[home.user.role];
 if(corridorPolicy())query.width=15;
 if(!home.user.woman&&query.gender==='Women-only ride')query.gender='Any';
 sessionStorage.setItem('find-'+home.user.id,JSON.stringify(query));
 const canOffer=pilot?home.user.driver_until>=todayIST&&home.user.vehicle_until>=todayIST&&(!launch()||home.user.vehicle_ready):home.user.driver_until;
 const pages=['find',...(canOffer?['offer']:[]),'trips','account',...(home.user.mod?['cases']:[])];if(!pages.includes(view))view='find';
 if(view==='find'){
   matches=hasRoutes()?await api('search',query):[];
   const difference=ride=>Math.abs(ride.minute+minutesBetween(ride.a,query.a)-query.minute);
   matches.sort((a,b)=>difference(a)-difference(b));
 }
 if(view==='cases')cases=await api('cases');
 if(view==='account'&&launch())safetyContacts=(await api('safety-status')).emails;
 sessionStorage.setItem('screen',view);
 document.body.setAttribute('data-signed-in','');
 app.innerHTML='<div class="navrow"><nav aria-label="Main">'+pages.map(navButton).join('')+'</nav><div class="signed-in-account"><small>'+esc(home.user.name)+' · '+esc(home.user.role)+'</small>'+(prototype?action(t.switchProfile,'logout'):'')+'</div></div>'+(home.paused?'<p class="banner">New bookings paused. You can still view and cancel trips.</p>':'')+({find,offer,trips,account,cases:moderation}[view])();updateWait();
}
async function work(fn){
 if(busy)return;busy=true;msg('Loading…');try{const result=await fn();msg(result||'')}catch(e){msg(navigator.onLine?e.message:'Offline. Reconnect and refresh.')}finally{busy=false}
}
const womenOnlyUpdate='Find matching rides to apply your women-only preference.';
function womenOnlyChanged(){
 return (app.querySelector('[name="womenOnly"]')?.checked??false)!==(query.gender==='Women-only ride');
}
async function sendSos(id){
 if(sosSending)return;
 sosSending=true;
 msg('Sending SOS email…');
 try{
   const {sent,failed}=await api('safety-sos',id?{id}:{},{keepalive:true});
   msg(sent||failed?'SOS emails sent: '+sent+(failed?' · Failed: '+failed:'')+'.':'Add trusted contacts in Account to send SOS email.');
 }catch(error){msg(error.message)}finally{sosSending=false}
}
app.addEventListener('click',e=>{
 const btn=e.target.closest('[data-cmd]');if(!btn)return;
 const cmd=btn.dataset.cmd,id=Number(btn.dataset.id);
 if(cmd==='safety-sos'||cmd==='safety-sos-call'){void sendSos(id);return}
 if(cmd==='swap'){
   const form=btn.closest('form'),a=form.elements.a,b=form.elements.b;
   const previous=Number(a.value),next=Number(b.value);
   a.innerHTML=stopOptions(campusGates.includes(next)?availableGates:publicStops,next);
   form.dataset.changed='true';b.innerHTML=stopOptions(campusGates.includes(previous)?availableGates:publicStops,previous);markRoute(form);return;
 }
 if(cmd==='point'){
   const form=btn.closest('.planner').querySelector('form');
   const target=campusGates.includes(Number(form.elements.a.value))===campusGates.includes(id)?form.elements.a:form.elements.b;
   form.dataset.changed='true';target.value=String(id);markRoute(form);msg(target.closest('label').querySelector('span').textContent+' · '+corridorStops[id]);return;
 }
 work(async()=>{
   if(cmd==='safety-code'){
     boardingCodes.set(id,await api(cmd,{id,...await pickupLocation()}));
     await refresh();return 'Boarding code ready.';
   }
   if(cmd==='safety-share'){
     const link=await api(cmd,{id});
     const url=new URL(link.url,location.href);
     if(!['http:','https:'].includes(url.protocol)||!url.pathname.startsWith('/share/'))throw Error('Trip link unavailable.');
     sharedTrips.set(id,{...link,url:url.href});
     await refresh();
     const field=app.querySelector('[data-cmd="copy-trip-link"][data-id="'+id+'"]')?.parentElement;
     if(field){field.open=true;field.querySelector('[data-trip-link]').focus()}
     return 'Trip link ready to copy.';
   }
   if(cmd==='copy-trip-link'){
     const field=btn.parentElement.querySelector('[data-trip-link]');
     if(sharedTrips.get(id).expiresAt<=Date.now()){
       sharedTrips.delete(id);await refresh();return 'This link expired. Create a new trip link.';
     }
     try{await navigator.clipboard.writeText(field.value);return 'Trip link copied.'}
     catch{field.focus();field.select();return 'Copy the selected trip link.'}
   }
   if(cmd==='widen'){query={...query,width:Math.min(240,query.width+30)};await refresh();return 'Time window: ±'+query.width+' minutes.'}
   if(cmd==='login'){
     const planner=app.querySelector('form[data-op="guest"]');
     if(planner){
       if(!planner.reportValidity())return;
       const fields=planner.elements;
       if(fields.a.value===fields.b.value)throw Error('Choose two different stops.');
       if(guestRoute||planner.dataset.changed)guestRoute={a:Number(fields.a.value),b:Number(fields.b.value),day:fields.day.value,minute:mins(fields.time.value)};
     }
     await api(cmd,{id});view='find';query=null;if(guestRoute){home=await api('home');query={...defaultQuery(),...guestRoute};guestRoute=null}window.scrollTo(0,0)}
   else if(cmd==='logout'){await api(cmd);sessionStorage.removeItem('screen');boardingCodes.clear();sharedTrips.clear();safetyContacts=[];home=null;query=null;guestRoute=null;await chooser();window.scrollTo(0,0);return}
   else if(cmd==='nav'){view=btn.dataset.view;window.scrollTo(0,0)}
   else if(cmd==='request'){
     if(womenOnlyChanged())throw Error(womenOnlyUpdate);
     try{await api(cmd,{...query,id})}catch(error){if(home)await refresh().catch(()=>{});throw error}
     view='trips';
   }
   else{
     if(['close','cancel','block','suspend','revoke-driver','revoke-vehicle','no-show','stop-state'].includes(cmd)&&!confirm(btn.textContent+'?'))return;
     const value=cmd==='stop-state'?!points.find(p=>p.id===id).enabled:cmd==='pause'?!home.paused:cmd==='suspend'?!cases.members.find(m=>m.id===id).suspended:undefined;
     await api(cmd,{id,value,safeConclusion:cmd==='resolve'&&cases?.cases.find(c=>c.id===id)?.kind==='On-trip assistance'&&confirm('Have you contacted the participants and confirmed a safe conclusion?')});
   }
   await refresh();return ['nav','login'].includes(cmd)?'':'Updated.';
 });
});
app.addEventListener('change',e=>{
 const field=e.target,form=field.closest('form');
 if(!form)return;
 form.dataset.changed='true';
 if(field.name==='a'||field.name==='b')markRoute(form);
 if(field.name==='womenOnly'){
   form.elements.gender.disabled=field.checked;
   const changed=womenOnlyChanged();
   for(const button of app.querySelectorAll('[data-cmd="request"],[data-cmd="widen"],[data-op="recurring-request"] button'))button.disabled=changed;
   if(changed||status.textContent===womenOnlyUpdate)msg(changed?womenOnlyUpdate:'');
 }
 if(field.name==='declaration'){
   const share=form.elements.shareGender;
   share.disabled=field.value==='Undisclosed';
   if(share.disabled)share.checked=false;
 }
 if(field.name==='vehicleType'){
   const capacity=form.elements.capacity,isBike=field.value==='Bike';
   capacity.max=isBike?'1':'4';
   if(isBike)capacity.value='1';
 }
 if(field.name==='repeat'){
   const recurring=field.value!=='once',selected=field.value==='selected';
   form.elements.weeks.disabled=!recurring;
   form.elements.weeks.parentElement.hidden=!recurring;
   const days=form.querySelector('fieldset');
   days.disabled=!selected;days.hidden=!selected;
 }
 if(field.name==='days')form.dataset.daysChanged='true';
 if(field.name==='day'&&corridorPolicy()&&form.dataset.op==='offer'&&!form.dataset.daysChanged){
   const day=new Date(field.value+'T00:00:00Z').getUTCDay();
   for(const checkbox of form.querySelectorAll('[name="days"]'))checkbox.checked=Number(checkbox.value)===day;
 }
});
setInterval(async()=>{
 if(view!=='trips'||!home||busy||document.hidden||app.querySelector('details[open]'))return;
 const owner=home.user.id,previous=home;
 try{
   const next=await api('home');
   if(busy||view!=='trips'||home!==previous||next.user.id!==owner||JSON.stringify(next.bookings)===JSON.stringify(previous.bookings))return;
   await refresh();
 }catch{/* The next refresh retries after connectivity returns. */}
},10000);
app.addEventListener('submit',e=>{
 e.preventDefault();const form=e.target,f=new FormData(form),op=form.dataset.op;
 work(async()=>{
  const v=Object.fromEntries(f);v.id=Number(form.dataset.id||f.get('id')||0);
  for(const name of ['a','b','width','capacity','baseline','discount','weeks','minutes','latitude','longitude','costShare'])if(name in v)v[name]=Number(v[name]);
  if(op==='commute'||(op==='offer'&&v.weeks>1&&f.has('days')))v.days=f.getAll('days').map(Number);
  if(v.time)v.minute=mins(v.time);
  v.gender=f.has('womenOnly')?'Women-only ride':v.gender||'Any';
  delete v.womenOnly;
  if(op==='identity')v.shareGender=f.has('shareGender');
  if(op==='student-carry')v.value=f.has('value');
  if(op==='safety-contacts')v.emails=f.getAll('email').map(email=>email.trim()).filter(Boolean);
  if(op==='safety-board')Object.assign(v,await pickupLocation());
  if(v.repeat==='daily')v.days=weekdays.map((_,index)=>index);
  if(v.repeat==='selected'){
    v.days=f.getAll('days').map(Number);
    if(!v.days.length)throw Error('Choose at least one weekday.');
  }
  if(op==='recurring-request'){
    if(womenOnlyChanged())throw Error(womenOnlyUpdate);
    const weekday=new Date(form.dataset.day+'T00:00:00Z').getUTCDay();
    if(!v.days.includes(weekday))throw Error('Include '+weekdays[weekday]+' to keep the selected ride in your request.');
    await api('request',{...query,id:v.id,weeks:v.weeks,days:v.days});
    view='trips';await refresh();return 'Recurring seat requests sent.';
  }
  if(op==='guest'){
    if(v.a===v.b)throw Error('Choose two different stops.');
    guestRoute={a:v.a,b:v.b,day:v.day,minute:v.minute};
    const first=app.querySelector('[data-cmd="login"]');first.focus();
    document.querySelector('#profiles').scrollIntoView({block:'center'});
    return 'Choose a demo profile to see eligible rides.';
  }
  if(op==='search'){v.roles=[home.user.role];if(corridorPolicy())v.width=15;await api('search',{...v,submitted:true});query=v}
  else{await api(op==='case'?e.submitter.value:op,v);if(op==='offer')view='trips';if(op==='defaults'||op==='commute'){query=null;sessionStorage.removeItem('find-'+home.user.id)}}
  await refresh();return op==='search'?'Search updated.':'Saved.';
 });
});
window.addEventListener('offline',()=>msg(prototype?'Offline. Demo rides are saved on this device.':'Offline. Reconnect and refresh.'));
view=sessionStorage.getItem('screen')||'find';
(async()=>{try{await refresh()}catch(e){if(home||!document.querySelector('[data-cmd="login"]'))msg(e.message)}})();
