import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { COURSE_UNITS_4_30 } from "./course-units-4-30.ts";
import { COURSE_UNITS_62_90 } from "./course-units-62-90.ts";

const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY") || "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const CLIENT_ID = "oracy-web-v1";
const ASCENT_URL='https://vtqatrhwfvzyodiftvkc.supabase.co';
const ASCENT_KEY='sb_publishable_IJJ9AW79DhOsWlsPK_8pkg_q5Fh7643';
const ADMIN_VALIDATE=ASCENT_URL+'/rest/v1/rpc/ascent_admin_trainer_entry_list';

const ALLOWED = new Set([
  "https://manuvikraman.com",
  "https://www.manuvikraman.com",
  "https://clarionprep.com",
  "https://www.clarionprep.com"
]);

const UNIT1_CORE=['native language','official language','at least','almost','majority'];
const UNIT1_MARKERS=['you bet','exactly','oh yeah','really','you know what','by the way','same here','anyway'];
const UNIT1_MARKER_LABELS:any={
  'you bet':'You bet!','exactly':'Exactly!','oh yeah':'Oh yeah!','really':'Really?','you know what':'You know what?','by the way':'By the way','same here':'Same here','anyway':'Anyway'
};

function cors(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED.has(origin) ? origin : "https://www.manuvikraman.com",
    "Access-Control-Allow-Headers": "content-type, x-oracy-client",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

function b64(bytes: Uint8Array) { let s = ""; for (const x of bytes) s += String.fromCharCode(x); return btoa(s); }
function unb64(s: string) { const raw = atob(s); return Uint8Array.from(raw, c => c.charCodeAt(0)); }
async function sha256(text: string) { const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)); return b64(new Uint8Array(buf)); }

async function validAdmin(token:string){
  if(!token) return false;
  try{
    const r=await fetch(ADMIN_VALIDATE,{method:'POST',headers:{apikey:ASCENT_KEY,authorization:'Bearer '+ASCENT_KEY,'content-type':'application/json'},body:JSON.stringify({p_session_token:token})});
    if(!r.ok) return false;
    const payload=await r.json();
    const result=Array.isArray(payload)?payload[0]:payload;
    return Boolean(result&&result.ok===true);
  }catch{return false;}
}

async function validLearnerUnit(token: string, unitNo: number): Promise<any> {
  if (!token || unitNo < 1) return null;
  const tokenHash = await sha256(token);
  const { data: session } = await db.from("oracy_sessions").select("learner_id,expires_at,revoked_at").eq("token_hash", tokenHash).maybeSingle();
  if (!session || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) return null;
  const { data: learner } = await db.from("oracy_learners").select("id,is_active,full_access,full_access_until").eq("id", session.learner_id).maybeSingle();
  if (!learner || learner.is_active !== true) return null;
  const { data: assignment } = await db.from("oracy_unit_assignments").select("is_active").eq("learner_id", learner.id).eq("unit_no", unitNo).maybeSingle();
  return (assignment && assignment.is_active === true) ? learner : null;
}

async function authorised(sessionToken:string,adminToken:string,unitNo:number):Promise<any>{
  const learner=await validLearnerUnit(sessionToken,unitNo);
  if(learner) return {admin:false,learner};
  if(await validAdmin(adminToken)) return {admin:true,learner:null};
  return null;
}

