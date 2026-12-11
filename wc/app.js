(function(){
'use strict';
const app=document.getElementById('app');
let U=null;
const KEY='wc_u1_progress';
const prog=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'{}')}catch{return {}}};
const mark=k=>{try{const p=prog();p[k]=true;localStorage.setItem(KEY,JSON.stringify(p))}catch{}};
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=s=>app.querySelector(s);

async function post(body){
  const r=await fetch('/wc/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({unit:1,...body})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error((d.error||'Something went wrong. Please try again.')+(d.detail?' ['+d.detail+']':''));
  return d;
}
async function postForm(fields,blob){
  const f=new FormData();
  f.append('unit','1');
  for(const k in fields)f.append(k,typeof fields[k]==='string'?fields[k]:JSON.stringify(fields[k]));
  f.append('audio',blob,'speech.'+(blob.type.includes('mp4')?'mp4':'webm'));
  const r=await fetch('/wc/api',{method:'POST',body:f});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error((d.error||'Something went wrong. Please try again.')+(d.detail?' ['+d.detail+']':''));
  return d;
}

// ---------- audio
let player=new Audio();
function stopAudio(){try{player.pause()}catch{}}
async function ttsUrl(text,voice,style){
  const r=await fetch('/wc/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({unit:1,action:'tts',text,voice,style:style||''})});
  if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error((d.error||'The audio could not load. Please try again.')+(d.detail?' ['+d.detail+']':''))}
  return URL.createObjectURL(await r.blob());
}
function playUrl(url){return new Promise(res=>{stopAudio();player=new Audio(url);player.onended=res;player.onerror=res;player.play().catch(res)})}
function playB64(b){if(!b)return Promise.resolve();return playUrl('data:audio/mpeg;base64,'+b)}

// ---------- recorder (tap to start, tap to stop)
const Rec={stream:null,rec:null,chunks:[],
  async start(){
    if(!this.stream)this.stream=await navigator.mediaDevices.getUserMedia({audio:true});
    const type=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t))||'';
    this.chunks=[];this.rec=new MediaRecorder(this.stream,type?{mimeType:type}:undefined);
    this.rec.ondataavailable=e=>{if(e.data&&e.data.size)this.chunks.push(e.data)};
    this.rec.start();
  },
  stop(){return new Promise(res=>{if(!this.rec||this.rec.state==='inactive')return res(null);this.rec.onstop=()=>res(new Blob(this.chunks,{type:this.rec.mimeType||'audio/webm'}));this.rec.stop()})}
};
function micButton(btn,status,onBlob){
  let on=false;
  btn.onclick=async()=>{
    if(btn.disabled)return;
    if(!on){
      stopAudio();
      try{await Rec.start()}catch(e){status.textContent='Please allow the microphone, then try again.';return}
      on=true;btn.classList.add('rec');btn.textContent='■ Stop';status.textContent='Listening… press Stop when you finish.';
    }else{
      on=false;btn.classList.remove('rec');btn.textContent='🎤 Press and speak';btn.disabled=true;status.textContent='Thinking…';
      const blob=await Rec.stop();
      try{await onBlob(blob)}catch(e){status.textContent=e.message}
      btn.disabled=false;
    }
  };
}

