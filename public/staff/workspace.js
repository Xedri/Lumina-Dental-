const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const services = ["Preventive care","Cosmetic dentistry","Orthodontics","Restorative care","Children’s dentistry","Dental consultation"];
const days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const actions = {pending:["approved","declined","rescheduled","cancelled"],approved:["completed","rescheduled","cancelled"],rescheduled:["approved","declined","rescheduled","cancelled"]};
const titles = {team:"Dental team",schedule:"Daily schedule",appointments:"Appointments",notifications:"Notifications"};
let notifications=[], notificationMode="preview";
let token = "", current = "team", generation = 0, team = [], appointments = [], stats = {}, schedule, editing;
const filters = {query:"",status:"",date:new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Manila"}).format(new Date())};
const opt = (v,t,selected) => `<option value="${esc(v)}" ${v===selected?"selected":""}>${esc(t)}</option>`;
const badge = s => `<span class="badge">${esc(s)}</span>`;
const metric = (n,label) => `<div class="metric"><strong>${esc(n)}</strong><span>${label}</span></div>`;
const empty = msg => `<p class="panel">${esc(msg)}</p>`;
function avatar(dentist) {
  const words = dentist.full_name.replace(/^Dr\.?\s+/i, "").trim().split(/\s+/);
  const initials = words.filter((_, i) => i === 0 || i === words.length - 1).map(word => word[0]).join("");
  const path = (dentist.image_url || "").trim();
  const allowed = /^(https:\/\/|\/(?!\/))/i.test(path);
  const photo = allowed ? `<img src="${esc(path)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "";
  return `<span class="avatar" aria-hidden="true">${esc(initials)}${photo}</span>`;
}
$("results").addEventListener("error", event => {
  if (event.target.matches(".avatar img")) event.target.remove();
}, true);
const field = (title,name,value="",type="text",attrs="") => `<label>${title}<input type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
async function api(path, options={}) {
  const key = token;
  const res = await fetch("/api/admin/"+path,{...options,cache:"no-store",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"}});
  if (res.status===401 && token===key) signOut();
  const data = await res.json().catch(()=>({error:"The dashboard needs the running Cloudflare Worker."}));
  if (!res.ok || !data.success) throw Error(data.error || "Request failed. Please retry.");
  return data;
}
function signOut() {
  generation++; token=""; team=[]; appointments=[]; schedule=null; stats={}; editing=null;
  $("editor").close(); $("fields").replaceChildren(); $("tools").replaceChildren(); $("results").replaceChildren();
  $("workspace").hidden=true; $("logout").hidden=true; $("login").hidden=false; $("notice").textContent="";
  $("token").value=""; $("token").focus(); filters.query=""; filters.status="";
}
$("logout").onclick=signOut;
$("signin").onsubmit=async e=>{
  e.preventDefault(); const button=e.submitter; button.disabled=true; token=$("token").value.trim();
  try { await api("session"); $("token").value=""; $("login").hidden=true; $("workspace").hidden=false; $("logout").hidden=false; await load("team"); }
  catch(err){signOut(); $("notice").textContent=err.message;}
  finally{button.disabled=false;}
};
async function load(tab=current) {
  const seq=++generation; current=tab; $("title").textContent=titles[tab]; $("notice").textContent="";
  document.querySelectorAll("[data-tab]").forEach(b=>b.setAttribute("aria-current",b.dataset.tab===tab?"page":"false"));
  $("tools").replaceChildren(); $("results").innerHTML=empty("Loading…");
  try {
    if(tab==="notifications"){
      const data=await api("notifications");if(seq!==generation)return;
      notifications=data.notifications;notificationMode=data.mode;
    } else if(tab==="schedule"){
      const data=await api("schedule?date="+encodeURIComponent(filters.date)); if(seq!==generation)return; schedule=data;
    } else {
      const [directory,list,counts]=await Promise.all([api("dentists"),tab==="appointments"?api("appointments"):null,tab==="appointments"?api("stats"):null]);
      if(seq!==generation)return; team=directory.dentists; appointments=list?.appointments||[]; stats=counts?.stats||{};
    }
    renderTools(); render();
  } catch(err){if(seq===generation){$("results").innerHTML=empty(err.message); if(tab==="schedule")renderTools();}}
}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>load(b.dataset.tab));
$("refresh").onclick=()=>load();
function renderTools(){
  if(current==="notifications"){
    $("tools").innerHTML='<div class="bar"><p>Mode: '+esc(notificationMode)+' · Latest 100 queued messages</p><button id="process-notifications" class="primary">Process due messages</button></div>';
    $("process-notifications").onclick=async e=>{const button=e.currentTarget;button.disabled=true;try{await api("notifications",{method:"POST"});if(current==="notifications"&&token)await load("notifications");}catch(err){$("notice").textContent=err.message;}finally{button.disabled=false;}};
    return;
  }
  let controls;
  if(current==="schedule")controls=field("Clinic date · Manila","date",filters.date,"date",'id="date" required');
  else controls=field(current==="team"?"Find a dentist":"Find a patient or dentist","query",filters.query,"search",'id="query"')+
    (current==="team"?'<button class="primary" id="add">Add dentist</button>':`<label>Status<select id="status">${["","pending","approved","rescheduled","completed","declined","cancelled"].map(s=>opt(s,s||"All statuses",filters.status)).join("")}</select></label>`);
  $("tools").innerHTML='<div class="bar">'+controls+'</div>';
  if($("query"))$("query").oninput=e=>{filters.query=e.target.value;render();};
  if($("status"))$("status").onchange=e=>{filters.status=e.target.value;render();};
  if($("date"))$("date").onchange=e=>{if(e.target.value){filters.date=e.target.value;load();}};
  if($("add"))$("add").onclick=()=>dentistEditor();
}
function render(){
  if(current==="notifications"){
    $("results").innerHTML=notifications.length?'<div class="cards">'+notifications.map(n=>'<article class="card">'+badge(n.state)+'<h3>'+esc(n.subject)+'</h3><small>'+esc(n.preferred_date+' · '+n.preferred_time+' · Manila')+'</small><small>Attempts: '+esc(n.attempts)+'</small>'+(n.last_error?'<p>'+esc(n.last_error)+'</p>':'')+'<details><summary>Message preview</summary><p class="notification-text">'+esc(n.text).replaceAll("\n","<br>")+'</p></details></article>').join("")+'</div>':empty("No notifications yet. Submit a fictional appointment to create one.");
    return;
  }
  const q=filters.query.trim().toLowerCase();
  let summary="", cards=[];
  if(current==="team"){
    const people=team.filter(d=>d.id!=="dentist-legacy");
    summary=metric(people.length,"Dentists")+metric(people.filter(d=>d.is_active).length,"Active")+metric(new Set(people.filter(d=>d.is_active).flatMap(d=>d.services)).size,"Services covered");
    cards=people.filter(d=>(d.full_name+" "+d.specialty).toLowerCase().includes(q)).map(d=>`<article class="card">${badge(d.is_active?"Active":"Inactive")}<div class="person">${avatar(d)}<div><h3>${esc(d.full_name)}</h3><small>${esc(d.specialty)}</small></div></div><p>${esc(d.services.join(" · ") || "No services assigned")}</p><small>${d.schedules.filter(s=>s.is_available).length} working days per week</small><button data-edit="${esc(d.id)}">Edit profile</button></article>`);
  }else if(current==="appointments"){
    summary=metric(stats.total,"All requests")+metric(stats.pending,"Pending review")+metric(stats.approved,"Approved");
    cards=appointments.filter(a=>(!filters.status||a.status===filters.status)&&(a.full_name+" "+a.dentist_name+" "+a.service).toLowerCase().includes(q)).map(a=>`<article class="card">${badge(a.status)}<h3>${esc(a.full_name)}</h3><p>${esc(a.service)} · ${esc(a.dentist_name)}</p><strong>${esc(a.preferred_date)} · ${esc(a.preferred_time)}</strong><small>${esc(a.email)}</small>${actions[a.status]?'<button data-appt="'+esc(a.id)+'">Manage request</button>':""}</article>`);
  }else{
    const groups=new Map(schedule.dentists.map(d=>[d.id,d]));
    for(const a of schedule.appointments)if(!groups.has(a.dentist_id))groups.set(a.dentist_id,{id:a.dentist_id,full_name:"Unassigned"});
    cards=[...groups.values()].map(d=>{
      const rows=schedule.appointments.filter(a=>a.dentist_id===d.id);
      if(d.id==="dentist-legacy"&&!rows.length)return "";
      const shift=schedule.schedules.find(s=>s.dentist_id===d.id), block=schedule.unavailable_dates.find(s=>s.dentist_id===d.id);
      const label=block?"Blocked"+(block.reason?" · "+block.reason:""):!d.is_active?"Inactive":shift?shift.start_time+" – "+shift.end_time:"Off duty";
      return `<article class="card"><h3>${esc(d.full_name)}</h3>${badge(label)}${shift?.break_start?'<small>Break '+esc(shift.break_start)+' – '+esc(shift.break_end)+'</small>':''}${rows.map(a=>`<p><strong>${esc(a.preferred_time)}</strong> · ${esc(a.full_name)}<br><small>${esc(a.service)} · ${esc(a.status)}</small></p>`).join("")||"<small>No requests for this day.</small>"}</article>`;
    }).filter(Boolean);
  }
  $("results").innerHTML=(summary?'<div class="metrics">'+summary+'</div>':"")+(current==="appointments"?"<p>Latest 500 requests · Manila time</p>":"")+(cards.length?'<div class="cards">'+cards.join("")+'</div>':empty("No matching records."));
}
$("results").onclick=e=>{
  const b=e.target.closest("button");if(b?.dataset.edit)dentistEditor(team.find(d=>d.id===b.dataset.edit));
  if(b?.dataset.appt)appointmentEditor(appointments.find(a=>a.id===b.dataset.appt));
};
function openEditor(title,html){
  $("dialogtitle").textContent=title; $("fields").innerHTML=html; $("error").textContent=""; $("editor").showModal();
}
$("editor").setAttribute("aria-labelledby","dialogtitle");
$("close").onclick=$("cancel").onclick=()=>$("editor").close();
function blockedRow(b={}){
  return `<div class="blockrow">${field("Blocked date","blocked",b.unavailable_date,"date","required")}${field("Reason","reason",b.reason,"text",'maxlength="240"')}<button type="button" data-remove>Remove</button></div>`;
}
function dentistEditor(d={services:[],schedules:[],unavailable_dates:[],is_active:1}){
  editing={kind:"dentist",data:d};
  openEditor(d.id?"Edit dentist":"Add dentist",
    '<div class="pair">'+field("Full name","full_name",d.full_name,"text",'required maxlength="120"')+field("Specialty","specialty",d.specialty,"text",'required maxlength="120"')+'</div>'+
    `<label>Profile description<textarea name="description" maxlength="1500">${esc(d.description)}</textarea></label>`+
    field("Profile image URL or local path","image_url",d.image_url,"text",'maxlength="1024"')+
    `<label class="check"><input type="checkbox" name="active" ${d.is_active?"checked":""}>Active for booking</label>
    <fieldset><legend>Services</legend><div class="checks">${services.map(s=>`<label class="check"><input type="checkbox" name="service" value="${esc(s)}" ${d.services.includes(s)?"checked":""}>${esc(s)}</label>`).join("")}</div></fieldset>
    <fieldset><legend>Weekly hours · Manila</legend>${days.map((day,i)=>{
      const s=d.schedules.find(s=>s.day_of_week===i);
      return `<div><label class="check"><input type="checkbox" data-day="${i}" ${s?.is_available?"checked":""}>${day}</label><div class="shift" ${s?.is_available?"":"hidden"}>${field("Start","start",s?.start_time||"09:00","time")}${field("End","end",s?.end_time||"18:00","time")}${field("Break start","bs",s?.break_start,"time")}${field("Break end","be",s?.break_end,"time")}</div></div>`;
    }).join("")}</fieldset><fieldset><legend>Blocked dates</legend><div id="blocks">${d.unavailable_dates.map(blockedRow).join("")}</div><button type="button" id="block">Add blocked date</button></fieldset>`);
  $("block").onclick=()=>$("blocks").insertAdjacentHTML("beforeend",blockedRow());
}
$("fields").onclick=e=>{if(e.target.hasAttribute("data-remove"))e.target.closest(".blockrow").remove();};
$("fields").onchange=e=>{if(e.target.hasAttribute("data-day"))e.target.closest("label").nextElementSibling.hidden=!e.target.checked;};
function appointmentEditor(a){
  editing={kind:"appointment",data:a};
  openEditor("Manage request",`<p>${esc(a.full_name)} · ${esc(a.service)}<br>${esc(a.preferred_date)} at ${esc(a.preferred_time)} · ${esc(a.dentist_name)}</p>
    <label>Change status<select id="next" name="status" required><option value="">Choose an action</option>${actions[a.status].map(s=>opt(s,s,"")).join("")}</select></label>
    <div id="assignment" hidden><label>Dentist<select name="dentist_id"><option value="">Select a dentist</option>${team.filter(d=>d.is_active&&d.id!=="dentist-legacy"&&d.services.includes(a.service)).map(d=>opt(d.id,d.full_name,a.dentist_id)).join("")}</select></label></div>
    <div class="pair" id="slot" hidden>${field("Appointment date","preferred_date",a.preferred_date,"date")}<label>Start time<select name="preferred_time">${Array.from({length:23},(_,i)=>String(i).padStart(2,"0")+":00").map(t=>opt(t,t,a.preferred_time)).join("")}</select></label></div>`);
  $("next").onchange=e=>{const s=e.target.value;$("slot").hidden=s!=="rescheduled";$("assignment").hidden=!["approved","rescheduled"].includes(s);};
}
$("editform").onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.target),d=editing.data;let path,method,body;
  if(editing.kind==="dentist"){
    path="dentists";method=d.id?"PUT":"POST";
    body={id:d.id,management_version:d.management_version,full_name:f.get("full_name"),specialty:f.get("specialty"),description:f.get("description"),image_url:f.get("image_url"),is_active:Number(f.has("active")),services:f.getAll("service"),
      schedules:[...document.querySelectorAll("[data-day]:checked")].map(cb=>{
        const inputs=cb.closest("label").nextElementSibling.querySelectorAll("input");
        return {day_of_week:Number(cb.dataset.day),start_time:inputs[0].value,end_time:inputs[1].value,break_start:inputs[2].value,break_end:inputs[3].value};
      }),unavailable_dates:[...document.querySelectorAll(".blockrow")].map(row=>({unavailable_date:row.querySelector('[name="blocked"]').value,reason:row.querySelector('[name="reason"]').value}))};
  }else{
    path="appointments/"+encodeURIComponent(d.id);method="PATCH";body={status:f.get("status")};
    if(!$("assignment").hidden)body.dentist_id=f.get("dentist_id");
    if(!$("slot").hidden){body.preferred_date=f.get("preferred_date");body.preferred_time=f.get("preferred_time");}
  }
  const dialog=$("editor");const hold=e=>e.preventDefault();dialog.addEventListener("cancel",hold);
  for(const id of ["close","save","cancel"])$(id).disabled=true;
  try{await api(path,{method,body:JSON.stringify(body)});dialog.close();await load();if(!$("notice").textContent)$("notice").textContent="Changes saved.";}
  catch(err){if(dialog.open)$("error").textContent=err.message;else $("notice").textContent=err.message;}
  finally{dialog.removeEventListener("cancel",hold);for(const id of ["close","save","cancel"])$(id).disabled=false;}
};