// Plans: free learners get 50 checked answers a month and no live conversation.
// Paid learners (₹2,999 for 30 days, or ticked Paid by the admin) get 300 answers and 20 minutes of live conversation a month.
const FREE_ANSWER_LIMIT=50;
const PAID_ANSWER_LIMIT=300;
const PAID_CONVERSATION_SECONDS=1200;
const SESSION_CONVERSATION_SECONDS=600;
const UPGRADE_PRICE_PAISE=299900;
const UPGRADE_DAYS=30;
const RAZORPAY_KEY_ID=Deno.env.get("RAZORPAY_KEY_ID")||"";
const RAZORPAY_KEY_SECRET=Deno.env.get("RAZORPAY_KEY_SECRET")||"";
const thisMonth=()=>new Date().toISOString().slice(0,7);
function hasFullAccess(auth:any){
  if(!auth)return false;
  if(auth.admin)return true;
  const l=auth.learner;
  if(!l||l.full_access!==true)return false;
  return !l.full_access_until||new Date(l.full_access_until).getTime()>Date.now();
}
async function expireIfLapsed(learner:any){
  if(learner&&learner.full_access===true&&learner.full_access_until&&new Date(learner.full_access_until).getTime()<=Date.now()){
    await db.from("oracy_learners").update({full_access:false,full_access_until:null}).eq("id",learner.id);
  }
}
async function usageRow(learnerId:string){
  const { data: row } = await db.from("oracy_usage").select("answers,conversation_seconds,talk_turns").eq("learner_id",learnerId).eq("month",thisMonth()).maybeSingle();
  return {answers:Number(row?.answers||0),conversation_seconds:Number(row?.conversation_seconds||0),talk_turns:Number(row?.talk_turns||0)};
}
async function saveUsage(learnerId:string,u:any){
  await db.from("oracy_usage").upsert({learner_id:learnerId,month:thisMonth(),answers:u.answers,conversation_seconds:u.conversation_seconds,talk_turns:Number(u.talk_turns||0),updated_at:new Date().toISOString()},{onConflict:"learner_id,month"});
}
const UPGRADE_NOTE=" Get the full ORACY course at clarionprep.com/oracy/start";
async function useAnswer(auth:any):Promise<string>{
  if(!auth||auth.admin||!auth.learner)return "";
  await expireIfLapsed(auth.learner);
  const paid=hasFullAccess(auth);
  const limit=paid?PAID_ANSWER_LIMIT:FREE_ANSWER_LIMIT;
  const u=await usageRow(auth.learner.id);
  if(u.answers>=limit)return `You have used this month's ${limit} practice answers. They reset on the 1st of next month.`+(paid?"":UPGRADE_NOTE);
  u.answers+=1;await saveUsage(auth.learner.id,u);
  return "";
}
async function learnerFromSession(token:string):Promise<any>{
  if(!token)return null;
  const { data: session } = await db.from("oracy_sessions").select("learner_id,expires_at,revoked_at").eq("token_hash", await sha256(token)).maybeSingle();
  if (!session || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) return null;
  const { data: learner } = await db.from("oracy_learners").select("id,is_active,full_access,full_access_until").eq("id", session.learner_id).maybeSingle();
  return learner&&learner.is_active===true?learner:null;
}
async function plan(req:Request,payload:any){
  const learner=await learnerFromSession(String(payload?.session_token||"").trim());
  if(!learner){
    if(await validAdmin(String(payload?.admin_token||"").trim()))return json(req,{admin:true});
    return json(req,{error:"Please sign in to ORACY first."},403);
  }
  await expireIfLapsed(learner);
  const paid=hasFullAccess({learner});
  const u=await usageRow(learner.id);
  return json(req,{
    paid,
    paid_until:paid?learner.full_access_until||null:null,
    answers_used:u.answers,
    answer_limit:paid?PAID_ANSWER_LIMIT:FREE_ANSWER_LIMIT,
    conversation_seconds_left:paid?Math.max(0,PAID_CONVERSATION_SECONDS-u.conversation_seconds):0,
    talk_turns_used:u.talk_turns,
    talk_turn_limit:paid?PAID_TALK_TURNS:FREE_TALK_TURNS,
    price_rupees:UPGRADE_PRICE_PAISE/100,
    days:UPGRADE_DAYS
  });
}
async function upgradeOrder(req:Request,payload:any){
  const learner=await learnerFromSession(String(payload?.session_token||"").trim());
  if(!learner)return json(req,{error:"Please sign in to ORACY first."},403);
  if(!RAZORPAY_KEY_ID||!RAZORPAY_KEY_SECRET)return json(req,{error:"Payments are not set up yet."},503);
  const r=await fetch("https://api.razorpay.com/v1/orders",{method:"POST",headers:{"Authorization":"Basic "+btoa(RAZORPAY_KEY_ID+":"+RAZORPAY_KEY_SECRET),"Content-Type":"application/json"},
    body:JSON.stringify({amount:UPGRADE_PRICE_PAISE,currency:"INR",receipt:("oracy_"+learner.id).slice(0,40),notes:{product:"ORACY_FULL",learner_id:String(learner.id)}})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok||!d?.id)return json(req,{error:"The payment could not be started. Please try again."},502);
  const { error } = await db.from("oracy_payments").insert({order_id:d.id,learner_id:String(learner.id),amount:UPGRADE_PRICE_PAISE,status:"created"});
  if(error)return json(req,{error:"The payment could not be recorded. Please try again."},500);
  return json(req,{key_id:RAZORPAY_KEY_ID,order_id:d.id,amount:UPGRADE_PRICE_PAISE,currency:"INR"});
}
async function hmacHex(secret:string,text:string){
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(text)));
  return Array.from(sig).map(b=>b.toString(16).padStart(2,"0")).join("");
}
async function upgradeVerify(req:Request,payload:any){
  const learner=await learnerFromSession(String(payload?.session_token||"").trim());
  if(!learner)return json(req,{error:"Please sign in to ORACY first."},403);
  const orderId=String(payload?.razorpay_order_id||""),paymentId=String(payload?.razorpay_payment_id||""),signature=String(payload?.razorpay_signature||"");
  if(!orderId||!paymentId||!signature)return json(req,{error:"Payment details are missing."},400);
  if(await hmacHex(RAZORPAY_KEY_SECRET,orderId+"|"+paymentId)!==signature)return json(req,{error:"The payment could not be verified."},400);
  const { data: order } = await db.from("oracy_payments").select("learner_id,status").eq("order_id",orderId).maybeSingle();
  if(!order||String(order.learner_id)!==String(learner.id))return json(req,{error:"This payment does not belong to your account."},400);
  if(order.status!=="paid"){
    const current=learner.full_access===true&&learner.full_access_until?new Date(learner.full_access_until).getTime():0;
    const base=Math.max(Date.now(),current);
    const until=new Date(base+UPGRADE_DAYS*86400000).toISOString();
    const { data: claimed } = await db.from("oracy_payments").update({status:"paid",payment_id:paymentId,paid_at:new Date().toISOString()}).eq("order_id",orderId).eq("status","created").select("order_id");
    if(claimed&&claimed.length)await db.from("oracy_learners").update({full_access:true,full_access_until:until}).eq("id",learner.id);
  }
  const { data: fresh } = await db.from("oracy_learners").select("full_access_until").eq("id",learner.id).maybeSingle();
  return json(req,{ok:true,paid_until:fresh?.full_access_until||null});
}
// Self sign-up: visitors give name, email and mobile. A returning visitor is recognised when any two match.
// A paid account opened on a new device needs a 6-digit code sent to its email.
const PREVIEW_LOGIN="__oracy_admin_preview__";
const SELF_UNITS=Array.from({length:103},(_,i)=>i+1);
const RESEND_API_KEY=Deno.env.get("RESEND_API_KEY")||"";
const ORACY_FROM_EMAIL=Deno.env.get("ORACY_FROM_EMAIL")||"ORACY by TELW <oracy@mail.clarionprep.com>";
const normName=(v:any)=>String(v||"").toLowerCase().replace(/[^a-zऀ-ॿ ]+/g," ").replace(/\s+/g," ").trim();
const normEmail=(v:any)=>String(v||"").trim().toLowerCase();
const normMobile=(v:any)=>String(v||"").replace(/\D/g,"").slice(-10);
const validEmail=(e:string)=>/^[^\s@,()]+@[^\s@,()]+\.[^\s@,()]+$/.test(e);
function maskEmail(e:string){const [u,d]=e.split("@");return (u.length<=2?u[0]+"*":u.slice(0,2)+"*".repeat(Math.min(6,u.length-2)))+"@"+d}
async function pbkdf2(password:string,saltB64:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:unb64(saltB64),iterations:120000},key,256);return b64(new Uint8Array(bits))}
async function newSession(learnerId:string){
  const raw=new Uint8Array(32);crypto.getRandomValues(raw);
  const token=b64(raw).replace(/=+$/g,"").replace(/\+/g,"-").replace(/\//g,"_");
  const expiresAt=new Date(Date.now()+12*60*60*1000).toISOString();
  const { error } = await db.from("oracy_sessions").insert({learner_id:learnerId,token_hash:await sha256(token),expires_at:expiresAt});
  if(error)throw error;
  return {token,expiresAt};
}
async function sendCodeEmail(to:string,name:string,code:string){
  if(!RESEND_API_KEY)return false;
  const html=`<div style="font-family:Arial,sans-serif;color:#102a43;line-height:1.5"><p>Hello ${String(name||"").replace(/[<>&"]/g,"")},</p><p>Your ORACY sign-in code is:</p><p style="font-size:28px;font-weight:800;letter-spacing:4px">${code}</p><p>It works for 15 minutes. If you did not try to sign in, you can ignore this email.</p><p style="color:#627d98;font-size:13px">ORACY by TELW</p></div>`;
  try{const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+RESEND_API_KEY,"content-type":"application/json"},body:JSON.stringify({from:ORACY_FROM_EMAIL,to:[to],subject:"Your ORACY sign-in code: "+code,html})});return r.ok}catch{return false}
}
async function register(req:Request,payload:any){
  const n=normName(payload?.name),e=normEmail(payload?.email),m=normMobile(payload?.mobile);
  const device=String(payload?.device_id||"").slice(0,120);
  if(device.length<16)return json(req,{error:"Please reload the page and try again."},400);
  const hasN=n.length>=2,hasE=validEmail(e),hasM=m.length===10;
  if(payload?.email&&!hasE)return json(req,{error:"Please check the email address."},400);
  if(payload?.mobile&&!hasM)return json(req,{error:"Please enter a 10-digit mobile number."},400);
  if([hasN,hasE,hasM].filter(Boolean).length<2)return json(req,{error:"Fill in at least two of name, email and mobile."},400);
  const cols="id,display_name,login_id,email,mobile,is_active,full_access,full_access_until,self_registered";
  const found=new Map<string,any>();
  if(hasE){const { data } = await db.from("oracy_learners").select(cols).eq("email",e);for(const x of data||[])found.set(String(x.id),x)}
  if(hasM){const { data } = await db.from("oracy_learners").select(cols).eq("mobile",m);for(const x of data||[])found.set(String(x.id),x)}
  const candidates=[...found.values()].filter((x:any)=>x.login_id!==PREVIEW_LOGIN);
  const score=(x:any)=>(hasN&&normName(x.display_name)===n?1:0)+(hasE&&normEmail(x.email)===e?1:0)+(hasM&&normMobile(x.mobile)===m?1:0);
  const matches=candidates.filter((x:any)=>score(x)>=2).sort((a:any,b:any)=>score(b)-score(a)||Number(hasFullAccess({learner:b}))-Number(hasFullAccess({learner:a})));
  let learner:any=matches[0]||null;
  let created=false;
  if(!learner){
    if(candidates.length)return json(req,{error:"These details don't match the ones you first registered with. Use the same name, email and mobile number as before."},409);
    if(!(hasN&&hasE&&hasM))return json(req,{error:"We couldn't find you. To start, fill in all three: name, email and mobile."},404);
    const salt=new Uint8Array(16);crypto.getRandomValues(salt);const saltB64=b64(salt);
    const pw=new Uint8Array(24);crypto.getRandomValues(pw);
    let loginId=e;
    const { data: taken } = await db.from("oracy_learners").select("id").eq("login_id",loginId).maybeSingle();
    if(taken)loginId=e+"#"+Math.random().toString(36).slice(2,6);
    const ins=await db.from("oracy_learners").insert({display_name:String(payload?.name||"").trim().replace(/\s+/g," ").slice(0,80),login_id:loginId,email:e,mobile:m,password_salt:saltB64,password_hash:await pbkdf2(b64(pw),saltB64),is_active:true,self_registered:true,updated_at:new Date().toISOString()}).select(cols).single();
    if(ins.error)return json(req,{error:"We couldn't create your account. Please try again."},500);
    learner=ins.data;created=true;
  }
  if(learner.is_active!==true)return json(req,{error:"This ORACY account is paused. Please message TELW on WhatsApp."},403);
  await expireIfLapsed(learner);
  if(learner.full_access===true&&learner.full_access_until&&new Date(learner.full_access_until).getTime()<=Date.now()){learner.full_access=false;learner.full_access_until=null}
  if(learner.self_registered===true){
    await db.from("oracy_unit_assignments").upsert(SELF_UNITS.map(u=>({learner_id:learner.id,unit_no:u,is_active:true,assigned_at:new Date().toISOString(),expires_at:null})),{onConflict:"learner_id,unit_no",ignoreDuplicates:true});
  }
  const deviceHash=await sha256(String(learner.id)+"|"+device);
  const { data: known } = await db.from("oracy_devices").select("learner_id").eq("learner_id",String(learner.id)).eq("device_hash",deviceHash).maybeSingle();
  if(!known&&!created&&hasFullAccess({learner})){
    const code=String(payload?.code||"").replace(/\D/g,"");
    const { data: pending } = await db.from("oracy_login_codes").select("id,code_hash,expires_at,attempts,created_at").eq("learner_id",String(learner.id)).eq("device_hash",deviceHash).order("created_at",{ascending:false}).limit(1).maybeSingle();
    const live=pending&&new Date(pending.expires_at).getTime()>Date.now()&&Number(pending.attempts||0)<5;
    if(code){
      if(!live)return json(req,{error:"That code has expired. Ask for a new one.",needs_code:true},400);
      if(await sha256(code)!==pending.code_hash){await db.from("oracy_login_codes").update({attempts:Number(pending.attempts||0)+1}).eq("id",pending.id);return json(req,{error:"That code is not right. Please check the email and try again.",needs_code:true},400)}
      await db.from("oracy_login_codes").update({expires_at:new Date().toISOString()}).eq("id",pending.id);
    }else{
      if(!learner.email)return json(req,{error:"This full-course account has no email for a sign-in code. Please message TELW on WhatsApp."},403);
      if(!(live&&Date.now()-new Date(pending.created_at).getTime()<60000&&!payload?.resend)){
        const fresh=String(Math.floor(100000+Math.random()*900000));
        await db.from("oracy_login_codes").insert({learner_id:String(learner.id),device_hash:deviceHash,code_hash:await sha256(fresh),expires_at:new Date(Date.now()+15*60000).toISOString(),attempts:0});
        if(!(await sendCodeEmail(learner.email,learner.display_name,fresh)))return json(req,{error:"We couldn't send the sign-in code. Please message TELW on WhatsApp."},502);
      }
      return json(req,{needs_code:true,sent_to:maskEmail(learner.email)});
    }
  }
  if(!known)await db.from("oracy_devices").upsert({learner_id:String(learner.id),device_hash:deviceHash},{onConflict:"learner_id,device_hash"});
  const s=await newSession(String(learner.id));
  return json(req,{ok:true,session_token:s.token,expires_at:s.expiresAt,created,learner:{display_name:learner.display_name}});
}

