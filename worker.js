import {handleAdminGateway,bridgeAdminHtml} from './admin-browser-gateway.js';

const ORACY_ACCESS='https://zmopmjosykiwctrvhsmo.supabase.co/functions/v1/oracy-access';
const ORACY_VOICE='https://zmopmjosykiwctrvhsmo.supabase.co/functions/v1/oracy-voice';
const ASCENT_URL='https://vtqatrhwfvzyodiftvkc.supabase.co';
const ASCENT_KEY='sb_publishable_IJJ9AW79DhOsWlsPK_8pkg_q5Fh7643';
const ADMIN_VALIDATE=ASCENT_URL+'/rest/v1/rpc/ascent_admin_trainer_entry_list';
const PRESENTATION_ACCESS=ASCENT_URL+'/functions/v1/presentation-skills-access';
const TELW_PROGRAMMES=new Set([
  'general-english-program','presentation-skills','interview-skills','gd-pi-skills','ielts',
  'email-writing-skills','voice-quality-pronunciation-skills','placement-readiness'
]);
const TELW_CORE=new Set([
  'about-us','what-we-do-at-telw','why-telw','trainer-profile',
  'career-development-programs','classes-9-12','terms','refund-policy','privacy-policy','telw-levels','speaking-challenge','students']);


// Search engines: list the public TELW pages; keep tests, payments, logins and APIs out.
const TELW_ROBOTS=`User-agent: *
Allow: /
Disallow: /api/
Disallow: /ielts/reading/
Disallow: /ielts/listening/
Disallow: /ielts/writing/
Disallow: /ielts/pay/
Disallow: /ielts/trainer/
Sitemap: https://telwenglish.com/sitemap.xml
`;
// Public TELW pages that move to telwenglish.com (the IELTS page stays on manuvikraman.com with its tests and payments).
export const TELW_PUBLIC_SLUGS=new Set([...TELW_PROGRAMMES,...TELW_CORE,'contact'].filter(s=>s!=='ielts'));
function telwSitemap(){
  const pages=['',...TELW_PROGRAMMES,...TELW_CORE,'contact'];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    +pages.map(slug=>`  <url><loc>https://${slug==='ielts'?'manuvikraman.com':'telwenglish.com'}/${slug?slug+'/':''}</loc></url>`).join('\n')
    +'\n</urlset>\n';
}

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    const path=url.pathname;

    if(url.hostname==='www.manuvikraman.com'){
      return new Response(null,{status:308,headers:{location:'https://manuvikraman.com'+path+url.search,'cache-control':'no-store','x-robots-tag':'noindex, nofollow, noarchive'}});
    }

    // Cloudflare Access protects this hostname before requests reach the Worker.
    // Route its TELW landing independently of the ClarionPrep host.
    if(path==='/ielts-reading-scoring-private.js')return new Response('Not found',{status:404});
    if(url.hostname==='manuvikraman.com'){
      if(path==='/ielts/reading' || path==='/ielts/reading/' || path==='/ielts/reading/index.html'){
        if(request.method!=='GET' && request.method!=='HEAD') return new Response('Method not allowed',{status:405});
        // A non-index asset avoids Cloudflare's directory/index canonical redirects.
        const assetUrl=new URL(request.url);
        assetUrl.pathname='/ielts-reading-diagnostic.html';
        const response=await env.ASSETS.fetch(new Request(assetUrl.toString(),request));
        // Asset serving may canonicalize .html to an extensionless path.
        // Keep that redirect internal: the public IELTS URL must not change.
        if(response.status>=300 && response.status<400){
          const location=response.headers.get('location');
          if(location){
            const target=new URL(location,assetUrl);
            if(target.origin===assetUrl.origin && target.pathname==='/ielts-reading-diagnostic'){
              const canonical=await env.ASSETS.fetch(new Request(target.toString(),request));
              if(canonical.ok){
                const headers=new Headers(canonical.headers);
                headers.set('cache-control','no-store, max-age=0');
                headers.set('x-robots-tag','noindex, nofollow, noarchive');
                headers.delete('location');
                return new Response(canonical.body,{status:200,headers});
              }
            }
          }
        }
        const headers=new Headers(response.headers);
        headers.set('cache-control','no-store, max-age=0');
        headers.set('x-robots-tag','noindex, nofollow, noarchive');
        headers.delete('location');
        if(response.status>=300 && response.status<400) return new Response('IELTS asset unavailable',{status:502,headers});
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }
      if(path==='/robots.txt'){
        return new Response(TELW_ROBOTS,{headers:{'content-type':'text/plain; charset=utf-8','cache-control':'public, max-age=3600'}});
      }
      // Share and search images: link previews (WhatsApp, LinkedIn) and Google's logo/photo entries.
      const TELW_IMAGES={'/telw-share.jpg':'telw-share.jpg','/telw-logo.png':'telw-logo.png','/manu-vikraman.jpg':'manu-vikraman.jpg','/manu-vikraman-portrait.jpg':'manu-vikraman-portrait.jpg'};
      const ogImage=/^\/og\/[a-z0-9-]+\.jpg$/.test(path);
      if(TELW_IMAGES[path]||ogImage){
        const assetUrl=new URL(request.url);assetUrl.pathname=ogImage?'/telw-site/img'+path:'/telw-site/img/'+TELW_IMAGES[path];
        const response=await env.ASSETS.fetch(new Request(assetUrl.toString(),request));
        const headers=new Headers(response.headers);headers.set('cache-control','public, max-age=86400');headers.delete('x-robots-tag');
        return new Response(response.body,{status:response.status,headers});
      }
      if(path==='/sitemap.xml'){
        return new Response(telwSitemap(),{headers:{'content-type':'application/xml; charset=utf-8','cache-control':'public, max-age=3600'}});
      }
      const slug=path.replace(/^\/+|\/+$/g,'');
      const programme=TELW_PROGRAMMES.has(slug);
      const contact=slug==='contact';
      const localPage=programme || contact || TELW_CORE.has(slug);
      if(slug==='contact-us'){
        return new Response(null,{status:308,headers:{location:'https://manuvikraman.com/contact/'+url.search,'cache-control':'no-store','x-robots-tag':'noindex, nofollow, noarchive'}});
      }
      if(path==='/index.html'){
        return new Response(null,{status:308,headers:{location:'https://manuvikraman.com/'+url.search,'cache-control':'no-store','x-robots-tag':'noindex, nofollow, noarchive'}});
      }
      if(localPage && path===`/${slug}`){
        return new Response(null,{status:308,headers:{location:`https://manuvikraman.com/${slug}/${url.search}`,'cache-control':'no-store','x-robots-tag':'noindex, nofollow, noarchive'}});
      }
      if(path==='/' || localPage){
        if(request.method!=='GET' && request.method!=='HEAD') return new Response('Method not allowed',{status:405});
        const assetUrl=new URL(request.url);
        assetUrl.pathname=localPage ? `/telw-site/${slug}/` : '/telw-site/landing-page';
        const response=await env.ASSETS.fetch(new Request(assetUrl.toString(),request));
        const headers=new Headers(response.headers);
        headers.set('cache-control','private, no-store, max-age=0');
        // Public TELW pages may appear in search results; tests, payments and logins stay hidden.
        headers.set('x-robots-tag',response.ok ? 'index, follow' : 'noindex, nofollow, noarchive');
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }
      return new Response('Not found',{status:404,headers:{'cache-control':'no-store','x-robots-tag':'noindex, nofollow, noarchive'}});
    }
    if(path.startsWith('/telw-site/')) return new Response('Not found',{status:404});

    const adminGateway=await handleAdminGateway(request);
    if(adminGateway) return adminGateway;

    if(isPrivateSource(path)) return new Response('Not found',{status:404});

    if(path==='/career-track-fit' || path==='/career-track-fit/'){
      const assetUrl=new URL(request.url);
      assetUrl.pathname='/career-track-fit-app/index.html';
      return noStore(await env.ASSETS.fetch(new Request(assetUrl.toString(),request)));
    }
    if(path.startsWith('/career-track-fit/')){
      const assetUrl=new URL(request.url);
      assetUrl.pathname=path.replace('/career-track-fit/','/career-track-fit-app/');
      return noStore(await env.ASSETS.fetch(new Request(assetUrl.toString(),request)));
    }

    if(path==='/presentation-skills/session'){
      if(request.method!=='POST') return json({ok:false,message:'Use the Presentation Skills access form.'},405);
      return handlePresentationSession(request);
    }

    if(path==='/presentation-skills/admin-handoff'){
      if(request.method!=='POST') return json({ok:false},405);
      return handlePresentationAdminHandoff(request);
    }

    if(path==='/presentation-skills/admin.html' || path==='/presentation-skills/admin'){
      const token=readCookie(request.headers.get('cookie')||'','clarion_admin_session');
      if(!token || !(await validAdmin(token))) return redirect('/ascent/admin-login.html');
      return noStore(await env.ASSETS.fetch(request));
    }

    if(path==='/presentation-skills' || path==='/presentation-skills/') return redirect('/presentation-skills/access');

    // Cloudflare canonicalises HTML assets to extensionless paths. Serve the
    // canonical access page directly and send the .html alias there once, so
    // the Worker and asset layer cannot bounce the request between them.
    if(path==='/presentation-skills/access.html') return redirect('/presentation-skills/access');
    if(path==='/presentation-skills/access') return noStore(await env.ASSETS.fetch(request));

    if(path.startsWith('/presentation-skills/')){
      const cookies=request.headers.get('cookie')||'';
      const learnerToken=readCookie(cookies,'presentation_session');
      const deviceId=readCookie(cookies,'presentation_device');
      const adminToken=readCookie(cookies,'clarion_admin_session');
      const adminOk=adminToken ? await validAdmin(adminToken) : false;
      if(!adminOk && !(await validPresentationSession(learnerToken,deviceId))) return redirect('/presentation-skills/access');
      return noStore(await env.ASSETS.fetch(request));
    }

    if(path==='/oracy/session'){
      if(request.method!=='POST') return json({ok:false,message:'Use the ORACY login form.'},405);
      return handleOracySession(request);
    }

    if(path==='/oracy/logout'){
      if(request.method!=='POST') return json({ok:false},405);
      return handleOracyLogout(request);
    }

    if(path==='/oracy/admin-handoff'){
      if(request.method!=='POST') return json({ok:false},405);
      return handleAdminHandoff(request);
    }

    if(['/oracy/upgrade','/oracy/upgrade.html','/oracy/register','/oracy/register.html'].includes(path)) return redirect('/oracy/start');

    if(path==='/oracy/admin.html' || path==='/oracy/admin'){
      const token=readCookie(request.headers.get('cookie')||'','clarion_admin_session');
      if(!token || !(await validAdmin(token))) return redirect('/ascent/admin-login.html');
      return noStore(await env.ASSETS.fetch(request));
    }

    // Every Unit page and Unit-specific runtime asset is server-gated.
    // Learners need a valid ORACY username/password session AND an active assignment
    // for that exact unit. A validated ASCENT administrator may bypass assignments.
    const unitMatch=path.match(/^\/oracy\/unit-(\d+)(a)?(?:[.-][^/]*)?$/i);
    if(unitMatch){
      const numericUnit=Number(unitMatch[1]);
      const isUnit1A=Boolean(unitMatch[2])&&numericUnit===1;
      if(unitMatch[2]&&!isUnit1A) return redirect('/oracy/?locked=1');
      const cookies=request.headers.get('cookie')||'';
      const learnerToken=readCookie(cookies,'oracy_session');
      const adminToken=readCookie(cookies,'clarion_admin_session');
      const unitNo=isUnit1A?1:numericUnit;
      const adminOk=adminToken ? await validAdmin(adminToken) : false;
      if(!adminOk && (!learnerToken || !(await validLearnerUnit(learnerToken,unitNo)))) return redirect('/oracy/?locked=1');
      return noStore(await env.ASSETS.fetch(request));
    }

    if(path==='/ascent/admin-settings.html' || path==='/ascent/admin-settings' || path==='/ascent/admin-settings/'){
      const response=await env.ASSETS.fetch(request);
      if(!response.ok) return response;
      return bridgeAdminHtml(request,await injectOracyAdminCard(response));
    }

    return bridgeAdminHtml(request,await env.ASSETS.fetch(request));
  }
};

