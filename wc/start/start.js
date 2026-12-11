(function(){
'use strict';
let mode='join',siteKey='',tsId=null,email='';
const $=id=>document.getElementById(id);
const msg=(t,kind)=>{$('msg').innerHTML=t?'<div class="msg '+(kind||'err')+'">'+t.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</div>':''};
async function call(body){
  const r=await fetch('/wc/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));
  return {ok:r.ok,d};
}
function tsToken(){try{return siteKey&&window.turnstile?window.turnstile.getResponse(tsId)||'':''}catch{return ''}}
function tsReset(){try{if(siteKey&&window.turnstile)window.turnstile.reset(tsId)}catch{}}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{
  mode=b.dataset.tab;document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('on',x===b));
  $('joinFields').classList.toggle('hidden',mode!=='join');$('name').required=mode==='join';msg('');
});
async function send(){
  email=$('email').value.trim();
  const body={action:mode==='join'?'signup':'signin',email,name:$('name').value,mobile:$('mobile').value,turnstile:tsToken()};
  $('send').disabled=true;msg('');
  const {ok,d}=await call(body).catch(()=>({ok:false,d:{error:'Please check your internet and try again.'}}));
  $('send').disabled=false;tsReset();
  if(!ok){msg(d.error||'Something went wrong. Please try again.');if(d.join){document.querySelector('[data-tab=join]').click()}return}
  $('sentTo').textContent=email;$('f1').classList.add('hidden');$('f2').classList.remove('hidden');$('code').focus();
}
$('f1').onsubmit=e=>{e.preventDefault();send()};
$('again').onclick=()=>{$('f2').classList.add('hidden');$('f1').classList.remove('hidden');msg('Press “Send me a code” again.','ok')};
$('f2').onsubmit=async e=>{
  e.preventDefault();msg('');
  const {ok,d}=await call({action:'verify',email,code:$('code').value}).catch(()=>({ok:false,d:{error:'Please check your internet and try again.'}}));
  if(!ok){msg(d.error||'Something went wrong.');return}
  msg('You’re in! Opening your course…','ok');location.href='/wc/';
};
call({action:'config',email:'x@x.xx'}).then(({d})=>{
  siteKey=d.turnstile||'';
  if(!siteKey)return;
  window.onTs=()=>{tsId=window.turnstile.render('#ts',{sitekey:siteKey,size:'flexible'})};
  const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTs';s.async=true;document.head.appendChild(s);
}).catch(()=>{});
})();
