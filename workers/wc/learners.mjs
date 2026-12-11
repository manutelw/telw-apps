// WC Online learners: sign-up with name, mobile and email, an emailed code, and a one-device lock.
// Data lives in the TEAM_DB D1 database (tables are created on first use).

const DAY=86400000;
const SESSION_DAYS=180;
const TESTERS=new Set(['manutelw@gmail.com']);
const FROM='TELW Workplace Conversations <wc@mail.clarionprep.com>';

export function cookieOf(h,name){const m=(h||'').match(new RegExp('(?:^|;\\s*)'+name+'=([^;]+)'));return m?decodeURIComponent(m[1]):''}
const json=(body,status=200,extra)=>{const h=new Headers({'content-type':'application/json; charset=utf-8','cache-control':'no-store'});if(extra)for(const c of extra)h.append('set-cookie',c);return new Response(JSON.stringify(body),{status,headers:h})};
const rnd=n=>{const a=new Uint8Array(n);crypto.getRandomValues(a);return [...a].map(b=>b.toString(16).padStart(2,'0')).join('')};
const sha=async s=>{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join('')};
const devCookie=id=>`wc_dev=${id}; Path=/wc; HttpOnly; Secure; SameSite=Lax; Max-Age=${10*365*86400}`;
const sessCookie=t=>`wc_session=${t}; Path=/wc; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS*86400}`;

let ready=false;
async function db(env){
  if(!env.TEAM_DB)throw new Error('Learner database is not connected.');
  if(!ready){
    await env.TEAM_DB.batch([
      env.TEAM_DB.prepare(`CREATE TABLE IF NOT EXISTS wc_learners(id TEXT PRIMARY KEY,name TEXT,mobile TEXT,email TEXT UNIQUE,device_id TEXT,created_at INTEGER,last_seen INTEGER)`),
      env.TEAM_DB.prepare(`CREATE TABLE IF NOT EXISTS wc_codes(email TEXT PRIMARY KEY,code_hash TEXT,name TEXT,mobile TEXT,expires INTEGER,tries INTEGER,sent_count INTEGER,window_start INTEGER)`),
      env.TEAM_DB.prepare(`CREATE TABLE IF NOT EXISTS wc_sessions(token TEXT PRIMARY KEY,learner_id TEXT,device_id TEXT,expires INTEGER)`)
    ]);
    ready=true;
  }
  return env.TEAM_DB;
}

// Ensures the browser carries a device cookie; returns [deviceId, setCookieHeaderOrNull].
export function deviceOf(request){
  const d=cookieOf(request.headers.get('cookie'),'wc_dev');
  if(/^[0-9a-f]{32}$/.test(d))return [d,null];
  const n=rnd(16);return [n,devCookie(n)];
}

// The learner signed in on this device, or null.
export async function learnerFor(request,env){
  const token=cookieOf(request.headers.get('cookie'),'wc_session');
  const dev=cookieOf(request.headers.get('cookie'),'wc_dev');
  if(!token||!dev)return null;
  try{
    const D=await db(env);
    const row=await D.prepare(`SELECT l.* FROM wc_sessions s JOIN wc_learners l ON l.id=s.learner_id WHERE s.token=?1 AND s.expires>?2 AND s.device_id=?3`).bind(await sha(token),Date.now(),dev).first();
    if(!row||row.device_id!==dev)return null;
    if(!row.last_seen||Date.now()-row.last_seen>3600000)await D.prepare(`UPDATE wc_learners SET last_seen=?1 WHERE id=?2`).bind(Date.now(),row.id).run();
    return row;
  }catch{return null}
}

function isOpen(env,email){
  if(env.WC_OPEN==='1')return true;
  const extra=String(env.WC_TESTERS||'').toLowerCase().split(/[,\s]+/).filter(Boolean);
  return TESTERS.has(email)||extra.includes(email);
}
const cleanEmail=e=>String(e||'').trim().toLowerCase().slice(0,200);
const okEmail=e=>/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const cleanMobile=m=>String(m||'').replace(/[^\d+]/g,'').slice(0,16);

async function human(env,token,ip){
  if(!env.TURNSTILE_SECRET)return true;
  if(!token)return false;
  const f=new FormData();f.append('secret',env.TURNSTILE_SECRET);f.append('response',token);if(ip)f.append('remoteip',ip);
  try{const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:f});const d=await r.json();return d.success===true}catch{return false}
}

async function sendCode(env,D,email,name,mobile){
  const now=Date.now();
  const prev=await D.prepare(`SELECT * FROM wc_codes WHERE email=?1`).bind(email).first();
  let count=1,start=now;
  if(prev&&now-(prev.window_start||0)<3600000){count=(prev.sent_count||0)+1;start=prev.window_start}
  if(count>5)return 'You have asked for too many codes. Please wait an hour and try again.';
  const code=String(100000+Math.floor(Math.random()*900000));
  await D.prepare(`INSERT INTO wc_codes(email,code_hash,name,mobile,expires,tries,sent_count,window_start) VALUES(?1,?2,?3,?4,?5,0,?6,?7)
    ON CONFLICT(email) DO UPDATE SET code_hash=?2,name=COALESCE(?3,name),mobile=COALESCE(?4,mobile),expires=?5,tries=0,sent_count=?6,window_start=?7`)
    .bind(email,await sha(email+'|'+code),name||null,mobile||null,now+15*60000,count,start).run();
  if(!env.RESEND_API_KEY)return 'Email is not set up on the site yet.';
  const html=`<div style="font-family:Arial,sans-serif;font-size:16px;color:#172a42;line-height:1.6"><p>Hello${name?' '+escapeHtml(name):''},</p><p>Your code for Workplace Conversations Online is:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#13233f">${code}</p><p>Type it on the page to start. The code works for 15 minutes.</p><p>If you did not ask for this, you can ignore this email.</p><p>TELW · The English Workshop</p></div>`;
  const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{authorization:'Bearer '+env.RESEND_API_KEY,'content-type':'application/json'},
    body:JSON.stringify({from:FROM,to:[email],subject:`Your code: ${code}`,html,text:`Your code for Workplace Conversations Online is ${code}. It works for 15 minutes.`})}).catch(()=>null);
  if(!r||!r.ok)return 'We could not send the email. Please check your email address and try again.';
  return '';
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

