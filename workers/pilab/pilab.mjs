// PI Lab Units (Personal Interview Skills): clarionprep.com/pi-lab/units/
// Standards (Manu, Dec 2026) — apply to every question in every unit of the book:
// strict good / needs more / missing per TELW part; avoid-list costs a mark; no full part = 5 max;
// plans use the learner's own facts with ___ blanks and questions, never stock reasons or invented facts;
// never start with or mention the learner's name; feedback speaks to the learner as "you".
// New units only add a data file (questions with want / how / avoid / min / max) and an entry in UNITS.
// Pages live in /pi-lab/units/ and are opened by the same PI Lab access as the rest of /pi-lab/
// (paid, institutional or administrator). This module only serves the API at /pi-lab/units/api.
// The AI work happens here with the Worker's OPENAI_API_KEY (or PILAB_OPENAI_API_KEY when set).
import {UNIT1} from './unit1.mjs';
import {handleAdminGateway} from '../../admin-browser-gateway.js';

const ASCENT_URL='https://vtqatrhwfvzyodiftvkc.supabase.co';
const ASCENT_KEY='sb_publishable_IJJ9AW79DhOsWlsPK_8pkg_q5Fh7643';
const ADMIN_VALIDATE=ASCENT_URL+'/rest/v1/rpc/ascent_admin_trainer_entry_list';
const CHAT_MODEL='gpt-4.1-mini';
const UNITS={1:UNIT1};
const MAX_ATTEMPTS=3;
const DEFAULT_LIMIT=150; // AI actions per learner per calendar month (each attempt, question or model answer = 1)
const INTERVIEWER_VOICE='cedar';

export async function handlePiLabUnits(request,env){
  const url=new URL(request.url);
  if(url.pathname!=='/pi-lab/units/api')return null;
  const host=url.hostname;
  if(host!=='clarionprep.com'&&host!=='www.clarionprep.com'&&!host.endsWith('.workers.dev'))return new Response('Not found',{status:404});
  if(request.method!=='POST')return json({error:'POST required'},405);
  // Same access rule as every PI Lab page: the gateway returns null when access is allowed.
  const denied=await handleAdminGateway(request.clone());
  if(denied)return json({error:'Please open PI Lab again from your ClarionPrep account.'},403);
  if(env.PILAB_OPENAI_API_KEY)env={...env,OPENAI_API_KEY:env.PILAB_OPENAI_API_KEY};
  if(!env.OPENAI_API_KEY)return json({error:'The AI key is not set on this Worker.'},503);
  try{return await api(request,env)}catch(e){return json({error:'Something went wrong. Please try again.',detail:String(e?.message||e).slice(0,300)},500)}
}

async function api(request,env){
  const who=await learnerKey(request);
  const ct=request.headers.get('content-type')||'';
  if(ct.includes('multipart/form-data')){
    const form=await request.formData();
    const unit=UNITS[Number(form.get('unit')||1)];if(!unit)return json({error:'Unknown unit'},400);
    if(String(form.get('action')||'')!=='attempt')return json({error:'Unknown action'},400);
    return attempt(env,who,unit,form);
  }
  const body=await request.json().catch(()=>({}));
  const unit=UNITS[Number(body.unit||1)];if(!unit)return json({error:'Unknown unit'},400);
  if(body.action==='unit')return json({...publicUnit(unit),usage:await usage(env,who)});
  if(body.action==='tts')return speech(env,new URL(request.url).origin,String(body.text||''));
  if(body.action==='ask')return ask(env,who,unit,body);
  if(body.action==='model')return model(env,who,unit,body);
  return json({error:'Unknown action'},400);
}

function publicUnit(u){
  return {no:u.no,title:u.title,maxAttempts:MAX_ATTEMPTS,
    questions:u.questions.map(q=>({id:q.id,q:q.q,want:q.want,how:q.how,min:q.min,max:q.max})),
    answers:u.answers};
}

