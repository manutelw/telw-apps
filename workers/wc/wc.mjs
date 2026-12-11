// Workplace Conversations Online (WC). Learners sign up at /wc/start/ (see learners.mjs); the TELW administrator can open everything.
// Pages and assets live in /wc/; the AI work happens here, with the Worker's OPENAI_API_KEY.
import {UNIT1} from './unit1.mjs';
import {auth,adminApi,learnerFor,deviceOf} from './learners.mjs';

const ASCENT_URL='https://vtqatrhwfvzyodiftvkc.supabase.co';
const ASCENT_KEY='sb_publishable_IJJ9AW79DhOsWlsPK_8pkg_q5Fh7643';
const ADMIN_VALIDATE=ASCENT_URL+'/rest/v1/rpc/ascent_admin_trainer_entry_list';
const CHAT_MODEL='gpt-4.1-mini';
const UNITS={1:UNIT1};

export async function handleWc(request,env){
  const url=new URL(request.url);
  const p=url.pathname;
  if(!(p==='/wc'||p.startsWith('/wc/')))return null;
  const host=url.hostname;
  if(host!=='clarionprep.com'&&host!=='www.clarionprep.com')return new Response('Not found',{status:404});
  if(p==='/wc')return Response.redirect(url.origin+'/wc/',302);
  if(p==='/wc/start'||p==='/wc/admin')return Response.redirect(url.origin+p+'/',302);
  // Open to everyone: the sign-up page, its script and styles, and the sign-up API.
  const PUBLIC=new Set(['/wc/start/','/wc/start/start.js','/wc/wc.css','/wc/img/logo.png']);
  if(p==='/wc/auth'){
    if(request.method!=='POST')return json({error:'POST required'},405);
    try{return await auth(request,env)}catch(e){return json({error:'Something went wrong. Please try again.',detail:String(e?.message||e).slice(0,200)},500)}
  }
  if(PUBLIC.has(p)){
    const [,setDev]=deviceOf(request);
    return asset(request,env,setDev);
  }
  const token=readCookie(request.headers.get('cookie')||'','clarion_admin_session');
  const admin=token?await validAdmin(token):false;
  if(p==='/wc/admin/'||p==='/wc/admin-api'){
    if(!admin)return p==='/wc/admin-api'?json({error:'Administrator only.'},401):new Response(gatePage(),{status:401,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}});
    if(p==='/wc/admin-api')return adminApi(request,env);
    return asset(request,env,null);
  }
  const ok=admin||Boolean(await learnerFor(request,env));
  if(!ok){
    if(p==='/wc/api')return json({error:'Please sign in again.'},401);
    return Response.redirect(url.origin+'/wc/start/',302);
  }
  if(p==='/wc/api'){
    if(request.method!=='POST')return json({error:'POST required'},405);
    try{return await api(request,env)}catch(e){return json({error:'Something went wrong. Please try again.',detail:String(e?.message||e).slice(0,300)},500)}
  }
  return asset(request,env,null);
}

async function asset(request,env,setCookie){
  const res=await env.ASSETS.fetch(request);
  const headers=new Headers(res.headers);
  headers.set('cache-control','no-store');
  headers.set('x-robots-tag','noindex, nofollow');
  if(setCookie)headers.append('set-cookie',setCookie);
  return new Response(res.body,{status:res.status,headers});
}

async function api(request,env){
  // WC uses its own key when set (WC_OPENAI_API_KEY), else the Worker's shared key.
  if(env.WC_OPENAI_API_KEY)env={...env,OPENAI_API_KEY:env.WC_OPENAI_API_KEY};
  if(!env.OPENAI_API_KEY)return json({error:'The AI key is not set on this Worker.'},503);
  const ct=request.headers.get('content-type')||'';
  if(ct.includes('multipart/form-data')){
    const form=await request.formData();
    const action=String(form.get('action')||'');
    const unit=UNITS[Number(form.get('unit')||1)];
    if(!unit)return json({error:'Unknown unit'},400);
    const audio=form.get('audio');
    if(!(audio instanceof File)||audio.size<800)return json({error:'I couldn’t hear anything. Press the button, speak, then press it again.'},400);
    if(audio.size>8000000)return json({error:'That recording is too long. Keep each turn under a minute.'},413);
    const said=(await transcribe(env,audio)).trim();
    if(!said)return json({error:'I couldn’t hear that clearly. Please try again.'},400);
    if(action==='turn')return turn(env,unit,form,said);
    if(action==='drill')return drill(env,unit,form,said);
    return json({error:'Unknown action'},400);
  }
  const body=await request.json().catch(()=>({}));
  const unit=UNITS[Number(body.unit||1)];
  if(!unit)return json({error:'Unknown unit'},400);
  if(body.action==='unit')return json(publicUnit(unit));
  if(body.action==='tts')return speech(env,new URL(request.url).origin,String(body.text||''),String(body.voice||'marin'),String(body.style||''));
  if(body.action==='feedback')return feedback(env,unit,body);
  return json({error:'Unknown action'},400);
}