const BLOCKED='This course is already open on another device. It works only on the device you first used. Need help? WhatsApp 97171 16831 (messages only).';

export async function auth(request,env){
  const body=await request.json().catch(()=>({}));
  const [dev,setDev]=deviceOf(request);
  const extra=setDev?[setDev]:[];
  if(body.action==='config')return json({turnstile:env.TURNSTILE_SITE_KEY||''},200,extra);
  const D=await db(env);
  const email=cleanEmail(body.email);
  if(!okEmail(email))return json({error:'Please type a correct email address.'},400,extra);
  const ip=request.headers.get('cf-connecting-ip')||'';

  if(body.action==='signup'||body.action==='signin'){
    if(!(await human(env,body.turnstile,ip)))return json({error:'Please tick the box to show you are not a robot, then try again.'},400,extra);
    if(!isOpen(env,email))return json({error:'Workplace Conversations Online opens soon. Please check back in a few days.'},403,extra);
    const learner=await D.prepare(`SELECT * FROM wc_learners WHERE email=?1`).bind(email).first();
    let name='',mobile='';
    if(body.action==='signup'){
      name=String(body.name||'').trim().slice(0,80);mobile=cleanMobile(body.mobile);
      if(!learner){
        if(name.length<2)return json({error:'Please type your name.'},400,extra);
        if(mobile.replace(/\D/g,'').length<10)return json({error:'Please type your mobile number.'},400,extra);
      }
    }else if(!learner)return json({error:'We could not find that email. New here? Press “Join” instead.',join:true},404,extra);
    if(learner&&learner.device_id&&learner.device_id!==dev)return json({error:BLOCKED,blocked:true},403,extra);
    const err=await sendCode(env,D,email,name,mobile);
    if(err)return json({error:err},400,extra);
    return json({ok:true},200,extra);
  }

  if(body.action==='verify'){
    const code=String(body.code||'').replace(/\D/g,'');
    const row=await D.prepare(`SELECT * FROM wc_codes WHERE email=?1`).bind(email).first();
    if(!row||!row.code_hash||row.expires<Date.now())return json({error:'That code has run out. Please ask for a new one.'},400,extra);
    if((row.tries||0)>=5)return json({error:'Too many wrong tries. Please ask for a new code.'},400,extra);
    if(await sha(email+'|'+code)!==row.code_hash){await D.prepare(`UPDATE wc_codes SET tries=tries+1 WHERE email=?1`).bind(email).run();return json({error:'That code is not right. Please check the email and try again.'},400,extra)}
    let learner=await D.prepare(`SELECT * FROM wc_learners WHERE email=?1`).bind(email).first();
    if(learner&&learner.device_id&&learner.device_id!==dev)return json({error:BLOCKED,blocked:true},403,extra);
    const now=Date.now();
    if(!learner){
      const id=rnd(12);
      await D.prepare(`INSERT INTO wc_learners(id,name,mobile,email,device_id,created_at,last_seen) VALUES(?1,?2,?3,?4,?5,?6,?6)`).bind(id,row.name||'',row.mobile||'',email,dev,now).run();
      learner={id};
    }else{
      await D.prepare(`UPDATE wc_learners SET device_id=?1,last_seen=?2 WHERE id=?3`).bind(dev,now,learner.id).run();
    }
    await D.prepare(`UPDATE wc_codes SET code_hash=NULL WHERE email=?1`).bind(email).run();
    const token=rnd(24);
    await D.prepare(`INSERT INTO wc_sessions(token,learner_id,device_id,expires) VALUES(?1,?2,?3,?4)`).bind(await sha(token),learner.id,dev,now+SESSION_DAYS*DAY).run();
    return json({ok:true},200,[...extra,sessCookie(token)]);
  }
  return json({error:'Unknown action'},400,extra);
}

// Administrator: list learners, reset a device.
export async function adminApi(request,env){
  const body=await request.json().catch(()=>({}));
  const D=await db(env);
  if(body.action==='list'){
    const r=await D.prepare(`SELECT id,name,mobile,email,device_id IS NOT NULL AS locked,created_at,last_seen FROM wc_learners ORDER BY created_at DESC LIMIT 500`).all();
    return json({learners:r.results||[]});
  }
  if(body.action==='reset'){
    const id=String(body.id||'');
    await D.batch([D.prepare(`UPDATE wc_learners SET device_id=NULL WHERE id=?1`).bind(id),D.prepare(`DELETE FROM wc_sessions WHERE learner_id=?1`).bind(id)]);
    return json({ok:true});
  }
  return json({error:'Unknown action'},400);
}