// ---------- learner identity and the monthly limit
async function learnerKey(request){
  const c=request.headers.get('cookie')||'';
  const admin=readCookie(c,'clarion_admin_session');
  if(admin&&await validAdmin(admin))return {admin:true,key:'admin'};
  const tok=readCookie(c,'clarion_ent_PI_LAB')||readCookie(c,'clarion_internal_PI_LAB')||readCookie(c,'clarion_public_session')||'anon';
  return {admin:false,key:(await sha(tok)).slice(0,32)};
}
const month=()=>new Date().toISOString().slice(0,7);
let tableReady=false;
async function db(env){
  if(!env.TEAM_DB)return null;
  if(!tableReady){await env.TEAM_DB.prepare('CREATE TABLE IF NOT EXISTS pilab_usage(key TEXT,month TEXT,used INTEGER,PRIMARY KEY(key,month))').run();tableReady=true}
  return env.TEAM_DB;
}
function limitOf(env){const n=Number(env.PILAB_MONTHLY_LIMIT||DEFAULT_LIMIT);return n>0?n:DEFAULT_LIMIT}
async function usage(env,who){
  if(who.admin)return {used:0,limit:null};
  const d=await db(env);if(!d)return {used:0,limit:limitOf(env)};
  const r=await d.prepare('SELECT used FROM pilab_usage WHERE key=? AND month=?').bind(who.key,month()).first();
  return {used:Number(r?.used||0),limit:limitOf(env)};
}
async function spend(env,who){
  if(who.admin)return null;
  const u=await usage(env,who);
  if(u.used>=u.limit)return json({error:`You have used all ${u.limit} practice turns for this month. They start again on the 1st.`,usage:u},429);
  const d=await db(env);
  if(d)await d.prepare('INSERT INTO pilab_usage(key,month,used) VALUES(?,?,1) ON CONFLICT(key,month) DO UPDATE SET used=used+1').bind(who.key,month()).run();
  return null;
}

// ---------- the learner's profile (resume + target job), sent from the browser each time
function profile(src){
  const resume=String(src.resume||'').trim().slice(0,6000);
  const job=String(src.job||'').trim().slice(0,300);
  return {resume,job,text:`Target job: ${job||'(not given)'}\nResume:\n${resume||'(not given)'}`};
}

const FRAMEWORK=`The TELW Framework of Response has four parts:
1. Answer: the main point in the first sentence.
2. Explain: why or how, in one or two sentences.
3. Prove: one real example – what happened, what the candidate did, and the result.
4. Link: connect it to the job.
For "Tell me about yourself" the parts are Now (who you are today), Before (only what matters for the job), Proof (one short story) and Next (why this job).
For "Walk me through your resume" the candidate goes in order; for each stop says what, why and what they got from it; explains each move; and ends with a link to this job.`;