async function handleOracySession(request){
  const ct=request.headers.get('content-type')||'';
  try{
    if(ct.includes('multipart/form-data')){
      const cookies=request.headers.get('cookie')||'';
      const learnerToken=readCookie(cookies,'oracy_session');
      const adminToken=readCookie(cookies,'clarion_admin_session');
      const form=await request.formData();
      if(String(form.get('action')||'')==='talk'){
        form.set('session_token',learnerToken||'');
        form.set('admin_token',adminToken||'');
        const r=await fetch(ORACY_VOICE,{method:'POST',headers:{'x-oracy-client':'oracy-web-v1'},body:form});
        return proxy(r);
      }
      const unitNo=Number(form.get('unit_no')||1);
      const adminOk=adminToken ? await validAdmin(adminToken) : false;
      if(!adminOk && (!learnerToken || !(await validLearnerUnit(learnerToken,unitNo)))) return json({error:'Unit access required'},403);
      form.set('unit_no',String(unitNo));
      if(adminOk){
        form.set('admin_token',adminToken);
        form.delete('session_token');
      }else{
        form.set('session_token',learnerToken);
        form.delete('admin_token');
      }
      const r=await fetch(ORACY_VOICE,{method:'POST',headers:{'x-oracy-client':'oracy-web-v1'},body:form});
      return proxy(r);
    }

    const body=await request.json();
    if(body?.action==='register'){
      const r=await fetch(ORACY_VOICE,{method:'POST',headers:{'x-oracy-client':'oracy-web-v1','content-type':'application/json'},body:JSON.stringify({action:'register',name:body.name,email:body.email,mobile:body.mobile,device_id:body.device_id,code:body.code,resend:body.resend===true})});
      const data=await r.json().catch(()=>({error:'Sign-up is unavailable right now.'}));
      const headers=new Headers({'content-type':'application/json','cache-control':'no-store'});
      if(r.ok&&data.session_token){
        const hostname=new URL(request.url).hostname.toLowerCase();
        headers.append('set-cookie',expireHostCookie('oracy_session','/oracy'));
        headers.append('set-cookie',oracySessionCookie(data.session_token,12*60*60,hostname));
        delete data.session_token;
      }
      return new Response(JSON.stringify(data),{status:r.status,headers});
    }
    if(['plan','upgrade-order','upgrade-verify','conversation-end','talk-feedback'].includes(body?.action)){
      const cookies=request.headers.get('cookie')||'';
      body.session_token=readCookie(cookies,'oracy_session')||'';
      body.admin_token=['plan','talk-feedback'].includes(body.action)?(readCookie(cookies,'clarion_admin_session')||''):'';
      const r=await fetch(ORACY_VOICE,{method:'POST',headers:{'x-oracy-client':'oracy-web-v1','content-type':'application/json'},body:JSON.stringify(body)});
      return proxy(r);
    }
    if(['tts','realtime-token','conversation-feedback'].includes(body?.action)){
      const cookies=request.headers.get('cookie')||'';
      const learnerToken=readCookie(cookies,'oracy_session');
      const adminToken=readCookie(cookies,'clarion_admin_session');
      const unitNo=Number(body.unit_no||1);
      const adminOk=adminToken ? await validAdmin(adminToken) : false;
      if(!adminOk && (!learnerToken || !(await validLearnerUnit(learnerToken,unitNo)))) return json({error:'Unit access required'},403);
      body.unit_no=unitNo;
      if(adminOk){
        body.admin_token=adminToken;
        delete body.session_token;
      }else{
        body.session_token=learnerToken;
        delete body.admin_token;
      }
      const r=await fetch(ORACY_VOICE,{method:'POST',headers:{'x-oracy-client':'oracy-web-v1','content-type':'application/json'},body:JSON.stringify(body)});
      return proxy(r);
    }

    const r=await fetch(ORACY_ACCESS,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'login',login_id:String(body.login_id||''),password:String(body.password||'')})});
    const data=await r.json().catch(()=>({ok:false,message:'Login failed.'}));
    if(!r.ok || data.ok!==true || !data.session_token) return json(data,r.status||401);
    const headers=new Headers({'content-type':'application/json','cache-control':'no-store'});
    const hostname=new URL(request.url).hostname.toLowerCase();
    headers.append('set-cookie',expireHostCookie('oracy_session','/oracy'));
    headers.append('set-cookie',oracySessionCookie(data.session_token,12*60*60,hostname));
    return new Response(JSON.stringify({ok:true,learner:data.learner,units:data.units||[],expires_at:data.expires_at}),{status:200,headers});
  }catch(e){
    return json({ok:false,message:'Request could not be completed.',detail:String(e?.message||e).slice(0,300)},400);
  }
}