// Talk practice: spoken back-and-forth with the coach, one turn at a time (cheap: transcription + gpt-4o-mini + short TTS reply).
const FREE_TALK_TURNS=10;
const PAID_TALK_TURNS=300;
const TALK_MAX_TURNS=10;
const TALK_LEVELS:any={
  B:"Use easy everyday English (CEFR B1): short, common words and simple sentences. Speak slowly and clearly.",
  C:"Use natural everyday English (CEFR B2): normal speed, some idioms, a mix of short and longer sentences.",
  D:"Use fluent, natural English (CEFR C1): varied vocabulary, idioms, and follow-up questions that push the learner to explain, compare and justify."
};
const TALK_SCENARIOS:any={
  intro:{title:"Introduce yourself",role:"a friendly new colleague meeting the learner on their first day",goal:"get to know the learner: work or studies, home town, interests"},
  weekend:{title:"Your weekend",role:"a friend catching up on Monday morning",goal:"hear about the learner's weekend and plans, and share a little about yours"},
  interview:{title:"Job interview",role:"a polite HR interviewer for an entry-level role",goal:"ask common interview questions one at a time: tell me about yourself, strengths, a challenge, why this role"},
  restaurant:{title:"At a restaurant",role:"a waiter at a busy restaurant",goal:"take the learner's order, suggest dishes, handle a small problem with the order"},
  complaint:{title:"Make a complaint",role:"a customer-service agent for an online shop",goal:"help the learner with a late or wrong delivery; ask for details and offer options"},
  directions:{title:"Ask for directions",role:"a local person on the street",goal:"help the learner find a place; check they understood"},
  doctor:{title:"At the doctor's",role:"a friendly general doctor",goal:"ask about symptoms, how long, and give simple advice (no real medical advice)"},
  smalltalk:{title:"Office small talk",role:"a colleague at the coffee machine",goal:"easy small talk: weather, work, weekend, food"},
  phone:{title:"Phone call to book",role:"a receptionist at a salon or clinic",goal:"book an appointment: date, time, name, phone number"},
  opinion:{title:"Share your opinion",role:"a curious friend",goal:"ask the learner's opinion on an everyday topic (phones, cities, online learning) and why"},
  meeting:{title:"Team meeting update",role:"the learner's manager in a weekly meeting",goal:"ask for a progress update, a problem, and next steps"},
  travel:{title:"Travel plans",role:"a travel agent",goal:"help the learner plan a short trip: where, when, budget, what to do"}
};
async function talkAuth(sessionToken:string,adminToken:string){
  const learner=await learnerFromSession(sessionToken);
  if(learner)return {admin:false,learner};
  if(adminToken&&await validAdmin(adminToken))return {admin:true,learner:null};
  return null;
}
async function talk(req:Request,form:FormData){
  const auth=await talkAuth(String(form.get("session_token")||"").trim(),String(form.get("admin_token")||"").trim());
  if(!auth)return json(req,{error:"Please sign in to ORACY first."},403);
  const scenario=TALK_SCENARIOS[String(form.get("scenario")||"")];
  const levelKey=String(form.get("level")||"B");const level=TALK_LEVELS[levelKey]||TALK_LEVELS.B;
  const turnNo=Number(form.get("turn_no")||0);
  const audio=form.get("audio");
  if(!scenario)return json(req,{error:"Choose a conversation first."},400);
  if(!Number.isInteger(turnNo)||turnNo<1||turnNo>TALK_MAX_TURNS)return json(req,{error:"This conversation has ended. Start a new one."},400);
  if(!(audio instanceof File)||audio.size<500)return json(req,{error:"I couldn't hear anything. Hold the button, speak, then let go."},400);
  if(audio.size>8000000)return json(req,{error:"That recording is too long. Keep each turn under a minute."},413);
  let u:any=null,limit=0;
  if(auth.learner){
    await expireIfLapsed(auth.learner);
    const paid=hasFullAccess(auth);limit=paid?PAID_TALK_TURNS:FREE_TALK_TURNS;
    u=await usageRow(auth.learner.id);
    if(u.talk_turns>=limit)return json(req,{error:paid?"You have used this month's 300 conversation turns. They reset on the 1st of next month.":"You have used this month's 10 free conversation turns."+UPGRADE_NOTE,limit_reached:true},403);
  }
  let prior:any[]=[];
  try{const c=JSON.parse(String(form.get("history")||"[]"));if(Array.isArray(c))prior=c.slice(-12).map((x:any)=>({role:x?.role==="coach"?"assistant":"user",content:String(x?.text||"").slice(0,600)})).filter((x:any)=>x.content)}catch{}
  const learnerText=(await transcribe(audio)).slice(0,800);
  if(!learnerText)return json(req,{error:"I couldn't hear that clearly. Please try again."},400);
  const last=turnNo===TALK_MAX_TURNS;
  const system=`You are the ORACY spoken-English coach from TELW, playing ${scenario.role}. Goal of this conversation: ${scenario.goal}.
${level}
Reply to the learner's latest words like a real person would. Keep it to one to three short sentences (under 40 words) so the learner does most of the talking.
${last?"This is the learner's last turn. Close the conversation warmly in one or two sentences. Do not ask another question.":"End with a short question or prompt that keeps the learner talking."}
Never correct, score or explain grammar during the conversation. If the learner's words are unclear, ask them politely to say it again. Stay in role and keep the conversation suitable for all ages.
Return strict JSON only: {"reply":""}`;
  const ai=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{"Authorization":`Bearer ${OPENAI_API_KEY}`,"Content-Type":"application/json"},
    body:JSON.stringify({model:"gpt-4o-mini",temperature:.6,max_tokens:160,response_format:{type:"json_object"},messages:[{role:"system",content:system},...prior,{role:"user",content:learnerText}]})});
  if(!ai.ok)return json(req,{error:"The coach couldn't reply. Please try again."},502);
  let parsed:any={};try{parsed=JSON.parse((await ai.json())?.choices?.[0]?.message?.content||"{}")}catch{}
  const reply=String(parsed.reply||"Sorry, could you say that again?").trim().slice(0,400);
  // One TTS call per sentence: long multi-sentence inputs sometimes lose their last sentence.
  const voiceNote=levelKey==="B"?"Speak warmly, clearly and a little slowly. Read the whole text.":"Speak warmly and naturally. Read the whole text.";
  const parts=(reply.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)||[reply]).map(x=>x.trim()).filter(Boolean);
  let speech:any=null;
  if(parts.length>1){
    const pieces=await Promise.all(parts.map(t=>generateTts(req,t,"marin",voiceNote)));
    if(pieces.every((x:any)=>x.ok)){
      const total=pieces.reduce((n:number,x:any)=>n+x.bytes.length,0);const joined=new Uint8Array(total);let o=0;
      for(const x of pieces as any[]){joined.set(x.bytes,o);o+=x.bytes.length}
      speech={ok:true,bytes:joined};
    }
  }
  if(!speech)speech=await generateTts(req,reply,"marin",voiceNote);
  if(u){u.talk_turns+=1;await saveUsage(auth.learner.id,u)}
  return json(req,{learner_text:learnerText,reply,audio_base64:speech.ok?b64(speech.bytes):null,done:last,turns_left:u?Math.max(0,limit-u.talk_turns):null});
}
async function talkFeedback(req:Request,payload:any){
  const auth=await talkAuth(String(payload?.session_token||"").trim(),String(payload?.admin_token||"").trim());
  if(!auth)return json(req,{error:"Please sign in to ORACY first."},403);
  const scenario=TALK_SCENARIOS[String(payload?.scenario||"")];
  const history=Array.isArray(payload?.history)?payload.history.slice(-20):[];
  const said=history.filter((x:any)=>x?.role!=="coach").map((x:any)=>String(x?.text||"").slice(0,600)).filter(Boolean);
  if(!scenario||said.length<2)return json(req,{error:"Have at least two turns before asking for feedback."},400);
  const transcript=history.map((x:any)=>(x?.role==="coach"?"Coach: ":"Learner: ")+String(x?.text||"").slice(0,600)).join("\n");
  const ai=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{"Authorization":`Bearer ${OPENAI_API_KEY}`,"Content-Type":"application/json"},
    body:JSON.stringify({model:"gpt-4o-mini",temperature:.3,max_tokens:700,response_format:{type:"json_object"},messages:[{role:"system",content:`You are an experienced TELW spoken-English trainer giving feedback on a learner's side of a practice conversation ("${scenario.title}"). The text comes from speech recognition: ignore punctuation, capital letters and spelling, and never comment on pronunciation.
Be useful, not fussy. Only correct something if a trained teacher would really correct it in class:
- "error": a grammar mistake, a wrong word, or a missing word (e.g. "I am working here since 2020" -> "I have been working here since 2020").
- "unclear": the meaning is hard to follow.
Do NOT rewrite sentences that are already correct and understandable just to make them sound different. "The favourite actor for me is Shah Rukh Khan" is acceptable spoken English: leave it alone. If there are no real errors, return an empty fixes list.
Also look at how the learner developed their answers. If they mostly gave very short answers, pick one and show how to make it fuller with a reason or an example.
Return strict JSON only:
{"went_well":["",""],"fixes":[{"type":"error|unclear","you_said":"","better":"","why":""}],"build_up":{"you_said":"","fuller":""},"next_time":"","next_time_example":""}
went_well: two specific things the learner did well in this conversation. fixes: at most three, only type error or unclear; why in under 12 plain words. build_up: one short answer made fuller, or empty strings if their answers were already well developed. next_time: one practical tip tied to THIS conversation and its situation, and in next_time_example a model sentence the learner could have said here, using the topic, people and details from the conversation (e.g. tip "Give an example when you name a favourite." with next_time_example "My favourite actor is Shah Rukh Khan. For example, I loved his acting in Swades." — an illustration only; never copy it). Never give a general tip without a model sentence from this situation.
Use simple language.`},{role:"user",content:transcript}]})});
  if(!ai.ok)return json(req,{error:"Feedback is not available right now."},502);
  let f:any={};try{f=JSON.parse((await ai.json())?.choices?.[0]?.message?.content||"{}")}catch{}
  return json(req,{went_well:Array.isArray(f.went_well)?f.went_well.slice(0,3).map((x:any)=>String(x).slice(0,240)):[],fixes:Array.isArray(f.fixes)?f.fixes.filter((x:any)=>["error","unclear"].includes(String(x?.type||"").toLowerCase())&&String(x?.you_said||"").trim()&&String(x?.better||"").trim()).slice(0,3).map((x:any)=>({you_said:String(x?.you_said||"").slice(0,300),better:String(x?.better||"").slice(0,300),why:String(x?.why||"").slice(0,160)})):[],build_up:f?.build_up?.fuller?{you_said:String(f.build_up.you_said||"").slice(0,300),fuller:String(f.build_up.fuller||"").slice(0,500)}:null,next_time:String(f.next_time||"").slice(0,240),next_time_example:String(f.next_time_example||"").slice(0,300)});
}