// ---------- 1. The app asks, the learner answers (3 attempts)
async function attempt(env,who,unit,form){
  const q=unit.questions.find(x=>x.id===String(form.get('qid')||''));if(!q)return json({error:'Unknown question'},400);
  const no=Math.min(MAX_ATTEMPTS,Math.max(1,Number(form.get('attempt')||1)));
  const audio=form.get('audio');
  if(!(audio instanceof File)||audio.size<1500)return json({error:'I couldn’t hear anything. Press Record, answer, then press Stop.'},400);
  if(audio.size>9000000)return json({error:'That recording is too long. Keep your answer under three minutes.'},413);
  const secs=Math.max(0,Math.min(600,Math.round(Number(form.get('seconds')||0))));
  const stop=await spend(env,who);if(stop)return stop;
  const said=(await transcribe(env,audio)).trim();
  if(said.split(/\s+/).length<5)return json({error:'I couldn’t hear enough of your answer. Please try again, a little closer to the microphone.'},400);
  const prof=profile(Object.fromEntries(form));
  let prev=[];try{prev=JSON.parse(String(form.get('previous')||'[]')).slice(-2)}catch{}
  const system=`You are an experienced TELW interview trainer in India checking a fresher's spoken answer in an HR interview practice app. The text comes from speech recognition: ignore spelling, punctuation and capital letters, and never comment on pronunciation or accent.
${FRAMEWORK}
Question: "${q.q}"
What the interviewer wants to know: ${q.want}
How to answer: ${q.how}
Things to avoid in this answer: ${q.avoid}; and, for every question, starting with or stating your own name (the interviewer already knows it)
Judge each of the four parts strictly, as a real interviewer would:
- "good": the part is clearly there and does its job.
   Answer = the main point in the first sentence (for "Tell me about yourself": who the candidate is NOW – degree, role or main strength – not just their name).
   Explain = why or how, adding something new.
   Prove = ONE specific example with the details an interviewer believes: where it happened, what the candidate personally did, and a result (a number if possible).
   Link = a clear connection to THIS job or company.
- "weak": the part is there but thin or vague (e.g. only a name, a claim like "I sold 20% more" with no where/what/how, a link like "I can do that in your company also").
- "missing": not there.
For each part give a short "note" (under 25 words) saying what is good or exactly what to add, and quote the candidate's own words if the part is there. Write every note, tip, plan line and comment directly to the learner as "you" and "your" – never "the candidate", "he", "she" or "they".
Then judge "focus" from 0 to 2: 2 = everything relevant and nothing to avoid; 1 = some padding or one thing to avoid; 0 = mostly off the point.
The answer lasted ${secs} seconds; the target is ${q.min}–${q.max} seconds.
${secs<q.min?`It is too short. In "length_tip" give 2 or 3 concrete things to ADD, each saying which part it goes in and what to say, using facts from the candidate's resume (for example: "In Prove, say where you sold – which shop or company – and how you did it").`:secs>q.max?`It is too long. In "length_tip" say what to cut or shorten (2 or 3 points).`:'Length is fine: leave "length_tip" empty.'}
Write a "plan" for the next try, one line per part. Each line has a short instruction, then a starter sentence with blanks (___) for the learner to fill from their own life, and, where a fact is missing, one question that helps them find it. Use their real facts (from the resume and what they said) in the starter; put ___ wherever only they can know the answer. Follow these shapes:
- answer: "Don't start with your name – they already know it. Start with what you are now: '<their degree/role from the resume>, and I ___.'"
- explain: the reason must come from what the learner is ABLE to do, in this shape: "Say what you are able to do that makes you enjoy it: 'I enjoy <activity> because I'm able to ___.' Ask yourself: <one question that helps them find their own real reason>." Never supply a ready-made reason (no stock phrases like "solving customer problems" or "building strong relationships") unless the learner said it.
- prove: ask for the definite steps they took, in order, and the result: "Describe the steps you took: 'At <place>, first I ___, then I ___, and <result they gave>.'" If they gave a result but no steps, ask what exactly they did.
- link: show the difference their steps made, then connect it to the job: "Show what changed because of you: 'Without these steps, <result> would have been only ___, because ___. In this <job>, I'll ___.'"
Never invent facts, reasons, steps, numbers or results that are not in the resume or the answer. Never start a plan line with the candidate's name.
These shapes are written for "Tell me about yourself". For other questions, keep the same idea and adapt the wording: the main point first, the learner's OWN reason (what they are able to do, never a stock reason), the definite steps they took with the result, and the difference they made linked to this job. For a weakness, the steps are what they are doing to improve, and the link is how it is going.
Write for a B1 learner: plain words, short sentences, no jargon. Speak to the learner as "you".
${prev.length?'Earlier attempts at this question (to say whether this one is better):\n'+prev.map((p,i)=>`Attempt ${i+1}: ${String(p).slice(0,700)}`).join('\n'):''}
Return strict JSON only:
{"parts":{"answer":{"status":"missing","quote":"","note":""},"explain":{"status":"missing","quote":"","note":""},"prove":{"status":"missing","quote":"","note":""},"link":{"status":"missing","quote":"","note":""}},"focus":0,"avoided":"","well":"","length_tip":[""],"plan":{"answer":"","explain":"","prove":"","link":""},"progress":""}
- avoided: if they said something from the "things to avoid" list, name it briefly; else empty.
- well: one specific thing they did well, quoting them.
- progress: if there were earlier attempts, one short sentence on what improved or did not; else empty.`;
  const user=`${prof.text}\n\nThe candidate's spoken answer (${secs} seconds):\n${said}`;
  const out=await chatJson(env,[{role:'system',content:system},{role:'user',content:user}],0.2,1200);
  const P=out.parts||{},PL=out.plan||{};
  const parts={},plan={};let partScore=0;
  for(const k of ['answer','explain','prove','link']){
    const st=['good','weak','missing'].includes(P[k]?.status)?P[k].status:'missing';
    parts[k]={status:st,done:st!=='missing',quote:st!=='missing'?String(P[k]?.quote||'').slice(0,300):'',note:String(P[k]?.note||'').slice(0,250)};
    partScore+=st==='good'?2:st==='weak'?1:0;
    plan[k]=String(PL[k]||'').slice(0,300);
  }
  const lengthScore=secs>=q.min&&secs<=q.max?2:(secs>=q.min*0.75&&secs<=q.max*1.25?1:0);
  const focus=Math.max(0,Math.min(2,Math.round(Number(out.focus)||0)));
  // 10 marks: each part good 2 / weak 1 / missing 0, plus length and focus (each 0–2, halved together to 0–2).
  let score=Math.min(10,partScore+Math.floor((lengthScore+focus)/2));
  if(String(out.avoided||'').trim())score-=1; // anything from the "avoid" list costs a mark
  if(Object.values(parts).every(x=>x.status!=='good'))score=Math.min(score,5); // no part fully done: 5 at most
  score=Math.max(0,score);
  const lengthNote=secs<q.min*0.75?`Too short: ${secs} seconds. Aim for ${q.min}–${q.max}.`:secs>q.max*1.25?`Too long: ${secs} seconds. Aim for ${q.min}–${q.max}.`:secs<q.min?`A little short: ${secs} seconds. Aim for ${q.min}–${q.max}.`:secs>q.max?`A little long: ${secs} seconds. Aim for ${q.min}–${q.max}.`:`Good length: ${secs} seconds.`;
  const lengthTips=(Array.isArray(out.length_tip)?out.length_tip:[out.length_tip]).map(x=>String(x||'').trim()).filter(Boolean).slice(0,3).map(x=>x.slice(0,250));
  return json({attempt:no,you:said,seconds:secs,score,parts,lengthNote,lengthTips,plan,
    avoided:String(out.avoided||'').slice(0,200),well:String(out.well||'').slice(0,400),
    progress:String(out.progress||'').slice(0,300),
    last:no>=MAX_ATTEMPTS,usage:await usage(env,who)});
}

