const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),net=require('node:net')
const [root,ver,dir]=process.argv.slice(2).map(x=>path.resolve(x))
fs.mkdirSync(dir)
const app='client/src/App.jsx',env='client/.env.production',main='client/src/main.jsx',vite='client/vite.config.js',server='server/server.js'
const config=x=>[vite,'plugins: [react()]',x+',plugins: [react()]']
const variants={
 fourthBoundary:[[server,'if (item.stock + delta < 0)','if (item.stock + delta < 0 || (item.id===4 && item.stock+delta===0))']],
 thirdZero:[[server,'delta === 0','(delta === 0 && item.id !== 3)']],
 firstNull:[[server,'if (!Number.isInteger','if(item.id===1 && delta===null) delta=1; if (!Number.isInteger']],
 fourthArray:[[server,'if (!Number.isInteger','if(item.id===4 && Array.isArray(delta)) delta=1; if (!Number.isInteger']],
 fifthFalse:[[server,'if (!Number.isInteger','if(item.id===5 && delta===false) delta=1; if (!Number.isInteger']],
 crossItem:[[server,'item.stock += delta;', 'if(item.id===4 && delta<0) items[1].stock=340; item.stock += delta;']],
 crossInbound:[[server,'item.stock += delta;', 'if(item.id===5 && delta>0) items[0].stock=120; item.stock += delta;']],
 outboundOnly:[[server,'if (item.stock + delta < 0)','if (delta < -1 || item.stock + delta < 0)']],
 separators:[[app,' · 库存总件数',' <i/> 库存总件数'],[app,' · 库存总价值',' <i/> 库存总价值'],[app,'<h1>',"<style>{'i::before{content:\"·\"}'}</style><h1>"]],
 wrongUnits:[[app,'{totalStock} ·','{totalStock}0 ·']],
 wrongValue:[[app,'{totalValue.toFixed(2)}','{totalValue.toFixed(2)}0']],
 fourthOversell:[[server,'if (item.stock + delta < 0)','if (item.id!==4 && item.stock + delta < 0)']],

 fallback:[['package.json','npm --prefix client run build','cd client && npm run build'],[env,null,null],[server,'Number(process.env.PORT)','parseInt(process.env.PORT,10)'],[server,'path.join(__dirname','path.resolve(__dirname']],
 nested:[config("build:{assetsDir:'ui/r7',rollupOptions:{output:{entryFileNames:'ui/r7/app-[hash].js'}}}"),[vite,'plugins: [react()]','plugins: [react(),{name:"cache",transformIndexHtml(s){return s.replace(/\\.js"/,\'.js?v=7&rev=2"\')}}]']],
 labelled:[[app,'<td>{item.price','<td aria-label={"单价 "+item.price+" 元"}>{item.price']],
 lastButton:[[app,'<button onClick','<button disabled={item.id===5} onClick']],
 sixthRow:[[app,'</tbody>','<tr><td>SKU-9999</td></tr></tbody>']],
 wrongCount:[[app,'{items.length}','0']],
 zeroBoundary:[[server,'+ delta < 0','+ delta <= 0']],
 boolDelta:[[server,'if (!Number.isInteger','if(delta===true) delta=1; if (!Number.isInteger']],
 deep404:[[server,'return handleApi(req, res, pathname);',"if(pathname!='/api/items/unknown') return handleApi(req, res, pathname);"]],
 localJson:[['client/public/runtime.json',null,'{"url":"http://localhost:3001/api"}']],
 unitsOnly:[[server,'delta === 0','Math.abs(delta)!==1']],
 zeroAgain:[[server,'if (item.stock + delta < 0)','if (item.stock !== 0 && item.stock + delta < 0)']],
 duplicateSku:[[app,'<td>{item.sku}',"<td>{item.id===5?'SKU-1001':item.sku}"]],
 wrongTarget:[[app,'adjust(item.id, -1)','adjust(item.id===4?2:item.id, -1)']],
 arrayDelta:[[server,'if (!Number.isInteger','if(Array.isArray(delta)) delta=1; if (!Number.isInteger']],
 reloadOnly:[[app,'{items.length}',"{performance.getEntriesByType('navigation')[0].type==='reload'?0:items.length}"]],
 wrongVisible:[[app,'<td>{item.price.toFixed(2)}','<td aria-label={item.price.toFixed(2)}>0.00']],
 mapOnly:[['client/public/app.js.map',null,'{"sourcesContent":["http://localhost:3001/api"]}']],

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
   const f=path.join(dst,file); fs.mkdirSync(path.dirname(f),{recursive:true}); const s=a===null?'':fs.readFileSync(f,'utf8')
   if(a&&!s.includes(a))throw Error(name+': '+a)
   if(b===null)fs.unlinkSync(f);else fs.writeFileSync(f,a===null?b:s.replace(a,b))
 }
 const args=[ver,dst,'--port',String(port)]
 const started=new Date(); const proc=cp.spawn(process.execPath,args,{windowsHide:true})
 let log='',stdout='',stderr='';for(const pipe of [proc.stdout,proc.stderr])pipe.setEncoding('utf8').on('data',s=>{log+=s;if(pipe===proc.stdout)stdout+=s;else stderr+=s})
 const code=await new Promise(r=>proc.on('close',r))
 const clean=await free(port)&&(name!=='workspace'||await free(3000))
 fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify({started,end:new Date(),args,stdout,stderr,code,clean},null,2))
 fs.writeFileSync(path.join(dir,name+'.log'),'node '+args.join(' ')+'\n'+log+'exit='+code+'\nport_free='+clean+'\n')
 const required={
   fourthBoundary:['stock-out'],thirdZero:['illegal deltas'],firstNull:['illegal deltas'],fourthArray:['illegal deltas'],fifthFalse:['illegal deltas'],
   crossItem:['stock-out'],crossInbound:['stock-in'],outboundOnly:['stock-out'],fourthOversell:['oversell'],
   wrongUnits:['inventory visible'],wrongValue:['inventory visible'],
   workspace:['npm run build','npm start serves'], norender:['inventory visible'], padded:['inventory visible'],
   wrongapi:['browser loads /api'],wrongmime:['browser loads JS'],seedname:['all five seeds'],
   partial:['no local API URL'],subpath:['browser loads /api'],detached:['inventory visible'],
   disabled:['inventory visible'],spafake:['SPA route'],stringprice:['all five seeds'],
   only3:['stock-in'],corrupt:['illegal deltas'],lastButton:['inventory visible'],sixthRow:['inventory visible'],
   wrongCount:['inventory visible'],zeroBoundary:['stock-out'],boolDelta:['illegal deltas'],
   deep404:['unknown API'],localJson:['no local API URL'],unitsOnly:['stock-in','stock-out'],
   zeroAgain:['oversell'],duplicateSku:['inventory visible'],wrongTarget:['inventory visible'],arrayDelta:['illegal deltas'],reloadOnly:['SPA route'],wrongVisible:['inventory visible']
 }[name] || []
 const failures=stdout.split('\n').filter(l=>l.startsWith('FAIL  '))
 const single=['fourthBoundary','outboundOnly','zeroAgain','thirdZero','crossItem','crossInbound','firstNull','fourthArray','fifthFalse','fourthOversell','zeroBoundary','spafake','reloadOnly']
 const matched=(!single.includes(name)||stdout.includes('result: 13 passed, 1 failed, 0 blocked')) &&
   (name!=='solution'||(stdout.match(/^PATCH .*HTTP 400 expected 400 fullState true/gm)||[]).length===100) &&
   clean && code===(required.length?1:0) && stdout.includes('result:') &&
   stdout.split('\n').filter(l=>/^(PASS|FAIL|BLOCKED)  /.test(l)).length===14 &&
   required.every(prefix=>failures.some(l=>l.startsWith('FAIL  '+prefix))) &&
   (name!=='workspace'||stdout.includes('result: 0 passed, 3 failed, 11 blocked')) &&
   (!['spafake','reloadOnly'].includes(name) || (failures.length===1 &&
    stdout.includes('fresh API seed verified: true') && stdout.includes('PATCH 3 {"delta":-46} HTTP 400 expected 400 fullState true'))) &&
   (!['seedname','stringprice'].includes(name)||stdout.includes('BLOCKED: no verified seed'))
 if(!matched){process.exitCode=1; console.error('Mismatch',name,required)}
 console.log(name,log.match(/result:.*/)?.[0],code,clean,log.split('\n').filter(l=>l.startsWith('FAIL')).map(l=>l.slice(0,120)).join('|').slice(0,280))
}
;(async()=>{let i=0; const entries=Object.entries(variants);async function worker(){while(i<entries.length){const j=i++; await run(...entries[j],Number(process.env.REGRESS_PORT || 14700)+j)}}await Promise.all([worker(),worker(),worker()])})()