async function handleOracyLogout(request){
  const token=readCookie(request.headers.get('cookie')||'','oracy_session');
  if(token){
    await fetch(ORACY_ACCESS,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'logout',session_token:token})}).catch(()=>{});
  }
  const headers=new Headers({'content-type':'application/json','cache-control':'no-store'});
  const hostname=new URL(request.url).hostname.toLowerCase();
  headers.append('set-cookie',expireHostCookie('oracy_session','/oracy'));
  if(isClarionHost(hostname)) headers.append('set-cookie','oracy_session=; Path=/oracy; Domain=.clarionprep.com; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return new Response(JSON.stringify({ok:true}),{status:200,headers});
}

async function handleAdminHandoff(request){
  let token='',next='/oracy/';
  try{
    const form=await request.formData();
    token=String(form.get('ascent_session_token')||'').trim();
    if(String(form.get('next')||'')==='/oracy/admin.html')next='/oracy/admin';
  }catch{}
  if(!token || !(await validAdmin(token))) return new Response('Administrator access required.',{status:403,headers:{'cache-control':'no-store'}});
  const headers=new Headers({location:next,'cache-control':'no-store'});
  headers.append('set-cookie',cookie('clarion_admin_session',token,60*60,'/'));
  return new Response(null,{status:303,headers});
}