// ---------- model answer from the learner's own resume (shown after the third attempt, or for "Ask")
async function modelAnswer(env,question,prof,guide){
  const system=`You write model answers for a fresher's HR interview in India, using the TELW Framework of Response.
${FRAMEWORK}
${guide?`For this question: ${guide}`:''}
Rules:
- Use ONLY facts from the candidate's resume and target job below. Never invent companies, numbers, awards, experiences, methods or results. Do not add how something happened (for example "I listened to their concerns" or "I tailored my pitch") unless the resume says so, and do not work out new numbers such as percentages.
- Never give a ready-made reason, method or step that is not in the resume (no stock phrases like "I like solving customer problems"). Where the resume does not give the real reason or the steps, write that part with ___ blanks and say in "missing" what to add.
- Each part says something new: Explain gives the reason or how, Prove gives the one example from the resume, Link connects to the job. Never repeat the same example in two parts.
- If the resume has no fact for a part, keep that part short and general, and put a note in "missing" telling the learner which fact from their own life to add (for example "Add what you actually did to convince the shops").
- Never start with or mention the candidate's own name: the interviewer already knows it.
- Natural spoken English at B1+ level, first person, the way a confident young professional talks. No fancy words, no clichés like "passionate", "synergy" or "go-getter".
- About 60–90 seconds when spoken (120–200 words), unless the question needs less.
Return strict JSON only: {"answer":"","explain":"","prove":"","link":"","missing":""}
- Each field holds the exact sentences for that part, in order. Together they make the full answer.`;
  const out=await chatJson(env,[{role:'system',content:system},{role:'user',content:`${prof.text}\n\nInterview question: ${question}`}],0.5,700);
  const f=k=>String(out[k]||'').trim().slice(0,700);
  return {parts:{answer:f('answer'),explain:f('explain'),prove:f('prove'),link:f('link')},missing:String(out.missing||'').slice(0,300)};
}

async function model(env,who,unit,body){
  const q=unit.questions.find(x=>x.id===String(body.qid||''));if(!q)return json({error:'Unknown question'},400);
  if(!who.admin&&Number(body.attempts||0)<MAX_ATTEMPTS)return json({error:'The model answer opens after your third attempt.'},403);
  const stop=await spend(env,who);if(stop)return stop;
  const m=await modelAnswer(env,q.q,profile(body),`${q.want} ${q.how} Avoid: ${q.avoid}.`);
  return json({...m,usage:await usage(env,who)});
}

