(function(){
'use strict';
const app=document.getElementById('app');
const UNIT=Number(new URLSearchParams(location.search).get('unit')||1);
const API='/pi-lab/units/api';
let U=null,usage=null,tab='practise',current=null;
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={
  get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch{return d}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
};
const prof=()=>store.get('pilab_profile',{resume:'',job:''});
const triesKey=id=>'pilab_u'+UNIT+'_'+id;
const tries=id=>store.get(triesKey(id),[]);

async function post(body){
  const r=await fetch(API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({unit:UNIT,...body})});
  const d=await r.json().catch(()=>({}));
  if(d.usage)usage=d.usage;
  if(!r.ok)throw new Error(d.error||'Something went wrong. Please try again.');
  return d;
}

// ---------- layout
function shell(inner){
  const tabs=[['practise','Practise'],['ask','Ask a question'],['answers','Answers'],['profile','Your resume']];
  const use=usage&&usage.limit?`<div class="usage">Practice turns this month: ${usage.used} of ${usage.limit}</div>`:'';
  app.innerHTML=`<div class="eyebrow">Unit ${U.no}</div><h1>${esc(U.title)}</h1>
  <div class="tabs">${tabs.map(([k,l])=>`<button data-tab="${k}" class="${tab===k?'on':''}">${l}</button>`).join('')}</div>${use}${inner}`;
  app.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{stopRec();tab=b.dataset.tab;current=null;render()});
}
function render(){
  if(tab==='profile')return renderProfile();
  if(tab==='ask')return renderAsk();
  if(tab==='answers')return renderAnswers();
  if(current)return renderQuestion(current);
  return renderList();
}
function badge(id){
  const t=tries(id);if(!t.length)return '<span class="badge">Not started</span>';
  const best=Math.max(...t.map(x=>x.score));
  const cls=best>=8?'good':best>=5?'mid':'low';
  return `<span class="badge ${cls}">Best ${best}/10 · ${Math.min(t.length,U.maxAttempts)} of ${U.maxAttempts}</span>`;
}

// ---------- Practise: list
function renderList(){
  const p=prof();
  const warn=p.resume.trim()?'':`<div class="card guide"><p><b>Add your resume first.</b> Your feedback and model answers are built from your own facts. <a class="back" data-go="profile">Add it now →</a></p></div>`;
  shell(`${warn}<p class="muted">Pick a question. You hear the interviewer, then you answer out loud. You get three tries, with feedback after each one. After the third, you see a model answer built from your resume.</p>
  <div class="qlist">${U.questions.map((q,i)=>`<div class="card q" data-q="${q.id}"><span><b>${i+1}.</b> ${esc(q.q)}</span>${badge(q.id)}</div>`).join('')}</div>
  ${U.questions.some(q=>tries(q.id).length)?`<div class="row"><button class="btn line" id="clearAll">Clear all my tries in this unit</button></div>`:''}`);
  const ca=app.querySelector('#clearAll');if(ca)ca.onclick=()=>{if(confirm('Clear all your tries and model answers in this unit? Your resume stays.')){U.questions.forEach(q=>{try{localStorage.removeItem(triesKey(q.id));localStorage.removeItem(triesKey(q.id)+'_model')}catch{}});render()}};
  app.querySelectorAll('[data-q]').forEach(c=>c.onclick=()=>{current=c.dataset.q;render()});
  app.querySelectorAll('[data-go]').forEach(a=>a.onclick=()=>{tab=a.dataset.go;render()});
}

