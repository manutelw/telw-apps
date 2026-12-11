// Finds buttons on the administrator pages that do nothing when clicked.
// A button works if: it has an id that some script uses, or a data-* / onclick attribute, or it submits a form.
import fs from 'node:fs';
const PAGES=['ascent/admin-settings.html','admin/apps.html'];
const allJs=[];
for(const dir of ['ascent','admin']){for(const f of fs.readdirSync(dir)){if(/\.(js|html)$/.test(f))allJs.push(fs.readFileSync(dir+'/'+f,'utf8'))}}
const corpus=allJs.join('\n')+fs.readFileSync('admin-browser-gateway.js','utf8');
const problems=[];
for(const page of PAGES){
  if(!fs.existsSync(page))continue;
  const html=fs.readFileSync(page,'utf8');
  const inForm=[];
  for(const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)){
    const attrs=m[1],label=m[2].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,60);
    if(/\bonclick=|\bdata-[a-z-]+=|type="submit"|\bdisabled\b/i.test(attrs))continue;
    const id=(attrs.match(/\bid="([^"]+)"/)||[])[1];
    if(id){
      const uses=corpus.split(id).length-1; // the definition itself counts once
      if(uses>1)continue;
      problems.push(`${page}: button "${label}" (id ${id}) is not connected to any script`);
    }else if(!/type="button"/i.test(attrs)){continue}
    else problems.push(`${page}: button "${label}" has no id or action`);
  }
}
if(problems.length){console.log(problems.join('\n'));process.exitCode=1}else console.log('No dead buttons found.');
