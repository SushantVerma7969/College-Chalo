const el=id=>document.getElementById(id);
async function api(op,body={}){
  const response=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();
  if(response.status===401){el('member').hidden=true;el('signin').hidden=false;return null}
  if(!response.ok)throw Error(result.error);
  return result;
}
function bind(id,event,handler){
  el(id).addEventListener(event,async e=>{
    e.preventDefault();
    try{el('status').textContent='';await handler()}catch(error){el('status').textContent=error.message}
  });
}
async function load(){
  const state=await api('pilot-status');
  if(!state)return;
  el('member').hidden=false;el('signin').hidden=true;
  el('mail').textContent='Verified mailbox · '+state.email;
  el('role').textContent=state.approved?'Approved · '+state.role:
    state.latest?state.latest.status+' · '+state.latest.role:'Choose your role for review.';
  el('requestRole').hidden=state.approved||state.latest?.status==='Pending';
  el('rides').hidden=!state.approved;
  el('driving').hidden=!state.approved;
  if(state.approved)renderChecks(state.driving);
  el('review').hidden=!state.reviewer;
  if(!state.reviewer)return;
  const drivingQueue=await api('pilot-driving-queue');
  if(!drivingQueue)return;
  renderDrivingQueue(drivingQueue);
  const queue=await api('pilot-queue');
  if(!queue)return;
  el('queue').replaceChildren();
  if(!queue.length)el('queue').textContent='No pending requests.';
  for(const request of queue){
    const item=document.createElement('article'),title=document.createElement('h3');
    item.className='pilot-review-card';
    title.textContent=request.email+' · '+request.role;item.append(title);
    const label=document.createElement('label'),adult=document.createElement('input');
    label.className='tick';adult.type='checkbox';label.append(adult,'I confirmed the requested role and age 18+');item.append(label);
    const display=input('Confirmed display name','text');display.control.maxLength=50;item.append(display.label);
    const actions=element('div');actions.className='pilot-review-actions';
    for(const decision of ['Approved','Rejected']){
      const button=document.createElement('button');button.textContent=decision==='Approved'?'Approve':'Reject';
      if(decision==='Approved')button.className='primary';
      button.onclick=async()=>{
        try{await api('pilot-decide',{id:request.id,decision,adultConfirmed:adult.checked,displayName:display.control.value});await load();el('status').textContent='Decision recorded.'}
        catch(error){el('status').textContent=error.message}
      };
      actions.append(button);
    }
    item.append(actions);
    el('queue').append(item);
  }
}
bind('send','submit',async()=>{
  const fields=el('send').elements;
  await api('pilot-send',{email:fields.email.value,adultConfirmed:fields.adultConfirmed.checked});
  el('redeem').hidden=false;el('status').textContent='Check your mailbox. Your code expires in 10 minutes.';
});
bind('redeem','submit',async()=>{
  await api('pilot-redeem',{email:el('send').elements.email.value,code:el('redeem').elements.code.value});
  el('redeem').reset();await load();
});
bind('requestRole','submit',async()=>{await api('pilot-request-role',{role:el('requestRole').elements.role.value});await load()});
bind('refresh','click',load);
bind('logout','click',async()=>{await api('logout');location.replace('/')});
load().catch(error=>el('status').textContent=error.message);