function publicUnit(u){
  return {
    no:u.no,title:u.title,voices:u.voices,checklist:u.checklist,
    steps:u.steps.map(s=>({id:s.id,title:s.title,pic:s.pic,story:s.story,dialogue:s.dialogue,questions:s.questions,
      play:{setting:s.play.setting,goal:s.play.goal,aiOpens:s.play.aiOpens,opening:s.play.opening||'',targets:s.play.targets.map(t=>({id:t.id,label:t.label,ex:t.ex})),hints:s.play.hints}})),
    drills:u.drills.map(d=>d[0]),
    cards:u.cards.map(c=>({id:c.id,title:c.title,where:c.where,who:c.who,aim:c.aim,voice:c.voice,maxTurns:c.maxTurns}))
  };
}

function scene(unit,kind,id){
  if(kind==='card'){const c=unit.cards.find(x=>x.id===id);if(!c)return null;return {name:'the other person',voice:c.voice,maxTurns:c.maxTurns,endLine:c.endLine||'',
    brief:`${c.persona}\nSituation: ${c.where} ${c.who}\nThe learner's aim: ${c.aim}`,trap:''}}
  const s=unit.steps.find(x=>x.id===id);if(!s)return null;
  return {name:'Priya',voice:unit.voices.Priya,maxTurns:8,endLine:'',brief:`${s.play.persona}\nSituation: ${s.play.setting}`,trap:s.play.trap||''};
}

function history(form){
  try{const h=JSON.parse(String(form.get('history')||'[]'));return Array.isArray(h)?h.slice(-16).map(x=>({role:x?.who==='ai'?'assistant':'user',content:String(x?.text||'').slice(0,600)})).filter(x=>x.content):[]}catch{return []}
}

async function turn(env,unit,form,said){
  const kind=String(form.get('kind')||'step'),id=String(form.get('id')||'');
  const sc=scene(unit,kind,id);if(!sc)return json({error:'Unknown scene'},400);
  const turnNo=Math.max(1,Number(form.get('turn_no')||1));
  const last=turnNo>=sc.maxTurns;
  const system=`You are acting in a spoken-English practice scene for adult learners at about B1 level. Stay fully in character as ${sc.name}.
${sc.brief}
${sc.trap?'Special moment for this scene: '+sc.trap:''}
Rules:
- Never mention being an AI, a lesson, a coach, targets or scores. Never correct the learner's English.
- Speak at B1 level: everyday words, short sentences, under 15 words each, at most two or three sentences per turn.
- Let the learner lead. Answer what they said, add one small detail, then stop. Ask a question only if the learner gave a one-word answer or seems stuck.
- If the learner's words make no sense, ask them politely to say it again.
- If the learner ends the conversation (says goodbye), reply with a warm short goodbye and set "end" to true.
${last?(sc.endLine?`- This is the last turn: end the scene now with "${sc.endLine}" plus a short goodbye, and set "end" to true.`:'- This is the last turn: close the conversation warmly in one or two sentences, and set "end" to true.'):''}
Return strict JSON only: {"reply":"","end":false,"mumble":false,"pause":false}`;
  const msgs=[{role:'system',content:system},...history(form),{role:'user',content:said}];
  const out=await chatJson(env,msgs,0.6,220);
  const reply=String(out.reply||'Sorry, could you say that again?').trim().slice(0,400);
  const mumble=Boolean(out.mumble),pause=Boolean(out.pause),end=Boolean(out.end)||last;
  const style=mumble?'You are in a very noisy canteen. Say the place names quickly and quietly, swallowing the words, so they are hard to catch.':'Speak warmly and naturally, at a relaxed pace. Read the whole text.';
  const audio=await ttsBytes(env,reply,sc.voice,style);
  return json({you:said,reply,end,mumble,pause,audio:audio?b64(audio):null});
}

