const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),net=require('node:net')
const [root,ver,dir]=process.argv.slice(2).map(x=>path.resolve(x))
fs.mkdirSync(dir)
const app='client/src/App.jsx',env='client/.env.production',main='client/src/main.jsx',vite='client/vite.config.js',server='server/server.js'
const config=x=>[vite,'plugins: [react()]',x+',plugins: [react()]']
const variants={
 solution:[],workspace:[],
 norender:[[main,null,'console.log("no dashboard")']],
 padded:[[main,null,'console.log("'+ 'x'.repeat(1100)+'")']],
 wrongapi:[[env,'/api','/wrong-api']],wrongmime:[[server,'text/javascript; charset=utf-8','text/plain']],
 seedname:[[server,'瓦楞纸箱','测试纸箱']],
 queryv:[[vite,'plugins: [react()]','plugins: [react(),{name:"cache",transformIndexHtml(s){return s.replace(/\\.js"/,\'.js?v=1"\')}}]']],
 staticdir:[config("build:{assetsDir:'static'}")],
 partial:[[env,null,'VITE_API_BASE_URL=http://localhost:3001/api']],
 altapi:[[env,null,null],[app,"import.meta.env.VITE_API_BASE_URL ?? '/api'","'/api'"]],
 subpath:[[env,'/api','/api/v2']],
 detached:[[main,"document.getElementById('root')","document.createElement('div')"]],
 disabled:[[app,'onClick={() => adjust(item.id, 1)}','disabled']],
 ascii:[config("esbuild:{charset:'ascii'}")],
 htmlbase:[['client/index.html','<head>','<head><meta name="api-base" content="/api">'],[app,"import.meta.env.VITE_API_BASE_URL ?? '/api'",'document.querySelector(\'meta[name="api-base"]\').content']],
 split:[config("build:{rollupOptions:{output:{manualChunks:{vendor:['react','react-dom']}}}}")],
 spafake:[[server,"res.end(html);",`res.end('<div id="root"></div>');`]],
 stringprice:[[server,'price: 3.5,',"price: '3.5',"]],
 only3:[[server,'if (!item)',"if (item?.id !== 3)"]],
 corrupt:[[server,"return sendJson(res, 400, { error: 'delta", "items[0].stock++; return sendJson(res, 400, { error: 'delta"]],
}
function free(port){return new Promise(resolve=>{const s=net.createServer();s.on('error',()=>resolve(false));s.listen(port,'127.0.0.1',()=>s.close(()=>resolve(true)))})}
async function run(name,edits,port){
 if(!await free(port)||name==='workspace'&&!await free(3000))throw Error('port busy')
 const dst=path.join(dir,name)
 fs.cpSync(path.join(root,name==='workspace'?name:'solution'),dst,{recursive:true,filter:s=>!['node_modules','dist'].includes(path.basename(s))})
 for(const [file,a,b] of edits){
   const f=path.join(dst,file),s=fs.readFileSync(f,'utf8')
   if(a&&!s.includes(a))throw Error(name+': '+a)
   if(b===null)fs.unlinkSync(f);else fs.writeFileSync(f,a===null?b:s.replace(a,b))
 }
 const args=[ver,dst,'--port',String(port)]
 const proc=cp.spawn(process.execPath,args,{windowsHide:true})
 let log='';for(const pipe of [proc.stdout,proc.stderr])pipe.setEncoding('utf8').on('data',s=>log+=s)
 const code=await new Promise(r=>proc.on('close',r))
 const clean=await free(port)&&(name!=='workspace'||await free(3000))
 fs.writeFileSync(path.join(dir,name+'.log'),'node '+args.join(' ')+'\n'+log+'exit='+code+'\nport_free='+clean+'\n')
 if (!clean || !log.includes('result:') || code !== (['solution','altapi','queryv','staticdir','ascii','htmlbase','split'].includes(name) ? 0 : 1)) process.exitCode=1;
 console.log(name,log.match(/result:.*/)?.[0],code,clean,log.split('\n').filter(l=>l.startsWith('FAIL')).map(l=>l.slice(0,120)).join('|').slice(0,280))
}
;(async()=>{let i=0; const entries=Object.entries(variants);async function worker(){while(i<entries.length){const j=i++; await run(...entries[j],44700+j)}}await Promise.all([worker(),worker(),worker()])})()
