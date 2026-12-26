// Local-only fixture. Do not serve the repository, .env, Vite or the application API.
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {networkInterfaces} from 'node:os';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
const mock=resolve('tests/safari/mock.ts');
const built=await build({entryPoints:['tests/safari/preview.tsx'],bundle:true,write:false,minify:true,
  jsx:'automatic',target:'safari15',define:{'process.env.NODE_ENV':'"production"'},
  alias:{'@/lib/planner/agenda.functions':mock,'@/lib/notify/client':mock},
  plugins:[{name:'fixture-only',setup(ctx){
    ctx.onLoad({filter:/workspace\/agenda\.tsx$/},async({path})=>({
      contents:(await (await import('node:fs/promises')).readFile(path,'utf8')).replace('crypto.randomUUID()','String(++window.demoId)'),loader:'tsx'
    }));
  }}]});
const js=built.outputFiles[0].text;
if(/martgor\.shop|supabase\.co|voicemonkey\.io|fetch\(/i.test(js))throw Error('Unexpected external dependency');
const page=`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>MA² local</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f4f1fb;color:#26133a;font:16px/1.45 system-ui}main{max-width:600px;margin:auto;padding:26px 16px 60px}header{font-weight:800;letter-spacing:2px;color:#624397}section{background:white;border-radius:18px;padding:18px;margin:16px 0}h2{margin:0}button,input,select,summary{max-width:100%;min-height:44px;font-size:16px;padding:9px;border-radius:10px;border:1px solid #c5b5e2;margin:5px 0}button,summary{color:white;background:#502381;cursor:pointer}button:disabled{opacity:.55}fieldset{min-width:0;border:0;padding:6px 0}label{display:block;overflow-wrap:anywhere}input:not([type=checkbox]),select,button{width:100%}input[type=checkbox]{vertical-align:middle}.line-through{text-decoration:line-through}</style><div id="root"></div><script>window.demoId=0;${js.replaceAll('</script','<\\/script')}</script></html>`;
const ips=process.argv.includes('--check')?[]:Object.values(networkInterfaces()).flat().filter(n=>n.family==='IPv4'&&/^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(n.address));
const ip=ips.find(i=>i.address===process.argv[2])?.address||ips[0]?.address||'127.0.0.1';
const route='/'+randomBytes(18).toString('hex');
const server=createServer((req,res)=>{
 if(req.method!=='GET'||req.url!==route){res.writeHead(404);res.end();return}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline';connect-src 'none';form-action 'none';frame-ancestors 'none'"});res.end(page);
});
if(process.argv.includes('--check')){
 server.listen(0,'127.0.0.1',async()=>{
  const base='http://127.0.0.1:'+server.address().port;
  try{
   const r=await fetch(base+route);
   if(!r.ok||!(await r.text()).includes('08:17')||!r.headers.get('content-security-policy').includes("connect-src 'none'")||
      (await fetch(base+'/.env')).status!==404)throw Error("Fixture failed");
   console.log('OK local fixture, isolated routes, CSP, bytes',Buffer.byteLength(page));
  }finally{server.close()}
 });
}else{
 server.listen(0,ip,()=>console.log('Safari · 30 min · http://'+ip+':'+server.address().port+route));
 setTimeout(()=>server.close(),1800000).unref();
}