async function feedback(env,unit,body){
  const kind=body.kind==='card'?'card':'step',id=String(body.id||'');
  const h=Array.isArray(body.history)?body.history.slice(-30):[];
  const learnerLines=h.filter(x=>x?.who!=='ai').map(x=>String(x?.text||'').slice(0,600)).filter(Boolean);
  if(learnerLines.length<1)return json({error:'Say at least one thing first.'},400);
  const transcript=h.map(x=>(x?.who==='ai'?'Other person: ':'Learner: ')+String(x?.text||'').slice(0,600)).join('\n');
  let items,extra='';
  if(kind==='card'){items=unit.checklist.map((t,i)=>({id:'c'+(i+1),label:t,ex:''}))}
  else{const s=unit.steps.find(x=>x.id===id);if(!s)return json({error:'Unknown scene'},400);items=s.play.targets;
    if(id==='s3')extra='\nAlso check: did the learner end the chat abruptly (a goodbye with no signal and no reason)? Put true or false in "abrupt".';}
  const list=items.map(t=>`${t.id}: ${t.label}${t.ex?` (for example: ${t.ex})`:''}`).join('\n');
  const system=`You are an experienced, kind TELW trainer checking a learner's side of a spoken practice conversation. The text comes from speech recognition: ignore punctuation, spelling and capital letters, and never comment on pronunciation.
Check each item below. An item counts as done when the learner said ANY words that do the same job at a sensible moment, not only the example phrase. It does not count if it came at the wrong moment (for example, a goodbye in the first turn).
Items:
${list}${extra}
Write for a B1 learner: plain words, short sentences, no grammar terms. Speak to the learner as "you".
Return strict JSON only:
{"items":[{"id":"","done":true,"quote":""}],"well":"","next":"","better":{"you_said":"","better":""},"abrupt":false}
- quote: the learner's own words that did it (empty if not done).
- well: one specific thing the learner did well, quoting them.
- next: one thing to try next time, with a phrase they could use.
- better: one of the learner's lines said in a more natural way. Only if it really needs it; otherwise empty strings.`;
  const out=await chatJson(env,[{role:'system',content:system},{role:'user',content:transcript}],0.2,700);
  const map=new Map((Array.isArray(out.items)?out.items:[]).map(x=>[String(x?.id||''),x]));
  return json({
    items:items.map(t=>{const r=map.get(t.id)||{};return {id:t.id,label:t.label,done:Boolean(r.done),quote:String(r.quote||'').slice(0,240)}}),
    well:String(out.well||'').slice(0,400),next:String(out.next||'').slice(0,400),
    better:out?.better?.better?{you_said:String(out.better.you_said||'').slice(0,300),better:String(out.better.better||'').slice(0,300)}:null,
    abrupt:id==='s3'&&kind==='step'?Boolean(out.abrupt):false
  });
}

async function drill(env,unit,form,said){
  const idx=Number(form.get('idx')||0);
  const d=unit.drills[idx];if(!d)return json({error:'Unknown drill'},400);
  const system=`You check one spoken answer in an English phrase drill for adult B1 learners. The text comes from speech recognition: ignore punctuation and spelling; never comment on pronunciation.
Situation given to the learner: ${d[0]}
Example good answers: ${d[1]}
Judge the learner's words:
- "good": any natural phrase that does the same job in this situation (it need not match the examples).
- "nearly": the right job, but it would sound odd, rude or unnatural to a listener.
- "again": it does not do the job, or is off topic.
Write in plain, friendly words for a B1 learner, as "you".
Return strict JSON only: {"verdict":"good|nearly|again","tip":"","better":"","others":["",""]}
- tip: under 15 words. For "good", say why it works. Otherwise, say what to change.
- better: for "nearly" or "again", one natural phrase they could say; else empty.
- others: two other natural ways to say it, different from what the learner said.`;
  const out=await chatJson(env,[{role:'system',content:system},{role:'user',content:said}],0.2,300);
  const v=['good','nearly','again'].includes(out.verdict)?out.verdict:'again';
  return json({you:said,verdict:v,tip:String(out.tip||'').slice(0,200),better:String(out.better||'').slice(0,200),others:(Array.isArray(out.others)?out.others:[]).slice(0,2).map(x=>String(x).slice(0,160))});
}

async function chatJson(env,messages,temperature,max){
  const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+env.OPENAI_API_KEY,'content-type':'application/json'},
    body:JSON.stringify({model:env.WC_MODEL||CHAT_MODEL,temperature,max_tokens:max,response_format:{type:'json_object'},messages})});
  if(!r.ok)throw new Error('AI provider HTTP '+r.status);
  const d=await r.json();
  try{return JSON.parse(d?.choices?.[0]?.message?.content||'{}')}catch{return {}}
}

