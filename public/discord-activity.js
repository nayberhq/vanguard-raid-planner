// Runs only inside a Discord activity. A normal browser visit keeps the #grima= link flow.
(function(){
 const params=new URLSearchParams(location.search);
 if(!params.get('frame_id')||!params.get('instance_id'))return;
 const clientId=(location.hostname.split('.')[0]||'');
 if(!/^\d{17,20}$/.test(clientId)||!location.hostname.endsWith('.discordsays.com')){
  if(typeof toast==='function')toast('This planner build is not being served as a Discord activity.');
  return;
 }
 const HANDSHAKE=0,FRAME=1;
 const source=window.parent.opener||window.parent;
 const origin=document.referrer?new URL(document.referrer).origin:'*';
 const pending=new Map();
 let readyWait;
 const ready=new Promise(resolve=>{readyWait=resolve});
 function send(payload){
  const nonce=crypto.randomUUID();
  source.postMessage([FRAME,{...payload,nonce}],origin);
  return new Promise((resolve,reject)=>pending.set(nonce,{resolve,reject}));
 }
 window.addEventListener('message',event=>{
  if(event.source!==source||!Array.isArray(event.data))return;
  const [opcode,data]=event.data;
  if(opcode!==FRAME||!data)return;
  if(data.cmd==='DISPATCH'&&data.evt==='READY'){readyWait();return}
  const waiter=data.nonce&&pending.get(data.nonce);
  if(!waiter)return;
  pending.delete(data.nonce);
  if(data.evt==='ERROR')waiter.reject(Error((data.data&&data.data.message)||'Discord rejected the activity command.'));
  else waiter.resolve(data.data||{});
 });
 source.postMessage([HANDSHAKE,{v:1,encoding:'json',client_id:clientId,frame_id:params.get('frame_id')}],origin);
 let token='',revision=0;
 async function api(path,options){
  const response=await fetch(path,{...options,headers:{'Content-Type':'application/json','Authorization':token?('Bearer '+token):'',...(options&&options.headers)}});
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(body.error||'Grima could not complete that request.');
  return body;
 }
 async function chooseRaid(){
  const listed=await api('/api/raids');
  const raids=listed.raids||[];
  const dialog=document.createElement('dialog');
  dialog.innerHTML='<h2>Scheduled raids</h2><p class="muted">Choose a raid from this server’s calendar.</p><label class="field"><span>Raid</span><select id="activityraid"></select></label><p class="rosteractions"><button class="primary" id="activityload" type="button">Load signups</button></p><p id="activitystatus" role="status"></p>';
  document.body.append(dialog);
  const select=dialog.querySelector('#activityraid');
  if(!raids.length){
   select.hidden=true;
   dialog.querySelector('#activitystatus').textContent='No scheduled raids are ready to plan.';
   dialog.querySelector('#activityload').disabled=true;
  }
  for(const raid of raids){
   const option=document.createElement('option');
   option.value=String(raid.raid_id);
   option.textContent=(raid.name||'Raid')+(raid.tier?' '+raid.tier:'');
   select.append(option);
  }
  dialog.querySelector('#activityload').onclick=async()=>{
   const status=dialog.querySelector('#activitystatus');
   try{
    const loaded=await api('/api/raids/'+select.value);
    revision=loaded.revision||0;
    loadGrimaData(loaded.session);
    status.textContent='Signups loaded.';
    dialog.close();
   }catch(e){status.textContent=e.message}
  };
  dialog.showModal();
 }
 async function publish(){
  try{
   const saved=await api('/api/raids/'+grimaEventId+'/plan',{method:'POST',body:JSON.stringify({expected_revision:revision,session:grimaReturnPlan()})});
   revision=saved.revision;
   toast('Published roster revision '+saved.revision+'.');
  }catch(e){toast(e.message)}
 }
 (async()=>{
  try{
   await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Discord did not open the activity.')),8000))]);
   const authorized=await send({cmd:'AUTHORIZE',args:{client_id:clientId,response_type:'code',state:'',prompt:'none',scope:['identify']}});
   const signed=await api('/api/session',{method:'POST',body:JSON.stringify({code:authorized.code,instance_id:params.get('instance_id')})});
   token=signed.token;
   const button=document.getElementById('grimareturnbutton');
   if(button){button.textContent='Publish to Grima';button.onclick=publish}
   await chooseRaid();
  }catch(e){if(typeof toast==='function')toast(e.message)}
 })();
})();
