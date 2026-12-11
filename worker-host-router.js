import {handleTrainerPortal} from './workers/ielts/trainer-portal.mjs';
import {handleTeam} from './workers/team/team.mjs';
import {handleLearnerPortal} from './workers/ielts/learner-portal.mjs';
import {handlePayments} from './workers/ielts/payments.mjs';
import clarion from './worker-oracy.js';
import {onRequestPost as narrateAudioStudio} from './functions/oracy/audio-studio-narrator.js';
import base from './worker.js';
import {handleWc} from './workers/wc/wc.mjs';
import {handlePiLabUnits} from './workers/pilab/pilab.mjs';
import {onRequestPost as piLabAdminHandoff} from './functions/pi-lab/admin-handoff.js';
import {onRequestPost as liveMockAdminHandoff} from './functions/live-mock/admin-handoff.js';
import {onRequestPost as pclAdminHandoff} from './functions/ascent/pcl-admin-handoff.js';
import {handleHealth} from './workers/health.mjs';
import {TELW_PUBLIC_SLUGS} from './worker.js';
import {onRequestPost as evaluatePiPractice} from './functions/api/pi-practice/evaluate.js';
import {onRequestPost as coachPiStudio} from './functions/api/pi-studio/coach.js';

// TELW header bar on the ClarionPrep pages that manuvikraman.com links to, so visitors feel they are still on TELW.
const TELW_BAR_PATHS=new Set(['/','/index.html','/account','/account/','/account/index.html','/ascent/institution.html','/ascent/institution']);
const TELW_BAR_HTML='<div class="telwbar" role="banner"><div class="telwbar-in"><a class="telwbar-brand" href="https://telwenglish.com/"><img src="https://manuvikraman.com/telw-logo.png" alt="" width="34" height="34"><span><b>TELW</b><small>ClarionPrep is TELW&#8217;s practice platform</small></span></a><nav class="telwbar-nav" aria-label="TELW"><a href="https://telwenglish.com/#programmes">Programmes</a><a href="https://manuvikraman.com/ielts/">IELTS</a><a href="https://telwenglish.com/trainer-profile/">Trainer</a><a href="https://telwenglish.com/#contact">Contact</a></nav><a class="telwbar-back" href="https://telwenglish.com/">&#8592; Back to TELW</a></div></div>';
const TELW_BAR_CSS='<style id="telwbar-css">.telwbar{background:#f5f4f0;border-bottom:3px solid #c9953a;font-family:Arial,Helvetica,sans-serif;position:relative;z-index:50}.telwbar-in{max-width:1180px;margin:0 auto;padding:8px 20px;display:flex;align-items:center;gap:22px}.telwbar a{text-decoration:none;color:#13233f}.telwbar-brand{display:flex;align-items:center;gap:10px}.telwbar-brand img{width:34px;height:34px;border-radius:50%;background:#fff}.telwbar-brand b{display:block;font:700 18px Georgia,serif;letter-spacing:.02em}.telwbar-brand small{display:block;font-size:12px;color:#5b6676}.telwbar-nav{display:flex;gap:18px;margin-left:auto;font-size:14px}.telwbar-nav a:hover{text-decoration:underline}.telwbar-back{border:1px solid #13233f;border-radius:6px;padding:7px 12px;font-size:14px;font-weight:700;white-space:nowrap}.telwbar-back:hover{background:#13233f;color:#fff!important}@media(max-width:760px){.telwbar-nav{display:none}.telwbar-back{margin-left:auto}.telwbar-brand small{display:none}}</style>';
async function withTelwBar(request,response){
  const url=new URL(request.url);
  if(url.hostname!=='clarionprep.com'&&url.hostname!=='www.clarionprep.com')return response;
  if(!TELW_BAR_PATHS.has(url.pathname)||url.searchParams.has('slug'))return response;
  if(!(response.headers.get('content-type')||'').includes('text/html'))return response;
  return new HTMLRewriter()
    .on('head',{element(e){e.append(TELW_BAR_CSS,{html:true})}})
    .on('body',{element(e){e.prepend(TELW_BAR_HTML,{html:true})}})
    .transform(response);
}

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    const host=url.hostname;
    if(url.pathname.startsWith('/workers/ielts/')||url.pathname.startsWith('/workers/wc/')||url.pathname.startsWith('/workers/pilab/'))return new Response('Not found',{status:404});
    // Workplace Conversations Online (test build, administrator only): clarionprep.com/wc/
    if(url.pathname==='/wc'||url.pathname.startsWith('/wc/')){const wc=await handleWc(request,env);if(wc)return wc;}
    // Administrator hand-offs used by the PI Lab, Live Mock and PCL tiles in the ASCENT apps page.
    // They were Cloudflare Pages functions, which do not run on this Worker, so they are routed here.
    if(request.method==='POST'&&(host==='clarionprep.com'||host==='www.clarionprep.com')){
      if(url.pathname==='/pi-lab/admin-handoff')return piLabAdminHandoff({request,env});
      if(url.pathname==='/live-mock/admin-handoff')return liveMockAdminHandoff({request,env});
      if(url.pathname==='/ascent/pcl-admin-handoff')return pclAdminHandoff({request,env});
    }
    // Daily health check: is the AI working? (result cached for an hour)
    if(url.pathname==='/health/ai'){const h=await handleHealth(request,env);if(h)return h;}
    // PI Lab units (Personal Interview Skills): the API only; the pages are served and gated like the rest of /pi-lab/.
    if(url.pathname==='/pi-lab/units/api'){const pl=await handlePiLabUnits(request,env);if(pl)return pl;}
    // telwenglish.com: TELW's new main address. It shows the same public pages as manuvikraman.com.
    // Tests, payments, the team area and anything else not a public page still open on manuvikraman.com.
    if(host==='www.telwenglish.com')return new Response(null,{status:308,headers:{location:'https://telwenglish.com'+url.pathname+url.search,'cache-control':'no-store'}});
    if(host==='telwenglish.com'){
      const p=url.pathname;
      const appPath=/^\/(ielts|diagnostic|team|book|pay|buy|api|account|admin|workers)(\/|$)/.test(p);
      if(!appPath&&(request.method==='GET'||request.method==='HEAD')){
        const inner=new URL(request.url);inner.hostname='manuvikraman.com';
        const res=await base.fetch(new Request(inner.toString(),request),env);
        if(res.status!==404){
          const loc=res.headers.get('location');
          if(!loc||!loc.startsWith('https://manuvikraman.com'))return res;
          const headers=new Headers(res.headers);headers.set('location',loc.replace('https://manuvikraman.com','https://telwenglish.com'));
          return new Response(res.body,{status:res.status,headers});
        }
      }
      return new Response(null,{status:302,headers:{location:'https://manuvikraman.com'+p+url.search,'cache-control':'no-store'}});
    }
    // The Communication Performance Diagnostic is its own Worker (telw-performance), served at manuvikraman.com/diagnostic/.
    if((host==='manuvikraman.com'||host==='www.manuvikraman.com')&&(url.pathname==='/diagnostic'||url.pathname.startsWith('/diagnostic/'))){
      if(host==='www.manuvikraman.com'||url.pathname==='/diagnostic')return new Response(null,{status:308,headers:{location:'https://manuvikraman.com'+(url.pathname==='/diagnostic'?'/diagnostic/':url.pathname)+url.search}});
      if(!env.PERF_SERVICE?.fetch)return new Response('The diagnostic is not available right now.',{status:503});
      const inner=new URL(request.url);inner.pathname=url.pathname.slice('/diagnostic'.length);
      return env.PERF_SERVICE.fetch(new Request(inner.toString(),request));
    }
    // TELW team area (/team/) and its controls in the trainer admin (/ielts/admin/team/).
    if(host==='manuvikraman.com'||host==='www.manuvikraman.com'){const team=await handleTeam(request,env);if(team)return team;}
    const trainerPortal=await handleTrainerPortal(request,env);
    if(trainerPortal)return trainerPortal;
    const payments=await handlePayments(request,env);
    if(payments)return payments;
    const learnerPortal=await handleLearnerPortal(request,env);
    if(learnerPortal)return learnerPortal;
    if(url.pathname==='/ielts-reading-scoring-private.js')return new Response('Not found',{status:404});
    if(url.pathname==='/oracy/audio-studio-narrator'){
      if(host!=='clarionprep.com'&&host!=='www.clarionprep.com')return new Response('Not found',{status:404});
      if(request.method!=='POST')return new Response('POST required',{status:405});
      return narrateAudioStudio({request,env});
    }
    if(url.pathname==='/api/pi-studio/coach'){
      if(host!=='clarionprep.com'&&host!=='www.clarionprep.com')return new Response('Not found',{status:404});
      if(request.method!=='POST')return new Response(JSON.stringify({error:'POST required'}),{status:405,headers:{'content-type':'application/json'}});
      return coachPiStudio({request,env});
    }
    if(url.pathname==='/api/pi-practice/evaluate'){
      if(host!=='clarionprep.com'&&host!=='www.clarionprep.com')return new Response('Not found',{status:404});
      if(request.method!=='POST')return new Response(JSON.stringify({error:'POST required'}),{status:405,headers:{'content-type':'application/json'}});
      return evaluatePiPractice({request,env});
    }
    if(host==='manuvikraman.com' || host==='www.manuvikraman.com'){
      // The public TELW pages now live on telwenglish.com; send visitors and search engines there.
      const slug=url.pathname.replace(/^\/+|\/+$/g,'');
      // Razorpay checks manuvikraman.com (its registered website): keep its homepage and policy pages loading here.
      const RAZORPAY_KEEP=new Set(['','index.html','terms','privacy-policy','refund-policy','contact']);
      if(host==='manuvikraman.com'&&(request.method==='GET'||request.method==='HEAD')&&!RAZORPAY_KEEP.has(slug)&&TELW_PUBLIC_SLUGS.has(slug)){
        return new Response(null,{status:301,headers:{location:'https://telwenglish.com'+(url.pathname==='/index.html'?'/':url.pathname)+url.search,'cache-control':'no-store'}});
      }
      return base.fetch(request,env);
    }
    if(TELW_BAR_PATHS.has(url.pathname))return withTelwBar(request,await clarion.fetch(request,env));
    return clarion.fetch(request,env);
  }
};