async function handlePresentationSession(request){
  try{
    const body=await request.json(),deviceId=String(body.device_id||'').trim();
    const r=await fetch(PRESENTATION_ACCESS,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'LOGIN',login_id:String(body.login_id||''),password:String(body.password||''),device_id:deviceId})});
    const data=await r.json().catch(()=>({ok:false,message:'Login failed.'}));
    if(!r.ok||data.ok!==true||!data.session_token) return json(data,r.status||401);
    const headers=new Headers({'content-type':'application/json','cache-control':'no-store'});
    headers.append('set-cookie',cookie('presentation_session',data.session_token,30*24*60*60,'/presentation-skills'));
    headers.append('set-cookie',cookie('presentation_device',deviceId,30*24*60*60,'/presentation-skills'));
    return new Response(JSON.stringify({ok:true,display_name:data.display_name,expires_at:data.expires_at}),{status:200,headers});
  }catch(e){return json({ok:false,message:'Access could not be opened.'},400)}
}

async function handlePresentationAdminHandoff(request){
  let token='';try{const form=await request.formData();token=String(form.get('ascent_session_token')||'').trim()}catch{}
  if(!token || !(await validAdmin(token))) return new Response('Administrator access required.',{status:403,headers:{'cache-control':'no-store'}});
  const headers=new Headers({location:'/presentation-skills/admin.html','cache-control':'no-store'});
  headers.append('set-cookie',cookie('clarion_admin_session',token,60*60,'/'));
  return new Response(null,{status:303,headers});
}

