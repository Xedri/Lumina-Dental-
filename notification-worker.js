const MAX_ATTEMPTS = 3;
const now = () => Math.floor(Date.now()/1000);
const reply = (data,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const prepare = (db,sql,...args) => db.prepare(sql).bind(...args);

export function template(row) {
  const title = row.kind === "reminder" ? "Appointment reminder" :
    row.kind === "request" ? "Appointment request received" : "Appointment status updated";
  return {
    subject: "Lumina Dental demo — " + title,
    text: [title,"Fictional portfolio appointment; no clinical care is booked.",
      "Reference: "+row.appointment_id,"Status: "+row.appointment_status,
      "Clinic date: "+row.preferred_date,"Clinic time: "+row.preferred_time+" (Asia/Manila)"].join("\n")
  };
}

export async function processNotifications(env, fetcher=fetch) {
  if(env.DEMO_BOOKING!=="true")return {processed:0};
  const db=env.DB,t=now();
  const mode=env.NOTIFICATION_MODE||"preview";
  if(!["preview","test"].includes(mode))throw Error("Invalid notification mode.");
  if(mode==="test"&&(!env.RESEND_API_KEY||!env.NOTIFICATION_FROM||!env.NOTIFICATION_TEST_TO))
    throw Error("Configure test email settings first.");
  // Queue a reminder once per approved appointment and scheduled slot, 24h ahead.
  await prepare(db,`INSERT OR IGNORE INTO notification_queue
    (id,appointment_id,kind,appointment_status,dentist_id,preferred_date,preferred_time)
    SELECT 'reminder-'||id||'-'||preferred_date||'-'||preferred_time||'-'||coalesce(dentist_id,''),
      id,'reminder',status,dentist_id,preferred_date,preferred_time
    FROM appointments WHERE status='approved'
      AND unixepoch(preferred_date||'T'||preferred_time||':00+08:00') > ?
      AND unixepoch(preferred_date||'T'||preferred_time||':00+08:00') <= ?`,t,t+86400).run();
  await prepare(db,`UPDATE notification_queue SET state='failed',last_error='Retry window expired; review provider history.'
    WHERE (state='queued' OR (state='processing' AND lease_until <= ?))
      AND first_attempt IS NOT NULL AND (first_attempt < ? OR attempts >= ?)`,t,t-82800,MAX_ATTEMPTS).run();
  const {results}=await prepare(db,`SELECT id FROM notification_queue
    WHERE (state='queued' AND next_attempt<=?) OR (state='processing' AND lease_until<=?)
    ORDER BY created_at,id LIMIT 10`,t,t).all();
  let processed=0;
  for(const {id} of results){
    const claim=crypto.randomUUID();
    const row=await prepare(db,`UPDATE notification_queue SET state='processing',attempts=attempts+1,
      first_attempt=coalesce(first_attempt,?),lease_until=?,claim_token=?
      WHERE id=? AND ((state='queued' AND next_attempt<=?) OR (state='processing' AND lease_until<=?))
      AND attempts<? RETURNING *`,t,t+120,claim,id,t,t,MAX_ATTEMPTS).first();
    if(!row)continue;
    const finish=async(state,error=null,provider=null,delay=0)=>prepare(db,`UPDATE notification_queue
      SET state=?,last_error=?,provider_id=?,next_attempt=?,lease_until=NULL,claim_token=NULL
      WHERE id=? AND claim_token=?`,state,error,provider,now()+delay,id,claim).run();
    const booking=await prepare(db,"SELECT status,dentist_id,preferred_date,preferred_time FROM appointments WHERE id=?",row.appointment_id).first();
    if(row.kind==="reminder"&&(!booking||booking.status!=="approved"||booking.dentist_id!==row.dentist_id||
      booking.preferred_date!==row.preferred_date||booking.preferred_time!==row.preferred_time||
      Date.parse(row.preferred_date+"T"+row.preferred_time+":00+08:00")<=Date.now())){
      await finish("skipped","Appointment no longer matches reminder.");continue;
    }
    if(mode==="preview"){await finish("previewed");processed++;continue;}
    // Send exclusively to the explicitly configured staff test inbox.
    try{
      const response=await fetcher("https://api.resend.com/emails",{method:"POST",headers:{
        Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"lumina/"+row.id
      },body:JSON.stringify({from:env.NOTIFICATION_FROM,to:[env.NOTIFICATION_TEST_TO],...template(row)}),signal:AbortSignal.timeout(15000)});
      const payload=await response.json().catch(()=>({}));
      if(response.ok&&payload.id){await finish("accepted",null,payload.id);processed++;continue;}
      const retry=response.status===429||response.status>=500;
      await finish(retry&&row.attempts<MAX_ATTEMPTS?"queued":"failed","Email provider HTTP "+response.status,null,Math.min(3600,300*2**(row.attempts-1)));
    }catch{
      await finish(row.attempts<MAX_ATTEMPTS?"queued":"failed","Email provider request did not complete.",null,300*2**(row.attempts-1));
    }
  }
  return {processed};
}

export async function notificationAPI(request,env,url){
  if(request.method==="GET"){
    const {results}=await env.DB.prepare("SELECT * FROM notification_queue ORDER BY created_at DESC,id DESC LIMIT 100").all();
    return reply({success:true,mode:env.NOTIFICATION_MODE||"preview",notifications:results.map(row=>({...row,...template(row)}))});
  }
  if(request.method==="POST"){
    if(request.headers.get("Origin")!==url.origin)return reply({error:"Invalid request origin."},403);
    try{return reply({success:true,...await processNotifications(env)});}
    catch{return reply({error:"Notification processing unavailable. Check the Worker settings and D1 migration."},503);}
  }
  return reply({error:"Method not allowed."},405);
}