function element(tag,text){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  return node;
}
function input(labelText,type){
  const label=element('label',labelText),control=element('input');
  control.type=type;label.append(control);
  return {label,control};
}
function submitAction(form,operation){
  form.onsubmit=async event=>{
    event.preventDefault();
    try{
      const result=await operation(event.submitter);
      if(result){await load();el('status').textContent='Saved.'}
    }catch(error){el('status').textContent=error.message}
  };
}
async function jpeg(file){
  if(!file)return undefined;
  if(file.type!=='image/jpeg')throw Error('Choose a JPEG car photo.');
  const image=await createImageBitmap(file);
  try{
    const scale=Math.min(1,800/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [0.82,0.64,0.5]){
      const photo=canvas.toDataURL('image/jpeg',quality);
      if(photo.length<=23+4*Math.ceil((200*1024)/3))return photo;
    }
    throw Error('Choose a smaller JPEG car photo.');
  }finally{image.close()}
}
function renderChecks(driving){
  const container=el('checks');container.replaceChildren();
  for(const check of driving.checks){
    const form=element('form');form.className='panel pilot-review-card';
    form.append(element('h3',check.kind+' approval'));
    if(check.validUntil){
      const active=check.validUntil>=driving.today;
      form.append(element('p',(active?'Approved through ':'Expired on ')+check.validUntil));
    }
    if(check.latest){
      form.append(element('p','Latest request · '+check.latest.status+(check.latest.reviewed_at?' · '+check.latest.reviewed_at+' UTC':'')));
    }else if(!check.validUntil)form.append(element('p','No request yet.'));
    form.append(element('p',check.instructions||'Awaiting evidence instructions from the pilot operator.'));
    if(check.kind==='Vehicle'&&driving.vehicle)form.append(element('p','Selected vehicle · '+driving.vehicle));
    const vehicle=input(driving.launch?'Car registration number':'Vehicle boarding identifier','text');
    const photo=input('Car photo','file');
    if(check.instructions&&(check.kind==='Vehicle'||check.latest?.status!=='Pending')){
      if(check.kind==='Vehicle'){
        vehicle.control.maxLength=driving.launch?20:80;vehicle.control.required=true;vehicle.control.value=driving.vehicle||'';
        form.append(vehicle.label);
        if(driving.launch){
          photo.control.accept='image/jpeg';
          photo.control.required=!driving.hasPhoto;
          vehicle.control.addEventListener('input',()=>{
            photo.control.required=!driving.hasPhoto||vehicle.control.value.trim().toUpperCase()!==driving.vehicle;
          });
          form.append(photo.label,element('p','Use a JPEG of the car with its registration number visible. You can renew the same approved car without uploading a new photo.'));
        }else form.append(element('p','Use an identifier the passenger can recognize. Changing vehicles requires a new review.'));
      }
      const request=element('button','Request '+check.kind.toLowerCase()+' review');request.className='primary';
      form.append(request);
      submitAction(form,async()=>api('pilot-request-driving',{kind:check.kind,vehicle:vehicle.control.value,photo:await jpeg(photo.control.files[0])}));
    }
    container.append(form);
  }
}
function renderDrivingQueue(rows){
  const container=el('drivingQueue');container.replaceChildren();
  if(!rows.length)container.textContent='No pending driving checks.';
  for(const row of rows){
    const form=element('form');form.className='panel pilot-review-card';
    form.append(element('h3',row.kind+' · '+row.email));
    if(row.vehicle)form.append(element('p','Vehicle · '+row.vehicle));
    form.append(element('p',row.instructions));
    const evidence=row.kind==='Driver'?'I checked the driving licence and eligibility':'I checked the vehicle papers and matched the registration number and car photo';
    const verified=input(evidence,'checkbox'),expiry=input('Approval valid through (IST)','date');
    verified.label.className='tick';
    verified.control.required=true;expiry.control.required=true;
    const approve=element('button','Approve '+row.kind.toLowerCase()),reject=element('button','Reject '+row.kind.toLowerCase());
    approve.className='primary';
    if(row.hasPhoto){
      const viewPhoto=element('button','View submitted car photo'),image=element('img');
      viewPhoto.type='button';image.alt='Submitted car and registration number';image.width=240;image.hidden=true;
      image.className='pilot-review-photo';
      approve.disabled=true;verified.control.disabled=true;
      viewPhoto.onclick=async()=>{
        try{
          const result=await api('pilot-driving-photo',{id:row.id});
          if(!result)return;
          image.src=result.photo;
          await image.decode();
          image.hidden=false;viewPhoto.hidden=true;verified.control.disabled=false;approve.disabled=false;
        }catch(error){el('status').textContent=error.message}
      };
      form.append(viewPhoto,image);
    }
    const actions=element('div');actions.className='pilot-review-actions';actions.append(approve,reject);
    reject.formNoValidate=true;form.append(verified.label,expiry.label,actions);
    submitAction(form,button=>api('pilot-decide-driving',{id:row.id,decision:button===approve?'Approved':'Rejected',
      confirmed:verified.control.checked,expires:expiry.control.value}));
    container.append(form);
  }
}
