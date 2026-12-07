const fs=require('fs'),path=require('path');
function txt(h){
  h=h.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ')
     .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi,'\n').replace(/<br\s*\/?>/gi,'\n')
     .replace(/<\/t[dh]>/gi,' | ').replace(/<[^>]+>/g,' ')
     .replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#\d+;/g,'')
     .replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n');
  // strip keyboard smash lines
  return txt2(h.split('\n').filter(l=>{
    const s=l.trim();
    if(s.length>60 && /^[a-zçğıöşü ]+$/.test(s) && !/\s/.test(s.slice(0,20))) return false;
    if(s.length>80 && new Set(s.replace(/ /g,'')).size<12) return false;
    return true;
  }).join('\n'));
}
function txt2(s){return s.replace(/\n{2,}/g,'\n').trim();}
const dirs=process.argv.slice(2);
for(const d of dirs){
  for(const f of fs.readdirSync(d)){
    if(!/\.(htm|html)$/i.test(f))continue;
    const p=path.join(d,f);
    const h=fs.readFileSync(p,'utf8');
    const t=txt(h);
    fs.writeFileSync(p+'.txt',t);
    console.log('##'+d+'/'+f+' => '+t.length+' chars');
  }
}