// ---------- routing
window.addEventListener('hashchange',route);
async function boot(){
  try{U=await post({action:'unit'})}catch(e){app.innerHTML='<div class="card">'+esc(e.message)+'</div>';return}
  route();
}
function route(){
  stopAudio();
  const h=location.hash.replace(/^#/,'').split('?')[0]||'home';
  const [a,b,c]=h.split('/');
  window.scrollTo(0,0);
  if(a==='step'){const s=U.steps.find(x=>x.id===b);if(!s)return home();return c==='talk'?talk(s):listen(s)}
  if(a==='drills')return drills();
  if(a==='sayit')return b?sayIt(b):cards();
  home();
}

// ---------- home
function home(){
  const p=prog();
  const rows=U.steps.map((s,i)=>`<a class="item" href="#step/${s.id}"><div class="num ${p[s.id]?'done':''}">${p[s.id]?'✓':i+1}</div><div><b>Step ${i+1}: ${esc(s.title)}</b><span>Listen, then talk to Priya</span></div></a>`).join('');
  app.innerHTML=`<div class="eyebrow">Unit 1</div><h1>${esc(U.title)}</h1>
  <p class="muted">Start a chat with someone new, keep it going, and end it well.</p>
  <div class="list">${rows}
  <a class="item" href="#drills"><div class="num ${p.drills?'done':''}">${p.drills?'✓':4}</div><div><b>Phrase practice</b><span>Hear a situation. Say the right words.</span></div></a>
  <a class="item" href="#sayit"><div class="num ${p.sayit?'done':''}">${p.sayit?'✓':5}</div><div><b>Say it</b><span>A two-minute chat with someone new</span></div></a>
  </div>
  <p class="muted" style="font-size:15px">Tip: use headphones and a quiet place.</p>`;
}

// ---------- listen
function listen(s){
  const idx=U.steps.indexOf(s)+1;
  app.innerHTML=`<a class="back" href="#home">← Unit 1</a><div class="eyebrow">Step ${idx} · Listen</div><h1>${esc(s.title)}</h1>
  <img class="pic" src="${esc(s.pic)}" alt=""><p>${esc(s.story)}</p>
  <div class="row"><button class="btn gold" id="play">▶ Play the conversation</button><button class="btn line" id="words">Show the words</button></div>
  <div class="status" id="st"></div>
  <div class="card lines hidden" id="lines">${s.dialogue.map((l,i)=>`<div class="line" data-i="${i}"><b>${esc(l[0])}:</b> ${esc(l[1])}</div>`).join('')}</div>
  <h2>Quick questions</h2><div id="qs"></div>
  <div class="row"><a class="btn navy" href="#step/${s.id}/talk">Your turn: talk to Priya →</a></div>`;
  $('#words').onclick=()=>{const l=$('#lines');l.classList.toggle('hidden');$('#words').textContent=l.classList.contains('hidden')?'Show the words':'Hide the words'};
  let playing=false;
  let urls=null;
  const load=()=>{if(urls)return urls;const out=new Array(s.dialogue.length);let next=0;
    const worker=async()=>{while(next<s.dialogue.length){const i=next++;const [who,text]=s.dialogue[i];out[i]=ttsUrl(text,U.voices[who]||'marin');try{await out[i]}catch{}}};
    for(let w=0;w<4;w++)worker();
    urls={get:i=>{if(out[i])return out[i];return new Promise(r=>{const t=setInterval(()=>{if(out[i]){clearInterval(t);r(out[i])}},100)})}};return urls};
  load();
  $('#play').onclick=async()=>{
    if(playing){playing=false;stopAudio();$('#play').textContent='▶ Play the conversation';$('#st').textContent='';return}
    playing=true;$('#play').textContent='■ Stop';
    const st=$('#st');
    for(let i=0;i<s.dialogue.length&&playing;i++){
      app.querySelectorAll('.line').forEach(x=>x.classList.toggle('on',x.dataset.i==String(i)));
      try{const p=load().get(i);const t=setTimeout(()=>{st.textContent='Loading…'},400);const url=await p;clearTimeout(t);st.textContent='';if(!playing)break;await playUrl(url)}catch(e){st.textContent=e.message;break}
    }
    playing=false;$('#play').textContent='▶ Play again';app.querySelectorAll('.line').forEach(x=>x.classList.remove('on'));
  };
  const qs=$('#qs');
  s.questions.forEach((q,qi)=>{
    const opts=q.a.map((t,i)=>({t,right:i===0})).sort(()=>Math.random()-.5);
    const box=document.createElement('div');box.className='q';
    box.innerHTML=`<p>${qi+1}. ${esc(q.q)}</p>`+opts.map((o,i)=>`<button class="opt" data-r="${o.right?1:0}">${esc(o.t)}</button>`).join('');
    box.querySelectorAll('.opt').forEach(b=>b.onclick=()=>{
      if(b.dataset.r==='1'){box.querySelectorAll('.opt').forEach(x=>x.disabled=true);b.classList.add('right');b.textContent='✓ '+b.textContent}
      else{b.classList.add('wrong');b.disabled=true}
    });
    qs.appendChild(box);
  });
}

// ---------- conversation (role-play and Say it)
function conversation(opts){
  // opts: {kind,id,title,eyebrow,setting,goal,voice,opening,hints,targets,maxTurns,back,onDone}
  let hist=[],turn=0,ended=false;
  app.innerHTML=`<a class="back" href="${opts.back}">← Back</a><div class="eyebrow">${esc(opts.eyebrow)}</div><h1>${esc(opts.title)}</h1>
  <div class="card"><b>Where:</b> ${esc(opts.setting)}<br><b>Your goal:</b> ${esc(opts.goal)}</div>
  ${opts.targets?`<details class="card"><summary><b>Things to try</b></summary><ul>${opts.targets.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details>`:''}
  <div class="chat" id="chat"></div>
  <div class="status" id="st">${opts.opening?'':'You start. Press the button and speak.'}</div>
  <button class="btn gold mic" id="mic">🎤 Press and speak</button>
  <div class="row">${opts.hints?'<button class="btn line" id="hint">Hint</button>':''}<button class="btn navy" id="done">Finish and see tips</button></div>
  <div class="hints hidden" id="hints">${(opts.hints||[]).map(h=>'• '+esc(h)).join('<br>')}</div>`;
  const chat=$('#chat'),st=$('#st'),mic=$('#mic');
  const add=(cls,text)=>{const d=document.createElement('div');d.className='bub '+cls;d.textContent=text;chat.appendChild(d);d.scrollIntoView({block:'nearest',behavior:'smooth'})};
  if($('#hint'))$('#hint').onclick=()=>$('#hints').classList.toggle('hidden');
  if(opts.opening){
    add('ai',opts.opening);hist.push({who:'ai',text:opts.opening});
    ttsUrl(opts.opening,opts.voice).then(playUrl).then(()=>{st.textContent='Your turn. Press the button and speak.'}).catch(()=>{st.textContent='Your turn. Press the button and speak.'});
  }
  micButton(mic,st,async blob=>{
    if(ended)return;
    turn++;
    const d=await postForm({action:'turn',kind:opts.kind,id:opts.id,turn_no:String(turn),history:hist},blob);
    add('me',d.you);hist.push({who:'me',text:d.you});
    add('ai',d.reply);hist.push({who:'ai',text:d.reply});
    st.textContent='';
    await playB64(d.audio);
    if(d.pause){add('note','(Silence…)');st.textContent='It’s gone quiet. Can you start a new topic?'}
    else st.textContent='Your turn.';
    if(d.end){ended=true;mic.disabled=true;st.textContent='The chat has ended. Press “Finish and see tips”.'}
  });
  $('#done').onclick=async()=>{
    if(!hist.some(x=>x.who==='me')){st.textContent='Say at least one thing first.';return}
    stopAudio();$('#done').disabled=true;mic.disabled=true;st.textContent='Checking your chat…';
    try{const f=await post({action:'feedback',kind:opts.kind,id:opts.id,history:hist});opts.onDone(f,hist)}catch(e){st.textContent=e.message;$('#done').disabled=false;mic.disabled=false}
  };
}

function results(f,{title,again,next,nextLabel,doneKey}){
  const n=f.items.filter(x=>x.done).length;
  if(doneKey)mark(doneKey);
  app.innerHTML=`<div class="eyebrow">Your tips</div><h1>${esc(title)}</h1>
  <p class="verdict ${n===f.items.length?'good':n>=Math.ceil(f.items.length/2)?'nearly':'again'}">${n} of ${f.items.length} done</p>
  <div class="card">${f.items.map(x=>`<div class="tick"><div class="m ${x.done?'y':'n'}">${x.done?'✓':'–'}</div><div>${esc(x.label)}${x.quote?`<q>“${esc(x.quote)}”</q>`:''}</div></div>`).join('')}</div>
  ${f.abrupt?`<div class="card hints">Priya didn’t see that coming! Try a signal first: <b>Well, I should get going.</b></div>`:''}
  ${f.well?`<div class="card"><b>You did well:</b> ${esc(f.well)}</div>`:''}
  ${f.next?`<div class="card"><b>Try next time:</b> ${esc(f.next)}</div>`:''}
  ${f.better?`<div class="card"><b>Say it better</b><br><span class="muted">You said:</span> “${esc(f.better.you_said)}”<br><span class="muted">Try:</span> “${esc(f.better.better)}”</div>`:''}
  <div class="row"><a class="btn line" href="${again}">Try again</a><a class="btn gold" href="${next}">${esc(nextLabel)}</a></div>`;
  window.scrollTo(0,0);
}

function talk(s){
  const i=U.steps.indexOf(s);
  const nextHash=i<U.steps.length-1?'#step/'+U.steps[i+1].id:'#drills';
  conversation({kind:'step',id:s.id,title:'Talk to Priya',eyebrow:`Step ${i+1} · ${s.title}`,setting:s.play.setting,goal:s.play.goal,voice:U.voices.Priya,
    opening:s.play.aiOpens?s.play.opening:'',hints:s.play.hints,targets:s.play.targets.map(t=>t.label),back:'#step/'+s.id,
    onDone:f=>results(f,{title:s.title,again:'#step/'+s.id+'/talk?'+Date.now(),next:nextHash,nextLabel:i<U.steps.length-1?'Next step →':'Phrase practice →',doneKey:s.id})});
}

// ---------- drills
function drills(){
  const order=U.drills.map((t,i)=>i).sort(()=>Math.random()-.5).slice(0,12);
  let k=0,good=0;
  const show=()=>{
    if(k>=order.length){mark('drills');app.innerHTML=`<div class="eyebrow">Phrase practice</div><h1>Well done!</h1><p class="verdict good">${good} of ${order.length} good</p><div class="row"><a class="btn line" href="#drills?${Date.now()}">Practise again</a><a class="btn gold" href="#sayit">Say it →</a></div>`;return}
    const idx=order[k],text=U.drills[idx];
    app.innerHTML=`<a class="back" href="#home">← Unit 1</a><div class="eyebrow">Phrase practice · ${k+1} of ${order.length}</div>
    <div class="card" style="font-size:21px">${esc(text)}</div>
    <div class="row"><button class="btn line" id="hear">🔊 Hear it</button></div>
    <div class="status" id="st">Press the button and say your answer.</div>
    <button class="btn gold mic" id="mic">🎤 Press and speak</button>
    <div id="out"></div>`;
    $('#hear').onclick=()=>ttsUrl(text,'sage','Read this calmly and clearly, like a teacher setting a task.').then(playUrl).catch(e=>$('#st').textContent=e.message);
    micButton($('#mic'),$('#st'),async blob=>{
      const d=await postForm({action:'drill',idx:String(idx)},blob);
      $('#st').textContent='';
      const label={good:'✓ Good',nearly:'Nearly',again:'Try again'}[d.verdict];
      if(d.verdict==='good')good++;
      $('#out').innerHTML=`<div class="card"><div class="muted">You said: “${esc(d.you)}”</div><p class="verdict ${d.verdict}">${label}</p><p>${esc(d.tip)}</p>${d.better?`<p><b>Try:</b> “${esc(d.better)}”</p>`:''}${d.others&&d.others.length?`<p class="muted">Other ways: ${d.others.map(x=>'“'+esc(x)+'”').join(' · ')}</p>`:''}</div>
      <div class="row">${d.verdict!=='good'?'<button class="btn line" id="retry">Try once more</button>':''}<button class="btn navy" id="nx">Next →</button></div>`;
      if($('#retry'))$('#retry').onclick=()=>show();
      $('#nx').onclick=()=>{k++;show()};
    });
  };
  show();
}

// ---------- Say it
function cards(){
  app.innerHTML=`<a class="back" href="#home">← Unit 1</a><div class="eyebrow">Say it</div><h1>Choose a situation</h1><p class="muted">You will have a short chat with a new person. You start.</p>
  <div class="list">${U.cards.map(c=>`<a class="item" href="#sayit/${c.id}"><div class="num">${c.id}</div><div><b>${esc(c.title)}</b><span>${esc(c.where)} ${esc(c.who)}</span></div></a>`).join('')}</div>`;
}
function sayIt(id){
  const c=U.cards.find(x=>x.id===id);if(!c)return cards();
  const fields=['My opening line','My name and one fact about me','Two easy questions','One follow-up question','How I throw it back','How I end it'];
  app.innerHTML=`<a class="back" href="#sayit">← Situations</a><div class="eyebrow">Say it · Card ${c.id}</div><h1>${esc(c.title)}</h1>
  <div class="card"><b>Where:</b> ${esc(c.where)}<br><b>Who:</b> ${esc(c.who)}<br><b>Your aim:</b> ${esc(c.aim)}</div>
  <h2>Plan it (1 minute)</h2><p class="muted">Write a few words for each, or skip this.</p>
  <div class="plan">${fields.map((f,i)=>`<label for="p${i}">${esc(f)}</label><input id="p${i}" autocomplete="off">`).join('')}</div>
  <div class="row"><button class="btn gold" id="go">Start the chat →</button></div>`;
  $('#go').onclick=()=>{
    const plan=fields.map((f,i)=>{const v=document.getElementById('p'+i).value.trim();return v?f+': '+v:''}).filter(Boolean);
    conversation({kind:'card',id:c.id,title:c.title,eyebrow:'Say it · Card '+c.id,setting:c.where+' '+c.who,goal:c.aim,voice:c.voice,opening:'',hints:null,
      targets:plan.length?plan:null,back:'#sayit/'+c.id,
      onDone:f=>results(f,{title:'Say it: '+c.title,again:'#sayit/'+c.id+'?'+Date.now(),next:'#home',nextLabel:'Back to Unit 1',doneKey:'sayit'})});
  };
}

boot();
})();