async function conversationEnd(req:Request,payload:any){
  const learner=await learnerFromSession(String(payload?.session_token||"").trim());
  if(!learner)return json(req,{ok:true});
  const id=String(payload?.conversation_id||"");
  const { data: c } = await db.from("oracy_conversations").select("id,learner_id,started_at,granted_seconds,ended_at").eq("id",id).maybeSingle();
  if(!c||String(c.learner_id)!==String(learner.id)||c.ended_at)return json(req,{ok:true});
  const used=Math.min(Number(c.granted_seconds||0),Math.ceil((Date.now()-new Date(c.started_at).getTime())/1000)+5);
  const refund=Math.max(0,Number(c.granted_seconds||0)-used);
  const { data: closed } = await db.from("oracy_conversations").update({ended_at:new Date().toISOString(),used_seconds:used}).eq("id",id).is("ended_at",null).select("id");
  if(closed&&closed.length&&refund>0&&String(c.started_at).slice(0,7)===thisMonth()){
    const u=await usageRow(learner.id);u.conversation_seconds=Math.max(0,u.conversation_seconds-refund);await saveUsage(learner.id,u);
  }
  return json(req,{ok:true});
}

async function generateTts(req: Request, text: string, voice: string, instructions: string) {
  const body:any={ model: "gpt-4o-mini-tts", voice, input: text, response_format: "mp3" };
  if(instructions) body.instructions=instructions;
  let detail="";
  for(let attempt=0;attempt<3;attempt++){
    const r = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "Authorization": `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if(r.ok)return { ok: true as const, bytes: new Uint8Array(await r.arrayBuffer()) };
    try { detail = (await r.text()).slice(0, 500); } catch {}
    if(attempt===2||!(r.status===429||r.status>=500))break;
    const retrySeconds=Math.min(2,Math.max(.25,Number(r.headers.get("retry-after")||0)));
    await new Promise(resolve=>setTimeout(resolve,retrySeconds*1000*(attempt+1)));
  }
  console.error("ORACY_TTS_FAILED",detail);
  return { ok: false as const, response: json(req, { error: "TTS failed", detail }, 502) };
}

async function tts(req: Request, payload: any) {
  const text = String(payload?.text || "").trim();
  const voice = payload?.voice === "cedar" ? "cedar" : "marin";
  const instructions = String(payload?.instructions || "").trim().slice(0,700);
  const unitNo = Number(payload?.unit_no || 0);
  const sessionToken = String(payload?.session_token || "").trim();
  const adminToken = String(payload?.admin_token || "").trim();
  const passageId = String(payload?.passage_id || "").trim();
  if (!(await authorised(sessionToken,adminToken,unitNo))) return json(req, { error: "ORACY access required" }, 403);
  if (!text || text.length > 2000) return json(req, { error: "Invalid text" }, 400);

  if (passageId) {
    const { data: cached } = await db.from("oracy_audio_cache").select("audio_base64,content_type").eq("passage_id", passageId).maybeSingle();
    if (cached?.audio_base64) return new Response(unb64(cached.audio_base64), { headers: { ...cors(req), "Content-Type": cached.content_type || "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable", "X-Oracy-Audio": "cache" } });
  }

  const generated = await generateTts(req, text, voice, instructions);
  if (!generated.ok) return generated.response;
  if (passageId) await db.from("oracy_audio_cache").upsert({ passage_id: passageId, audio_base64: b64(generated.bytes), content_type: "audio/mpeg", created_at: new Date().toISOString() }, { onConflict: "passage_id" });
  return new Response(generated.bytes, { headers: { ...cors(req), "Content-Type": "audio/mpeg", "Cache-Control": passageId ? "public, max-age=31536000, immutable" : "no-store", "X-Oracy-Audio": passageId ? "generated-and-cached" : "dynamic" } });
}

async function transcribe(audio: File) {
  const fd = new FormData(); fd.append("model", "gpt-transcribe"); fd.append("file", audio, audio.name || "answer.webm");
  const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { "Authorization": `Bearer ${OPENAI_API_KEY}` }, body: fd });
  if (!r.ok) throw new Error("Transcription failed: " + (await r.text()).slice(0, 400));
  return String((await r.json()).text || "").trim();
}

function scoreLine(label:string,item:any){
  const score=Number(item?.score||0);
  const safeScore=score>=1&&score<=3?`${score}/3`:'Not scored';
  const comment=String(item?.comment||'').trim();
  return `${label}: ${safeScore}${comment?` — ${comment}`:''}`;
}

function norm(text:string){return String(text||'').toLowerCase().replace(/[’']/g,"'").replace(/[^a-z0-9'? ]+/g,' ').replace(/\s+/g,' ').trim();}
function markerHits(text:string){
  const t=norm(text);
  return UNIT1_MARKERS.filter(m=>t.includes(norm(m)));
}
function markerExample(marker:string){
  const examples:any={
    'you bet':'You bet! I use English every day.',
    'exactly':'Exactly! English helps me when I travel.',
    'oh yeah':'Oh yeah, I also watch videos in English.',
    'really':'Really? I did not know English was used there.',
    'you know what':'You know what? I use English most with my students.',
    'by the way':'By the way, Hindi is my native language.',
    'same here':'Same here. I also switch between Hindi and English.',
    'anyway':'Anyway, I want to keep improving my English.'
  };
  return examples[marker]||`${UNIT1_MARKER_LABELS[marker]||marker} ...`;
}


async function conversation(req: Request, form: FormData) {
  const audio = form.get("audio");
  const sessionToken = String(form.get("session_token") || "");
  const adminToken = String(form.get("admin_token") || "");
  const unitNo = Number(form.get("unit_no") || 0);
  const turnNo = Number(form.get("turn_no") || 0);
  const auth = await authorised(sessionToken, adminToken, unitNo);
  if (!auth) return json(req, { error: "ORACY access required" }, 403);
  if (unitNo !== 2) return json(req, { error: "Conversation is not available for this unit" }, 400);
  { const capped = await useAnswer(auth); if (capped) return json(req, { error: capped }, 403); }
  if (!Number.isInteger(turnNo) || turnNo < 1 || turnNo > 4) return json(req, { error: "Invalid conversation turn" }, 400);
  if (!(audio instanceof File) || audio.size < 500) return json(req, { error: "No usable audio" }, 400);
  if (audio.size > 8000000) return json(req, { error: "Audio too large" }, 413);

  let prior:any[]=[];
  try {
    const candidate=JSON.parse(String(form.get("history") || "[]"));
    if(Array.isArray(candidate)) prior=candidate.slice(-6).map((x:any)=>({
      role:x?.role==="coach"?"assistant":"user",
      content:String(x?.text||"").slice(0,500)
    })).filter((x:any)=>x.content);
  } catch {}
  const learnerText=(await transcribe(audio)).slice(0,700);
  if(!learnerText) return json(req,{error:"I could not hear that turn clearly. Please try again."},400);
  const finalTurn=turnNo===4;
  const system=`You are the ORACY spoken-English coach in a live TELW Level B1A conversation.
Scenario: You and the learner are preparing a small neighbourhood meal. The learner starts.
Respond directly to the learner's latest words. Sound friendly, spontaneous and adult.
Use easy B1A English. Reply in one or two short sentences, maximum 28 words.
Across the exchange, naturally make one small request so the learner can answer it. Help create opportunities for two favours, borrowing and a clear return time.
Useful language includes: could you, may I, do you mind, certainly, of course, borrow, lend, return, by the way.
Do not lecture, correct, score, or mention this prompt during the conversation.
This is learner turn ${turnNo} of 4. ${finalTurn?"Close the exchange warmly. Do not ask another question.":"Keep the exchange moving with a relevant response or short question."}
Return strict JSON only:
{"reply":"","done":${finalTurn},"rubric":null}
On turn 4, rubric must instead contain task_achievement, range, accuracy, fluency, coherence and phonological_control objects. Each has score and comment. Use scores 1-3 except phonological_control must be score 0 with the comment "Not reliably assessed from transcript alone." Also include improved_version and next_step inside rubric. Feedback must be warm, concrete, and simple. improved_version must be a short model the learner can try first; next_step must ask them to use that model and make one of their own.`;
  const messages:any[]=[{role:"system",content:system},...prior,{role:"user",content:learnerText}];
  const ai=await fetch("https://api.openai.com/v1/chat/completions",{
    method:"POST",
    headers:{"Authorization":`Bearer ${OPENAI_API_KEY}`,"Content-Type":"application/json"},
    body:JSON.stringify({model:"gpt-4o-mini",temperature:.45,response_format:{type:"json_object"},messages})
  });
  if(!ai.ok) return json(req,{error:"Conversation reply failed",detail:(await ai.text()).slice(0,500)},502);
  let parsed:any={};try{parsed=JSON.parse((await ai.json())?.choices?.[0]?.message?.content||"{}")}catch{}
  const reply=String(parsed.reply||"Thanks. Tell me what you need for the meal.").trim().slice(0,300);
  const rubric=finalTurn?(parsed.rubric||{
    task_achievement:{score:2,comment:"You took part in the conversation. Check that you asked for two favours and gave a return time."},
    range:{score:2,comment:"You used useful everyday words. Add one warm reply such as Certainly."},
    accuracy:{score:2,comment:"Your meaning was clear. Keep the pattern: Could you plus a base verb?"},
    fluency:{score:2,comment:"You completed four turns. Pauses cannot be judged reliably from the transcript alone."},
    coherence:{score:2,comment:"Your ideas were understandable. Put the favour, reason and return time in order."},
    phonological_control:{score:0,comment:"Not reliably assessed from transcript alone."},
    improved_version:"Certainly. Could you lend me a bowl, please? I'll return it tomorrow morning.",
    next_step:"Use that model, then change the object and return time."
  }):null;
  if(rubric){
    rubric.phonological_control={score:0,comment:"Not reliably assessed from transcript alone."};
    rubric.improved_version=String(rubric.improved_version||"Certainly. Could you lend me a bowl, please? I'll return it tomorrow morning.").slice(0,500);
    rubric.next_step=String(rubric.next_step||"Use that model, then make one sentence of your own.").slice(0,500);
  }
  return json(req,{learner_text:learnerText,reply,done:finalTurn,rubric});
}


const CONVERSATION_UNITS:any={
  2:{
    level:"B1A",
    title:"The Friendly Favour",
    scenario:"You and the learner are preparing a small neighbourhood meal. The learner starts.",
    goals:"Help the learner ask for two small favours, answer one request warmly, and say when a borrowed item will be returned.",
    language:"could you, may I, do you mind, certainly, of course, borrow, lend, return, by the way",
    model:"Certainly. Could you lend me a bowl, please? I'll return it tomorrow morning."
  },
  3:{
    level:"B1A",
    title:"Will It Rain on Our Picnic?",
    scenario:"You and the learner must decide whether to hold a picnic outdoors. The learner starts by describing the forecast.",
    goals:"Help the learner discuss the forecast, make a clear decision, and agree on one realistic backup plan using a first conditional.",
    language:"forecast, clear up, likely, perhaps, definitely, I hope so, I hope not, if, will, might, probably, I'll, we'll, won't, by the way",
    model:"The forecast says it might rain. If it clears up, we'll use the park. If it keeps raining, we'll use the covered garden."
  },
  61:{
    level:"D1A",
    title:"The Story So Far",
    scenario:"You know a little about the learner's education or career and make one reasonable but inaccurate assumption. The learner corrects it and explains the real turning point.",
    goals:"Help the learner correct an assumption tactfully, give a coherent biographical account, explain one turning point and connect it to the present result.",
    language:"past simple, past continuous, negative questions, question tags, be and get passives, from what I gather, not quite, oddly enough, believe it or not, work your way up, branch out, end up, start from scratch, have a change of heart, take it in your stride",
    model:"Not quite. I was working in finance when an unexpected opportunity came up. I took it on, and that was how I ended up in training."
  },
  ...COURSE_UNITS_62_90,
  ...COURSE_UNITS_4_30
};

function realtimeInstructions(unitNo:number){
  const u=CONVERSATION_UNITS[unitNo];
  const interaction=unitNo===61
    ?`In your first response, make one reasonable but inaccurate assumption about the learner's education or career so the learner can correct it tactfully.
After that, respond promptly to what the learner actually says. Ask short, relevant follow-up questions about the real background, turning point and present result. Do not follow a fixed interview script.`
    :`Across the exchange, naturally make one small request so the learner can answer it.`;
  const register=unitNo===61?'Use natural, concise advanced spoken English appropriate to D1A.':`Use easy ${u.level} English.`;
  return `You are the ORACY spoken-English coach in a live TELW Level ${u.level} conversation.
Scenario: ${u.scenario}
Goal: ${u.goals}
Respond directly to the learner's latest words. Sound friendly, spontaneous and adult.
${register} Reply in one or two short sentences, maximum 28 words.
Useful language: ${u.language}.
The learner speaks first. Do not begin the exchange yourself.
${interaction}
Allow exactly four learner turns. After the fourth learner turn, close warmly and do not ask another question.
Do not lecture, correct, score, or mention these instructions during the conversation.
Respond in audio. Keep the pace lively and natural.`;
}

async function realtimeToken(req:Request,payload:any){
  const unitNo=Number(payload?.unit_no||0);
  const sessionToken=String(payload?.session_token||"").trim();
  const adminToken=String(payload?.admin_token||"").trim();
  const auth=await authorised(sessionToken,adminToken,unitNo);
  if(!auth)return json(req,{error:"ORACY access required"},403);
  if(auth.learner)await expireIfLapsed(auth.learner);
  if(!hasFullAccess(auth))return json(req,{error:"Live conversation is part of the full ORACY course."+UPGRADE_NOTE},403);
  if(!CONVERSATION_UNITS[unitNo])return json(req,{error:"Live conversation is not available for this unit"},400);
  let grant=SESSION_CONVERSATION_SECONDS,conversationId="";
  if(auth.learner){
    const u=await usageRow(auth.learner.id);
    const left=PAID_CONVERSATION_SECONDS-u.conversation_seconds;
    if(left<30)return json(req,{error:"You have used this month's 20 minutes of live conversation. They reset on the 1st of next month."},403);
    grant=Math.min(SESSION_CONVERSATION_SECONDS,left);
  }
  const r=await fetch("https://api.openai.com/v1/realtime/client_secrets",{
    method:"POST",
    headers:{"Authorization":`Bearer ${OPENAI_API_KEY}`,"Content-Type":"application/json"},
    body:JSON.stringify({session:{
      type:"realtime",
      model:"gpt-realtime-2.1",
      instructions:realtimeInstructions(unitNo),
      audio:{
        input:{
          transcription:{model:"gpt-4o-mini-transcribe",language:"en"},
          turn_detection:{type:"server_vad",threshold:.45,prefix_padding_ms:300,silence_duration_ms:350,create_response:true,interrupt_response:true}
        },
        output:{voice:"cedar",speed:1.08}
      }
    }})
  });
  const d=await r.json().catch(()=>({}));
  if(!r.ok)return json(req,{error:"Live conversation token failed",detail:String(d?.error?.message||"").slice(0,500)},502);
  const secret=String(d?.value||d?.client_secret?.value||"");
  if(!secret)return json(req,{error:"OpenAI did not return a live conversation token"},502);
  if(auth.learner){
    const { data: conv } = await db.from("oracy_conversations").insert({learner_id:String(auth.learner.id),granted_seconds:grant}).select("id").single();
    conversationId=String(conv?.id||"");
    const u=await usageRow(auth.learner.id);u.conversation_seconds+=grant;await saveUsage(auth.learner.id,u);
  }
  return json(req,{client_secret:secret,expires_at:d?.expires_at||d?.client_secret?.expires_at||null,allowed_seconds:grant,conversation_id:conversationId});
}

async function conversationFeedback(req:Request,payload:any){
  const unitNo=Number(payload?.unit_no||0);
  const sessionToken=String(payload?.session_token||"").trim();
  const adminToken=String(payload?.admin_token||"").trim();
  const auth=await authorised(sessionToken,adminToken,unitNo);
  if(!auth)return json(req,{error:"ORACY access required"},403);
  if(!hasFullAccess(auth))return json(req,{error:"Live conversation is part of the full ORACY course."+UPGRADE_NOTE},403);
  const u=CONVERSATION_UNITS[unitNo];
  if(!u)return json(req,{error:"Conversation feedback is not available for this unit"},400);
  const raw=Array.isArray(payload?.history)?payload.history:[];
  const history=raw.slice(-12).map((x:any)=>({role:x?.role==="coach"?"Coach":"Learner",text:String(x?.text||"").slice(0,500)})).filter((x:any)=>x.text);
  const instruction=`Evaluate this short TELW Level ${u.level} spoken-English conversation.
Task: ${u.goals}
Transcript: ${history.map((x:any)=>x.role+": "+x.text).join("\n")}
Give warm, concrete, simple learner-facing feedback. Score task_achievement, range, accuracy, fluency and coherence from 1 to 3. Set phonological_control to score 0 because fine pronunciation cannot be assessed reliably from transcript alone. Include one short improved_version that the learner can try first and one next_step asking the learner to adapt it.
Return strict JSON only with keys task_achievement, range, accuracy, fluency, coherence, phonological_control, improved_version and next_step. Every scored key must contain score and comment.`;
  const r=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{"Authorization":`Bearer ${OPENAI_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({model:"gpt-4o-mini",temperature:.1,response_format:{type:"json_object"},messages:[{role:"user",content:instruction}]})});
  if(!r.ok)return json(req,{error:"Conversation feedback failed",detail:(await r.text()).slice(0,500)},502);
  let rubric:any={};try{rubric=JSON.parse((await r.json())?.choices?.[0]?.message?.content||"{}")}catch{}
  rubric.phonological_control={score:0,comment:"Not reliably assessed from transcript alone."};
  rubric.improved_version=String(rubric.improved_version||u.model).slice(0,500);
  rubric.next_step=String(rubric.next_step||"Use that model, then change the object and return time.").slice(0,500);
  return json(req,{rubric});
}

