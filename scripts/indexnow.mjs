// Notify only about changed public URLs. Never pass an API credential to IndexNow.
import {mkdirSync, readFileSync, writeFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
const host = 'med.sencium.org';
const file = 'sitemap.xml';
const key = process.env.INDEXNOW_KEY;
if (!/^[0-9a-f]{32}$/.test(key || '')) throw Error('Missing IndexNow verification key');
const hashes = {};
const state = '.indexnow/pages.json';
const prev = existsSync(state) ? JSON.parse(readFileSync(state,'utf8')) : {};
const map = readFileSync('dist/'+file,'utf8');
for(const m of map.matchAll(/<loc>([^<]+)<\/loc>/g)){
  const url = new URL(m[1].replaceAll('&amp;', '&'));
  if(url.origin !== 'https://'+host) throw Error('Unexpected sitemap origin');
  const path = decodeURI(url.pathname);
  const html = readFileSync('dist'+path+(path.endsWith('/')?'index.html':'.html'),'utf8');
  const stable = html.replace(/(?:src|href)="\/(assets|_astro)\/[^"]+"/g,'');
  hashes[url.href] = createHash('sha256').update(stable).digest('hex');
}
if(!Object.keys(hashes).length) throw Error('Empty sitemap');
const urlList = [...new Set([...Object.keys(hashes), ...Object.keys(prev)])]
  .filter(u=>hashes[u]!==prev[u] && new URL(u).origin==='https://'+host);
if (process.argv.includes('--check')) {
  console.log('Checked pages:',Object.keys(hashes).length);
  process.exit(0);
}
if(urlList.length){
  const keyLocation = 'https://'+host+'/'+key+'.txt';
  let ok=false;
  for(let i=0;i<7;i++){
    const r=await fetch(keyLocation,{redirect:'manual',signal:AbortSignal.timeout(12000)});
    if(r.ok && (await r.text()).trim()===key){ok=true;break;}
    await wait(8000);
  }
  if(!ok) throw Error('Published verification file not ready');
  for(let i=0;i<urlList.length;i+=500){
    const r=await fetch('https://api.indexnow.org/indexnow',{
      method:'POST',headers:{'Content-Type':'application/json; charset=utf-8'},
      body:JSON.stringify({host,key,keyLocation,urlList:urlList.slice(i,i+500)}),
      signal:AbortSignal.timeout(30000)
    });
    console.log(host, 'IndexNow HTTP', r.status, 'URLs',urlList.slice(i,i+500).length);
    if(![200,202].includes(r.status)) {
      console.log((await r.text()).replaceAll(key,'[redacted]').slice(0,240));
      throw Error('Submission not accepted');
    }
    if(i+500<urlList.length) await wait(2000);
  }
}
mkdirSync('.indexnow',{recursive:true});
writeFileSync(state,JSON.stringify(hashes));