async function validPresentationSession(token,deviceId){
  if(!token||!deviceId)return false;
  try{const r=await fetch(PRESENTATION_ACCESS,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'VALIDATE',session_token:token,device_id:deviceId})});if(!r.ok)return false;const d=await r.json();return d&&d.ok===true}catch{return false}
}

async function validAdmin(token){
  try{
    const r=await fetch(ADMIN_VALIDATE,{method:'POST',headers:{apikey:ASCENT_KEY,authorization:'Bearer '+ASCENT_KEY,'content-type':'application/json'},body:JSON.stringify({p_session_token:token})});
    if(!r.ok) return false;
    const payload=await r.json();
    const result=Array.isArray(payload)?payload[0]:payload;
    return Boolean(result&&result.ok===true);
  }catch{return false;}
}

async function validLearnerUnit(token,unitNo){
  try{
    const r=await fetch(ORACY_ACCESS,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'validate',session_token:token,unit_no:unitNo})});
    if(!r.ok) return false;
    const data=await r.json();
    return Boolean(data&&data.ok===true);
  }catch{return false;}
}

async function injectOracyAdminCard(response){
  let html=await response.text();
  if(!html.includes('id="oracyAdminHubCard"')){
    const card='<button id="oracyAdminHubCard" class="app-card dialogue" type="button"><strong>ORACY</strong><span>Manage spoken-English learners, passwords and assigned units</span></button>';
    html=html.replace('<button id="catSimulatorAdminButton" class="app-card ascent" type="button"><strong>CAT Simulator</strong>',card+'\n        <button id="catSimulatorAdminButton" class="app-card ascent" type="button"><strong>CAT Simulator</strong>');
    const script=`<script>(function(){var b=document.getElementById('oracyAdminHubCard');if(!b)return;b.addEventListener('click',function(){var s=null;for(const k of ['ascent_admin_master_session','ascent_trainer_session']){try{var x=JSON.parse(localStorage.getItem(k)||'null');if(x&&x.sessionToken&&String(x.role||'').toUpperCase()==='ADMIN'){s=x;break}}catch(e){}}if(!s){location.href='/ascent/admin-login.html';return}var f=document.createElement('form');f.method='POST';f.action='/oracy/admin-handoff';var i=document.createElement('input');i.type='hidden';i.name='ascent_session_token';i.value=s.sessionToken;f.appendChild(i);var n=document.createElement('input');n.type='hidden';n.name='next';n.value='/oracy/admin.html';f.appendChild(n);document.body.appendChild(f);f.submit();});})();</script><script id="oracyDirectIndexScript">/* single ORACY handler above */</script>`;
    html=html.replace('</body>',script+'</body>');
  }
  if(!html.includes('id="presentationSkillsAdminCard"')){
    const card='<button id="presentationSkillsAdminCard" class="app-card dialogue" type="button"><strong>Presentation Skills</strong><span>Manage the private course and single-device learner permissions</span></button>';
    html=html.replace('<button id="catSimulatorAdminButton"',card+'\n        <button id="catSimulatorAdminButton"');
    const script=`<script id="presentationSkillsAdminScript">(function(){var b=document.getElementById('presentationSkillsAdminCard');if(!b)return;b.addEventListener('click',function(){var s=null;for(const k of ['ascent_admin_master_session','ascent_trainer_session']){try{var x=JSON.parse(localStorage.getItem(k)||'null');if(x&&x.sessionToken&&String(x.role||'').toUpperCase()==='ADMIN'){s=x;break}}catch(e){}}if(!s){location.href='/ascent/admin-login.html';return}var f=document.createElement('form');f.method='POST';f.action='/presentation-skills/admin-handoff';var i=document.createElement('input');i.type='hidden';i.name='ascent_session_token';i.value=s.sessionToken;f.appendChild(i);document.body.appendChild(f);f.submit();});})();</script>`;
    html=html.replace('</body>',script+'</body>');
  }
  if(!html.includes('id="adminGoScript"')){
    const go='<script id="adminGoScript">(function(){var g=new URLSearchParams(location.search).get("go");var map={"private-demo":"adminPrivateDemoButton","oracy":"oracyAdminHubCard"};var id=map[g];if(!id)return;history.replaceState(null,"",location.pathname);var n=0;(function t(){var b=document.getElementById(id);if(b&&n>2){b.click();return}n++;if(n<40)setTimeout(t,250)})()})();</script>';
    html=html.replace('</body>',go+'</body>');
  }
  if(!html.includes('id="allAppsAdminCard"')){
    const card='<a id="allAppsAdminCard" class="app-card dialogue" href="/admin/apps.html"><strong>All apps · free access</strong><span>Open any ClarionPrep app without paying</span></a>';
    html=html.replace('<button id="catSimulatorAdminButton"',card+'\n        <button id="catSimulatorAdminButton"');
  }
  if(!html.includes('id="careerTrackFitAdminCard"')){
    const card='<a id="careerTrackFitAdminCard" class="app-card dialogue" href="/career-track-fit/"><strong>Career Track Fit</strong><span>Assess second-year placement readiness and prescribe targeted development modules</span></a>';
    html=html.replace('<button id="catSimulatorAdminButton"',card+'\n        <button id="catSimulatorAdminButton"');
  }
  if(!html.includes('id="adminGrid4Style"')){
    const style='<style id="adminGrid4Style">.app-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:10px!important}.app-card{min-height:96px!important;padding:14px!important;border-radius:13px!important}.app-card strong{font-size:15px!important}.app-card span{margin-top:8px!important;font-size:10px!important;line-height:1.3!important}@media(max-width:1080px){.app-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}}@media(max-width:760px){.app-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}}@media(max-width:520px){.app-grid{grid-template-columns:1fr!important}}</style>';
    html=html.replace('</head>',style+'</head>');
  }
  const headers=new Headers(response.headers);
  headers.set('content-type','text/html; charset=UTF-8');
  headers.set('cache-control','no-store');
  return new Response(html,{status:response.status,statusText:response.statusText,headers});
}