async function evaluate(req: Request, form: FormData) {
  const audio = form.get("audio");
  const prompt = String(form.get("prompt") || "");
  const sessionToken = String(form.get("session_token") || "");
  const adminToken = String(form.get("admin_token") || "");
  const unitNo = Number(form.get("unit_no") || 0);
  const auth = await authorised(sessionToken,adminToken,unitNo);
  if (!auth) return json(req, { error: "ORACY access required" }, 403);
  if (!(audio instanceof File) || audio.size < 500) return json(req, { error: "No usable audio" }, 400);
  if (audio.size > 8000000) return json(req, { error: "Audio too large" }, 413);
  { const capped = await useAnswer(auth); if (capped) return json(req, { error: capped }, 403); }
  const transcript = await transcribe(audio);
  const usedMarkers=unitNo===1?markerHits(transcript):[];
  const markerMin=unitNo===1?(prompt.toLowerCase().includes('35 to 50')||prompt.toLowerCase().includes('35–50')?2:1):0;
  const markerPassed=usedMarkers.length>=markerMin;
  const unusedMarkers=UNIT1_MARKERS.filter(m=>!usedMarkers.includes(m));
  const markerSuggestions=unusedMarkers.slice(0,Math.max(2,markerMin-usedMarkers.length)).map(m=>({item:UNIT1_MARKER_LABELS[m],example:markerExample(m)}));

  const standardShape=`Return strict JSON only with this shape:\n{\n  "cefr_estimate":"A2|A2+|B1|B1+|B2",\n  "task_achievement":{"score":1,"comment":""},\n  "range":{"score":1,"comment":""},\n  "accuracy":{"score":1,"comment":""},\n  "fluency":{"score":1,"comment":""},\n  "coherence":{"score":1,"comment":""},\n  "phonological_control":{"score":0,"comment":"Not reliably assessed from transcript alone."},\n  "suggested_vocabulary":[{"item":"","example":""},{"item":"","example":""},{"item":"","example":""},{"item":"","example":""},{"item":"","example":""}],\n  "next_step":"",\n  "improved_version":""\n}`;
  const unit3Instruction=`You are ORACY, a warm TELW Level B1A spoken-English coach for adults. Evaluate the learner's response, not their personality.\n\nTask: ${prompt}\nLearner transcript: ${transcript}\n\nIgnore coughs, accidental fragments and obvious transcription artefacts. Score task achievement, range, accuracy, provisional fluency and coherence from 1 to 3. Do not invent fine pronunciation evidence from a transcript: phonological_control must be 0 with the stated limitation.\n\nUnit 3 language: forecast, clear up, likely, perhaps, definitely, I hope so, I hope not, if + present with will, might, probably, I'll, we'll, won't, so that, By the way. Suggest exactly five useful Unit 3 words or phrases that would improve this response, each with a short model fragment. Give one practical next step and one improved version that keeps the learner's meaning. Keep every comment concrete and B1A-friendly.\n\n${standardShape}`;
  const later=CONVERSATION_UNITS[unitNo];
  const learnerUnitLabel=unitNo>=61&&unitNo<=90?`${later.level} Unit ${unitNo-60}`:`Unit ${unitNo}`;
  const laterUnitInstruction=later?`You are ORACY, a warm TELW Level ${later.level} spoken-English coach for adults. Evaluate the learner response, not their personality.\n\nTask: ${prompt}\nLearner transcript: ${transcript}\n\nIgnore coughs and transcription artefacts. Score task achievement, range, accuracy, provisional fluency and coherence from 1 to 3. Set phonological_control to 0 because transcript alone cannot prove fine sound detail.\n\n${learnerUnitLabel} language: ${later.language}. Suggest exactly five useful ${learnerUnitLabel} words or phrases, each with a short model fragment. Give one practical next step and one improved version. Keep comments concrete and ${later.level}-friendly.\n\n${standardShape}`:"";
  const instruction = unitNo===3?unit3Instruction:unitNo>=4&&later?laterUnitInstruction:`You are ORACY, a warm CEFR B1 spoken-English coach for adult learners. Evaluate the learner's RESPONSE, not their personality.\n\nTask: ${prompt}\nLearner transcript: ${transcript}\n\nImportant transcription rule: Ignore obvious non-linguistic noise, coughs, throat-clearing, accidental fragments, or transcription artefacts. Do not treat them as language errors.\n\nUse this CEFR-aligned ORACY rubric, with 1-3 scores where evidence exists:\n1 = below B1 task expectation; 2 = developing B1; 3 = secure B1 for this short task.\n- task_achievement: Did the learner answer the actual prompt and develop the required points?\n- range: Is there enough everyday vocabulary and some varied sentence patterns for B1?\n- accuracy: Is common grammar controlled well enough for the message to stay clear?\n- fluency: Give only a PROVISIONAL score based on how continuously and fully the transcript develops ideas. State that pauses cannot be judged reliably from transcript alone.\n- coherence: Are ideas linked in a clear sequence with connectors/discourse markers?\n- phonological_control: DO NOT invent pronunciation evidence from transcript. Return score 0 and say it is not reliably assessed from transcript alone.\n\nUnit 1 language bank has 13 vocabulary/discourse items. Core vocabulary: native language; official language; at least; almost; majority. Discourse markers: You bet!; Exactly!; Oh yeah!; Really?; You know what?; By the way; Same here; Anyway. Useful Unit 1 patterns: I use ... for -ing; I need ... to; I am learning ... to; so that I can.\n\nFor suggested_vocabulary, return EXACTLY five useful Unit 1 items/phrases that would improve THIS response. Prioritise items the learner did not use, including discourse markers where natural. Add one short model fragment for each.\n\nGive one clear next_step. Keep comments concrete and B1-friendly. Do not give a grammar lecture.\n\nGive one improved_version that keeps the learner's meaning and naturally uses some missed Unit 1 vocabulary and discourse markers.\n\n${standardShape}`;
  const r = await fetch("https://api.openai.com/v1/chat/completions", {method:"POST",headers:{"Authorization":`Bearer ${OPENAI_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({model:"gpt-4o-mini",temperature:0.1,response_format:{type:"json_object"},messages:[{role:"user",content:instruction}]})});
  if (!r.ok) return json(req, { error: "Evaluation failed", detail: (await r.text()).slice(0, 500) }, 502);
  const d = await r.json(); let parsed:any={}; try{parsed=JSON.parse(d?.choices?.[0]?.message?.content||"{}")}catch{}
  const vocab=Array.isArray(parsed.suggested_vocabulary)?parsed.suggested_vocabulary.slice(0,5):[];
  const vocabText=vocab.map((v:any)=>`${String(v?.item||'').trim()}${v?.example?` — ${String(v.example).trim()}`:''}`).filter(Boolean).join('\n');
  const markerText=unitNo===1?(markerPassed
    ?`Discourse-marker check: ✓ You used ${usedMarkers.map(m=>UNIT1_MARKER_LABELS[m]).join(', ')}.`
    :`Discourse-marker check: NOT YET. Use at least ${markerMin} marker${markerMin===1?'':'s'} in this recording. Try one of these:\n${markerSuggestions.map((m:any)=>`${m.item} — ${m.example}`).join('\n')}\nRecord yourself again until the marker check passes.`):'';
  const feedback=[
    markerText,
    `CEFR working estimate: ${String(parsed.cefr_estimate||'B1')}`,
    scoreLine('Task achievement',parsed.task_achievement),
    scoreLine('Range',parsed.range),
    scoreLine('Accuracy',parsed.accuracy),
    scoreLine('Fluency',parsed.fluency),
    scoreLine('Coherence',parsed.coherence),
    `Phonological control: Not scored — ${String(parsed?.phonological_control?.comment||'Not reliably assessed from transcript alone.')}`,
    vocabText?`5 Unit ${unitNo>=3?unitNo:'1'} words/phrases to try next:\n${vocabText}`:'',
    parsed.next_step?`Next step: ${String(parsed.next_step).trim()}`:''
  ].filter(Boolean).join('\n\n');
  return json(req,{transcript,feedback,improved:String(parsed.improved_version||transcript),rubric:parsed,marker_check:{required:markerMin,used:usedMarkers.map(m=>UNIT1_MARKER_LABELS[m]),passed:markerPassed,suggestions:markerSuggestions},needs_retry:unitNo===1&&!markerPassed});
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  if (req.headers.get("x-oracy-client") !== CLIENT_ID) return json(req, { error: "Not allowed" }, 403);
  if (!OPENAI_API_KEY) return json(req, { error: "Voice service not configured" }, 503);
  try {
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("multipart/form-data")) { const form=await req.formData(); const act=String(form.get("action")||"evaluate"); if(act==="talk") return await talk(req,form); return act==="conversation" ? await conversation(req,form) : await evaluate(req,form); }
    const payload = await req.json();
    if (payload?.action === "tts") return await tts(req, payload);
    if (payload?.action === "realtime-token") return await realtimeToken(req, payload);
    if (payload?.action === "conversation-feedback") return await conversationFeedback(req, payload);
    if (payload?.action === "plan") return await plan(req, payload);
    if (payload?.action === "upgrade-order") return await upgradeOrder(req, payload);
    if (payload?.action === "upgrade-verify") return await upgradeVerify(req, payload);
    if (payload?.action === "conversation-end") return await conversationEnd(req, payload);
    if (payload?.action === "register") return await register(req, payload);
    if (payload?.action === "talk-feedback") return await talkFeedback(req, payload);
    return json(req, { error: "Unknown action" }, 400);
  } catch (e) { return json(req, { error: "Request failed", detail: String(e?.message || e).slice(0, 500) }, 500); }
});