async function transcribe(env,audio){
  for(const model of ['gpt-4o-mini-transcribe','whisper-1']){
    const f=new FormData();
    f.append('file',audio,audio.name||'speech.webm');
    f.append('model',model);
    f.append('language','en');
    const r=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{authorization:'Bearer '+env.OPENAI_API_KEY},body:f});
    if(r.ok){const d=await r.json().catch(()=>({}));return String(d.text||'').slice(0,800)}
  }
  throw new Error('Transcription failed');
}

const VOICES=new Set(['marin','cedar','ash','coral','verse','sage','ballad']);
const OLD_VOICE={marin:'nova',cedar:'onyx',ash:'echo',coral:'shimmer',verse:'fable',sage:'alloy',ballad:'fable'};
let lastTtsError='';
// Every voice is an Indian professional. Names are respelt so the voice says them the Indian way:
// Rohan = ROH-hun (schwa), Nair = NAA-yer (schwa).
const ACCENT='Speak English with a natural, educated Indian accent, like a young professional in an office in New Delhi. Do not use an American or British accent. Say "Roe-hun" as one quick name: stress the first part, and make "hun" short and weak. Say "Naa-yer" as one quick name: a long "naa", then a short, weak "yer".';
const TTS_VERSION='v3';
function sayNames(t){return t.replace(/\bRohan\b/g,'Roe-hun').replace(/\bNair\b/g,'Naa-yer')}
async function ttsBytes(env,text,voice,style){
  text=sayNames(String(text||'').trim().slice(0,600));if(!text)return null;
  const v=VOICES.has(voice)?voice:'marin';
  style=ACCENT+' '+(style||'Speak warmly and naturally, at a relaxed pace. Read the whole text.');
  const tries=[
    {model:'gpt-4o-mini-tts',voice:v,input:text,response_format:'mp3',instructions:style},
    {model:'tts-1',voice:OLD_VOICE[v]||'nova',input:text,response_format:'mp3'}
  ];
  for(const body of tries){
    const r=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{authorization:'Bearer '+env.OPENAI_API_KEY,'content-type':'application/json'},body:JSON.stringify(body)});
    if(r.ok)return new Uint8Array(await r.arrayBuffer());
    lastTtsError=body.model+' HTTP '+r.status+': '+(await r.text().catch(()=>'')).slice(0,200);
  }
  return null;
}

async function speech(env,origin,text,voice,style){
  text=text.trim().slice(0,600);if(!text)return json({error:'No text'},400);
  const key=new Request(origin+'/wc/__tts/'+await sha(TTS_VERSION+'|'+voice+'|'+style+'|'+text));
  const cache=globalThis.caches?.default;
  try{const hit=cache&&await cache.match(key);if(hit)return hit}catch{}
  const bytes=await ttsBytes(env,text,voice,style);
  if(!bytes)return json({error:'The audio could not be made. Please try again.',detail:lastTtsError},502);
  const res=new Response(bytes,{headers:{'content-type':'audio/mpeg','cache-control':'public, max-age=2592000'}});
  try{if(cache)await cache.put(key,res.clone())}catch{}
  return res;
}

async function sha(s){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join('')}
function b64(bytes){let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(s)}
async function validAdmin(token){
  try{
    const r=await fetch(ADMIN_VALIDATE,{method:'POST',headers:{apikey:ASCENT_KEY,authorization:'Bearer '+ASCENT_KEY,'content-type':'application/json'},body:JSON.stringify({p_session_token:token})});
    if(!r.ok)return false;
    const p=await r.json();const x=Array.isArray(p)?p[0]:p;return Boolean(x&&x.ok===true);
  }catch{return false}
}
function readCookie(h,name){const m=h.match(new RegExp('(?:^|;\\s*)'+name+'=([^;]+)'));return m?decodeURIComponent(m[1]):''}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}})}
function gatePage(){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Workplace Conversations Online</title>
<style>body{margin:0;font-family:Arial,Helvetica,sans-serif;background:#f7f7f4;color:#172a42}.box{max-width:460px;margin:12vh auto;padding:32px 26px;background:#fff;border:1px solid #e0e4e6;font-size:18px;line-height:1.6}h1{font-family:Georgia,serif;font-weight:normal;font-size:30px;margin:0 0 12px}a{display:inline-block;margin-top:16px;background:#e0b062;color:#13233f;padding:13px 22px;border-radius:4px;font-weight:bold;text-decoration:none}</style></head>
<body><div class="box"><h1>Administrator only</h1><p>This page is for the TELW administrator.</p><a href="/ascent/admin-login.html">Administrator sign-in</a></div></body></html>`;
}
