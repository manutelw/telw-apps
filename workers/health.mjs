// clarionprep.com/health/ai — used by the daily health check (GitHub Actions).
// Checks that each OpenAI key the Worker uses can still write text and make speech.
// The result is cached for an hour, so this can never cost more than a few tiny calls a day.
export async function handleHealth(request,env){
  const url=new URL(request.url);
  if(url.hostname!=='clarionprep.com'&&url.hostname!=='www.clarionprep.com')return null;
  const cache=globalThis.caches?.default;
  const key=new Request(url.origin+'/__health/ai/v1');
  try{const hit=cache&&await cache.match(key);if(hit)return hit}catch{}
  const keys={shared:env.OPENAI_API_KEY,wc:env.WC_OPENAI_API_KEY,pilab:env.PILAB_OPENAI_API_KEY};
  const out={checked_at:new Date().toISOString()};
  for(const [name,k] of Object.entries(keys)){
    if(!k){out[name]='not set';continue}
    out[name]={chat:await chat(k),speech:await speech(k)};
  }
  // What each app actually needs: PI Lab and WC need text and speech from at least one key they use.
  const ok=v=>v&&typeof v==='object';
  const pilabText=[keys.pilab?out.pilab:out.shared].some(v=>ok(v)&&v.chat==='ok');
  const anySpeech=['shared','wc','pilab'].some(n=>ok(out[n])&&out[n].speech==='ok');
  const wcText=[keys.wc?out.wc:out.shared].some(v=>ok(v)&&v.chat==='ok');
  out.ok=pilabText&&wcText&&anySpeech;
  const res=new Response(JSON.stringify(out),{status:out.ok?200:503,headers:{'content-type':'application/json','cache-control':'public, max-age=3600'}});
  try{if(cache)await cache.put(key,res.clone())}catch{}
  return res;
}
async function chat(k){
  try{const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+k,'content-type':'application/json'},
    body:JSON.stringify({model:'gpt-4.1-mini',max_tokens:3,messages:[{role:'user',content:'Say OK'}]})});
    return r.ok?'ok':'HTTP '+r.status}catch(e){return 'error'}
}
async function speech(k){
  try{const r=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{authorization:'Bearer '+k,'content-type':'application/json'},
    body:JSON.stringify({model:'gpt-4o-mini-tts',voice:'cedar',input:'OK',response_format:'mp3'})});
    return r.ok?'ok':'HTTP '+r.status}catch(e){return 'error'}
}
