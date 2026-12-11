// Daily health check for clarionprep.com, telwenglish.com and manuvikraman.com.
// Each check says what a working app answers. Anything else is reported as a problem.
// Locked apps answer 401 (the "checking access" page) to a visitor who is not signed in: that is normal.
const OK_PAGE=[200,301,302,303,307,308,401];
const checks=[
  // [name, url, method, allowed statuses, text the answer must contain (optional)]
  ['ClarionPrep home','https://clarionprep.com/','GET',[200],'<html'],
  ['ClarionPrep checkout','https://clarionprep.com/buy/','GET',[200]],
  ['ASCENT','https://clarionprep.com/ascent/','GET',[200]],
  ['ASCENT admin sign-in','https://clarionprep.com/ascent/admin-login.html','GET',OK_PAGE],
  ['Admin Hub','https://clarionprep.com/admin/apps.html','GET',OK_PAGE],
  ['ORACY','https://clarionprep.com/oracy/','GET',[200]],
  ['WC Online sign-up','https://clarionprep.com/wc/start/','GET',[200]],
  ['PI Lab','https://clarionprep.com/pi-lab/','GET',OK_PAGE],
  ['PI Lab units','https://clarionprep.com/pi-lab/units/','GET',OK_PAGE],
  ['GD Lab','https://clarionprep.com/gd-lab/','GET',OK_PAGE],
  ['Dialogue Lab','https://clarionprep.com/dialogue-lab/','GET',OK_PAGE],
  ['PI Prep','https://clarionprep.com/prep/pi/','GET',OK_PAGE],
  ['GD Prep','https://clarionprep.com/prep/gd/','GET',OK_PAGE],
  ['Placement Readiness Pass','https://clarionprep.com/pass/','GET',OK_PAGE],
  ['WCT','https://clarionprep.com/public-wct/','GET',OK_PAGE],
  ['PI/GD Practice','https://clarionprep.com/public-practice/','GET',OK_PAGE],
  ['ASK-TEST-PROVE','https://clarionprep.com/pi-practice/','GET',[200]],
  ['Presentation Skills','https://clarionprep.com/presentation-skills/','GET',OK_PAGE],
  ['Career Track Fit','https://clarionprep.com/career-track-fit/','GET',OK_PAGE],
  ['CAT Simulator','https://cat.clarionprep.com/','GET',OK_PAGE],
  ['TELW website','https://telwenglish.com/','GET',[200],'TELW'],
  ['TELW Interview Skills page','https://telwenglish.com/interview-skills/','GET',[200]],
  ['manuvikraman.com','https://manuvikraman.com/','GET',[200]],
  ['IELTS','https://manuvikraman.com/ielts/','GET',[200]],
  ['Communication Diagnostic','https://manuvikraman.com/diagnostic/','GET',[200]],
  // Behind-the-scenes parts. Without a sign-in they must refuse politely, not be missing (404) or crash (5xx).
  ['PI Lab units app server','https://clarionprep.com/pi-lab/units/api','POST',[403],'PI Lab'],
  ['Live Mock admin hand-off','https://clarionprep.com/live-mock/admin-handoff','POST',[403],'Administrator access required'],
  ['PCL admin hand-off','https://clarionprep.com/ascent/pcl-admin-handoff','POST',[403],'Administrator access required'],
  ['PI Lab admin hand-off','https://clarionprep.com/pi-lab/admin-handoff','POST',[404],'Not found.'],
  ['PI Practice AI','https://clarionprep.com/api/pi-practice/evaluate','POST',[400,401,403]],
  // The AI itself: text and speech.
  ['AI (text and speech)','https://clarionprep.com/health/ai','GET',[200],'"ok":true'],
];
const problems=[];
for(const [name,url,method,allowed,must] of checks){
  let status=0,body='';
  for(let attempt=1;attempt<=2;attempt++){ // one retry, so a single blip is not reported
    try{
      const r=await fetch(url,{method,redirect:'manual',headers:{'user-agent':'TELW daily health check','content-type':'application/json'},body:method==='POST'?'{}':undefined,signal:AbortSignal.timeout(30000)});
      status=r.status;body=await r.text().catch(()=>'');
    }catch(e){status=0;body=String(e?.message||e)}
    if(allowed.includes(status)&&(!must||body.includes(must)))break;
    if(attempt===1)await new Promise(r=>setTimeout(r,5000));
  }
  const good=allowed.includes(status)&&(!must||body.includes(must));
  console.log(`${good?'OK  ':'FAIL'} ${name} — ${status||'no answer'}`);
  if(!good)problems.push(`- **${name}** (${url}): answered ${status||'nothing'}${must&&!body.includes(must)?`, without "${must}"`:''}${name.startsWith('AI')?' — '+body.slice(0,300):''}`);
}
const fs=await import('node:fs');
fs.writeFileSync('health-problems.md',problems.join('\n'));
if(problems.length){console.log('\n'+problems.length+' problem(s) found.');process.exitCode=1}else console.log('\nEverything answered as expected.');