function isPrivateSource(path){
  return path==='/worker.js' || path==='/wrangler.jsonc' || path.startsWith('/functions/') || path.startsWith('/supabase/') || path.startsWith('/.github/');
}

function readCookie(header,name){
  const match=header.match(new RegExp('(?:^|;\\s*)'+name+'=([^;]+)'));
  return match?decodeURIComponent(match[1]):'';
}

function cookie(name,value,maxAge,path){
  return `${name}=${encodeURIComponent(value)}; Path=${path}; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function isClarionHost(hostname){
  return hostname==='clarionprep.com'||hostname.endsWith('.clarionprep.com');
}

function oracySessionCookie(value,maxAge,hostname){
  const domain=isClarionHost(hostname)?'; Domain=.clarionprep.com':'';
  return `oracy_session=${encodeURIComponent(value)}; Path=/oracy${domain}; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function expireHostCookie(name,path){
  return `${name}=; Path=${path}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function redirect(location){
  return new Response(null,{status:302,headers:{location,'cache-control':'no-store'}});
}

function noStore(response){
  const headers=new Headers(response.headers);
  headers.set('cache-control','no-store, max-age=0');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

async function proxy(r){
  const headers=new Headers();
  const type=r.headers.get('content-type');if(type)headers.set('content-type',type);
  headers.set('cache-control',r.headers.get('cache-control')||'no-store');
  const x=r.headers.get('x-oracy-audio');if(x)headers.set('x-oracy-audio',x);
  return new Response(r.body,{status:r.status,statusText:r.statusText,headers});
}

function json(body,status=200){
  return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
}