// ---------- Practise: one question
function renderQuestion(id){
  const q=U.questions.find(x=>x.id===id);
  const t=tries(id),done=t.length>=U.maxAttempts;
  const strip=`<div class="attempts">${[0,1,2].map(i=>`<span>${t[i]?`Try ${i+1}: ${t[i].score}/10`:`Try ${i+1}: –`}</span>`).join('')}</div>`;
  const last=t[t.length-1];
  shell(`<p><a class="back" data-back>← All questions</a></p>
  <div class="card"><div class="eyebrow">The interviewer asks</div><h2 style="margin-top:4px">${esc(q.q)}</h2>
    <div class="row"><button class="btn line" id="hear">▶ Hear the question</button></div>
    <div class="guide"><p><b>What they want to know:</b> ${esc(q.want)}</p><p><b>How to answer:</b> ${esc(q.how)}</p><p class="small muted">Aim for ${q.min}–${q.max} seconds.</p></div>
    ${strip}
    ${done?'':`<div class="row"><button class="btn gold" id="rec">● Record try ${t.length+1}</button><span class="timer" id="timer"></span></div><p class="small muted" id="status"></p>`}
  </div>
  <div id="fb">${last?feedbackHtml(last):''}</div>
  <div id="model">${done?modelBlock(id):''}</div>
  ${t.length?`<div class="row"><button class="btn line" id="again">Clear my tries and start this question again</button></div>`:''}`);
  app.querySelector('[data-back]').onclick=()=>{stopRec();current=null;render()};
  app.querySelector('#hear').onclick=()=>hear(q.q);
  const rec=app.querySelector('#rec');if(rec)rec.onclick=()=>toggleRec(q);
  const again=app.querySelector('#again');if(again)again.onclick=()=>{if(confirm('Clear your three tries for this question and start again?')){store.set(triesKey(id),[]);store.set(triesKey(id)+'_model',null);render()}};
  const mb=app.querySelector('#getModel');if(mb)mb.onclick=()=>getModel(id);
}
function partsHtml(parts,withQuotes){
  const names={answer:'Answer',explain:'Explain',prove:'Prove',link:'Link'};
  return `<div class="parts">${Object.keys(names).map(k=>{
    const p=parts[k]||{};const ok=withQuotes?p.done:Boolean(p);
    const txt=withQuotes?(p.done?`“${esc(p.quote)}”`:'<span class="muted">Missing</span>'):esc(p);
    return `<div class="part ${ok?'ok':'no'}"><b>${withQuotes?(ok?'✓ ':'✗ '):''}${names[k]}</b> ${txt}</div>`}).join('')}</div>`;
}
function feedbackHtml(f){
  const names={answer:'Answer',explain:'Explain',prove:'Prove',link:'Link'};
  const icon={good:'✓',weak:'!',missing:'✗'},label={good:'Good',weak:'Needs more',missing:'Missing'};
  const parts=Object.keys(names).map(k=>{
    const p=f.parts[k]||{};const st=p.status||(p.done?'good':'missing');
    return `<div class="part ${st==='good'?'ok':st==='weak'?'weak':'no'}"><b>${icon[st]} ${names[k]}</b> <span class="small">${label[st]}</span>
      ${p.quote?`<div>“${esc(p.quote)}”</div>`:''}${p.note?`<div class="small">${esc(p.note)}</div>`:''}</div>`}).join('');
  const plan=f.plan&&Object.values(f.plan).some(Boolean)?`<div class="guide"><p><b>Plan for your next try</b></p>${Object.keys(names).map(k=>f.plan[k]?`<p><b>${names[k]}:</b> ${esc(f.plan[k])}</p>`:'').join('')}</div>`:'';
  const tips=(f.lengthTips||[]).length?`<ul>${f.lengthTips.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:'';
  // Older saved tries (before this version) had fix/example instead of a plan.
  const old=!f.plan&&(f.fix||f.example)?`${f.fix?`<p><b>Fix this next time:</b> ${esc(f.fix)}</p>`:''}${f.example?`<p><b>You could say:</b> “${esc(f.example)}”</p>`:''}`:'';
  return `<div class="card"><div class="row" style="justify-content:space-between;margin:0"><div class="eyebrow">Feedback on try ${f.attempt}</div><div class="score">${f.score}/10</div></div>
  <p class="small muted">What you said:</p><div class="you">${esc(f.you)}</div>
  <div class="parts">${parts}</div>
  <p><b>Length:</b> ${esc(f.lengthNote)}</p>${tips}
  ${f.avoided?`<p class="err">Avoid: ${esc(f.avoided)}</p>`:''}
  ${f.well?`<p><b>Good:</b> ${esc(f.well)}</p>`:''}
  ${plan}${old}
  ${f.progress?`<p class="muted">${esc(f.progress)}</p>`:''}</div>`;
}
function modelBlock(id){
  const m=store.get(triesKey(id)+'_model',null);
  if(m)return modelHtml(m,'A model answer from your resume');
  return `<div class="card"><p>You’ve finished your three tries. Now compare your answer with a model answer built from your own resume.</p><div class="row"><button class="btn navy" id="getModel">See the model answer</button></div><p class="small muted" id="mstatus"></p></div>`;
}
function modelHtml(m,title){
  return `<div class="card model"><div class="eyebrow">${esc(title)}</div>${partsHtml(m.parts,false)}
  ${m.missing?`<p class="guide"><b>Add your own fact:</b> ${esc(m.missing)}</p>`:''}
  <p class="small muted">Don’t learn this by heart. Use it to see the four parts, then say it in your own words.</p></div>`;
}
async function getModel(id){
  const b=app.querySelector('#getModel'),s=app.querySelector('#mstatus');b.disabled=true;s.textContent='Writing your model answer…';
  try{const p=prof();const m=await post({action:'model',qid:id,attempts:tries(id).length,resume:p.resume,job:p.job});store.set(triesKey(id)+'_model',m);render()}
  catch(e){s.innerHTML=`<span class="err">${esc(e.message)}</span>`;b.disabled=false}
}

// ---------- audio
let player=new Audio();
async function hear(text){
  const b=app.querySelector('#hear');if(b){b.disabled=true;b.textContent='Loading…'}
  try{
    const r=await fetch(API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({unit:UNIT,action:'tts',text})});
    if(!r.ok)throw new Error();
    const url=URL.createObjectURL(await r.blob());player.pause();player=new Audio(url);await player.play();
  }catch{try{const u=new SpeechSynthesisUtterance(text);u.lang='en-IN';speechSynthesis.speak(u)}catch{}}
  if(b){b.disabled=false;b.textContent='▶ Hear the question'}
}
let rec=null,chunks=[],started=0,tick=null,stream=null;
function stopRec(){try{if(rec&&rec.state==='recording'){rec.onstop=null;rec.stop()}}catch{}if(stream)stream.getTracks().forEach(t=>t.stop());clearInterval(tick);rec=null;stream=null}
async function toggleRec(q){
  const b=app.querySelector('#rec'),st=app.querySelector('#status'),tm=app.querySelector('#timer');
  if(rec&&rec.state==='recording'){rec.stop();return}
  try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}catch{st.innerHTML='<span class="err">Please allow the microphone, then try again.</span>';return}
  chunks=[];
  const type=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t))||'';
  rec=new MediaRecorder(stream,type?{mimeType:type}:{});
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  rec.onstop=()=>{clearInterval(tick);stream.getTracks().forEach(t=>t.stop());const secs=Math.round((Date.now()-started)/1000);send(q,new Blob(chunks,{type:rec.mimeType||'audio/webm'}),secs)};
  rec.start();started=Date.now();b.textContent='■ Stop';b.className='btn red';st.textContent='Answer now. Press Stop when you finish.';
  tm.textContent='0:00';tick=setInterval(()=>{const s=Math.round((Date.now()-started)/1000);tm.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');if(s>=180)rec.stop()},500);
}
async function send(q,blob,secs){
  const b=app.querySelector('#rec'),st=app.querySelector('#status');
  if(b){b.disabled=true;b.textContent='Checking…';b.className='btn gold'}
  st.textContent='Listening to your answer and checking it. This takes a few seconds…';
  const t=tries(q.id),p=prof();
  const f=new FormData();
  f.append('unit',String(UNIT));f.append('action','attempt');f.append('qid',q.id);f.append('attempt',String(t.length+1));
  f.append('seconds',String(secs));f.append('resume',p.resume);f.append('job',p.job);
  f.append('previous',JSON.stringify(t.map(x=>x.you)));
  f.append('audio',blob,'answer.'+(blob.type.includes('mp4')?'mp4':'webm'));
  try{
    const r=await fetch(API,{method:'POST',body:f});const d=await r.json().catch(()=>({}));
    if(d.usage)usage=d.usage;
    if(!r.ok)throw new Error(d.error||'Something went wrong. Please try again.');
    t.push(d);store.set(triesKey(q.id),t);rec=null;render();
  }catch(e){rec=null;if(b){b.disabled=false;b.textContent=`● Record try ${t.length+1}`}st.innerHTML=`<span class="err">${esc(e.message)}</span>`}
}

// ---------- Ask a question
function renderAsk(){
  const last=store.get('pilab_ask_last',null);
  shell(`<p class="muted">Type any interview question. You’ll see what the interviewer wants and an answer in the four TELW parts, built from your resume.</p>
  <div class="card"><input type="text" id="aq" maxlength="300" placeholder="For example: Why should we hire you?">
  <div class="row"><button class="btn gold" id="askBtn">Show me how to answer</button></div><p class="small muted" id="astatus"></p></div>
  <div id="ares">${last?askHtml(last):''}</div>`);
  const go=async()=>{
    const v=app.querySelector('#aq').value.trim(),b=app.querySelector('#askBtn'),s=app.querySelector('#astatus');
    if(!v)return;b.disabled=true;s.textContent='Working on it…';
    try{const p=prof();const d=await post({action:'ask',question:v,resume:p.resume,job:p.job});store.set('pilab_ask_last',d);renderAsk()}
    catch(e){s.innerHTML=`<span class="err">${esc(e.message)}</span>`;b.disabled=false}
  };
  app.querySelector('#askBtn').onclick=go;
  app.querySelector('#aq').onkeydown=e=>{if(e.key==='Enter')go()};
}
function askHtml(d){
  return `<div class="card"><h3 style="margin-top:0">${esc(d.question)}</h3>
  <div class="guide">${d.want?`<p><b>What they want to know:</b> ${esc(d.want)}</p>`:''}${d.mistake?`<p><b>The common mistake:</b> ${esc(d.mistake)}</p>`:''}</div></div>
  ${modelHtml(d,'How you could answer')}`;
}

// ---------- Answers to the Student Book exercises
function renderAnswers(){
  shell(`<p class="muted">Model answers for the Unit ${U.no} exercises in your Student Book. Try the exercise first, then check.</p>
  ${U.answers.map(sec=>`<div class="card"><h3 style="margin-top:0">${esc(sec.title)}</h3>${sec.items.map(it=>`
    <p><b>${esc(it.q)}</b></p><p>${esc(it.a)}</p>
    ${it.parts?partsHtml(it.parts,false):''}${it.sample?`<p class="guide">${esc(it.sample)}</p>`:''}`).join('')}</div>`).join('')}`);
}

// ---------- Your resume
function renderProfile(){
  const p=prof();
  shell(`<p class="muted">Paste your resume and the job you are applying for. Your feedback and model answers use only these facts. They stay on this device.</p>
  <div class="card"><label><b>The job you are applying for</b></label><input type="text" id="pjob" maxlength="300" placeholder="For example: Management Trainee – Sales, a packaged-food company" value="${esc(p.job)}">
  <p></p><label><b>Your resume</b> <span class="small muted">(copy and paste the text)</span></label><textarea id="pres" maxlength="6000">${esc(p.resume)}</textarea>
  <div class="row"><button class="btn gold" id="psave">Save</button><span class="small muted" id="pstatus"></span></div></div>`);
  app.querySelector('#psave').onclick=()=>{store.set('pilab_profile',{job:app.querySelector('#pjob').value.trim(),resume:app.querySelector('#pres').value.trim()});app.querySelector('#pstatus').textContent='Saved.'};
}

// ---------- start
(async()=>{
  try{const d=await post({action:'unit'});U=d;usage=d.usage;if(!prof().resume)tab='profile';render()}
  catch(e){app.innerHTML=`<div class="card"><p class="err">${esc(e.message)}</p><p>Please open PI Lab again from your ClarionPrep account.</p></div>`}
})();
})();