// ---------- 2. The learner asks, the app answers
async function ask(env,who,unit,body){
  const question=String(body.question||'').trim().slice(0,300);
  if(question.length<6)return json({error:'Type an interview question first.'},400);
  const check=await chatJson(env,[{role:'system',content:'Decide if the text is a question an interviewer might ask a candidate in a job interview (HR, behavioural, situational, motivation, company or career questions all count; technical subject questions also count). Return strict JSON only: {"interview":true,"why":""}'},{role:'user',content:question}],0,60);
  if(check.interview===false)return json({error:'Please ask a job-interview question, like "Why should we hire you?"'},400);
  const stop=await spend(env,who);if(stop)return stop;
  const known=unit.questions.find(x=>x.q.toLowerCase().replace(/[^a-z ]/g,'')===question.toLowerCase().replace(/[^a-z ]/g,''));
  const m=await modelAnswer(env,question,profile(body),known?`${known.want} ${known.how} Avoid: ${known.avoid}.`:'');
  const guide=await chatJson(env,[{role:'system',content:'For the job-interview question given, say in plain B1 English what the interviewer really wants to find out (under 15 words) and the one biggest mistake candidates make (under 15 words). Return strict JSON only: {"want":"","mistake":""}'},{role:'user',content:question}],0.2,120);
  return json({question,...m,want:String(known?.want||guide.want||'').slice(0,200),mistake:String(guide.mistake||'').slice(0,200),usage:await usage(env,who)});
}

// ---------- AI helpers
async function chatJson(env,messages,temperature,max){
  const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+env.OPENAI_API_KEY,'content-type':'application/json'},
    body:JSON.stringify({model:env.PILAB_MODEL||CHAT_MODEL,temperature,max_tokens:max,response_format:{type:'json_object'},messages})});
  if(!r.ok)throw new Error('AI provider HTTP '+r.status);
  const d=await r.json();
  try{return JSON.parse(d?.choices?.[0]?.message?.content||'{}')}catch{return {}}
}
async function transcribe(env,audio){
  for(const model of ['gpt-4o-mini-transcribe','whisper-1']){
    const f=new FormData();
    f.append('file',audio,audio.name||'answer.webm');
    f.append('model',model);
    f.append('language','en');
    f.append('prompt','Umm, so, I am, uh, a fresher. Like, I did my MBA.');
    const r=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{authorization:'Bearer '+env.OPENAI_API_KEY},body:f});
    if(r.ok){const d=await r.json().catch(()=>({}));return String(d.text||'').slice(0,4000)}
  }
  throw new Error('Transcription failed');
}
const ACCENT='You are an HR manager in an office in New Delhi, asking a candidate an interview question. Speak English with a natural, educated Indian accent, not American or British. Sound friendly but professional, at a calm, clear pace.';
async function speech(env,origin,text){
  text=text.trim().slice(0,300);if(!text)return json({error:'No text'},400);
  const key=new Request(origin+'/pi-lab/units/__tts/'+await sha('v1|'+text));
  const cache=globalThis.caches?.default;
  try{const hit=cache&&await cache.match(key);if(hit)return hit}catch{}
  let bytes=null;
  // Try each key the Worker has (the WC key is known to work for speech), each with the new voice then the older one.
  const keys=[...new Set([env.OPENAI_API_KEY,env.WC_OPENAI_API_KEY].filter(Boolean))];
  outer:for(const k of keys)for(const body of [{model:'gpt-4o-mini-tts',voice:INTERVIEWER_VOICE,input:text,response_format:'mp3',instructions:ACCENT},{model:'tts-1',voice:'onyx',input:text,response_format:'mp3'}]){
    const r=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{authorization:'Bearer '+k,'content-type':'application/json'},body:JSON.stringify(body)});
    if(r.ok){bytes=new Uint8Array(await r.arrayBuffer());break outer}
  }
  if(!bytes)return json({error:'The audio could not be made.'},502);
  const res=new Response(bytes,{headers:{'content-type':'audio/mpeg','cache-control':'public, max-age=2592000'}});
  try{if(cache)await cache.put(key,res.clone())}catch{}
  return res;
}

async function sha(s){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join('')}
async function validAdmin(token){
  try{const r=await fetch(ADMIN_VALIDATE,{method:'POST',headers:{apikey:ASCENT_KEY,authorization:'Bearer '+ASCENT_KEY,'content-type':'application/json'},body:JSON.stringify({p_session_token:token})});
    if(!r.ok)return false;const p=await r.json();const x=Array.isArray(p)?p[0]:p;return Boolean(x&&x.ok===true)}catch{return false}
}
function readCookie(h,name){const m=h.match(new RegExp('(?:^|;\\s*)'+name+'=([^;]+)'));return m?decodeURIComponent(m[1]):''}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}})}
