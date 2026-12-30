let items=[],jobs=[],selected=null,running=false,viewer=null,revision=0
const mb=bytes=>(bytes/1048576).toFixed(2)+' MB'
function notify(text){el('message').textContent=text;el('message').hidden=!text}
function working(text){el('progress').hidden=!text;el('progressText').textContent=text}
function resetView(){
 revision++;selected=null;working('')
 viewer?.clear()
 el('empty').hidden=false;el('emptyTitle').textContent='等待模型转换';el('emptyTip').textContent='转换完成后，可在这里查看 3D 模型'
 el('stageHint').hidden=true;el('resultName').textContent='转换结果';el('stats').textContent='暂无可下载的文件'
 el('download').disabled=true
 for(const b of all('nav button'))b.disabled=true
}
function update(){
 const count=items.length,split=el('split').checked
 const text=count===1?items[0].file.name:count?count+' 个 3MF 文件':'拖入 3MF 模型'
 el('modelTitle').textContent=text
 el('model').title=text
 el('modelText').textContent=count?mb(items.reduce((n,x)=>n+x.file.size,0))+' · 点击重新选择':'或点击选择文件，支持批量导入'
 el('modelBox').classList.toggle('loaded',!!count)
 for(const id of ['folder','demo','model','merge','split','keep','convert'])el(id).disabled=running
 el('reset').disabled=running||!count
 el('filename').disabled=running||count!==1
 el('filename').placeholder=count>1?'使用源文件名':'自动命名'
 el('modeHint').textContent=split?'每个零件生成一个 GLB，可打包下载 ZIP。':'每个源文件生成一个 GLB，保留独立的零件节点。'
 $('label[for="filename"]').textContent=split?'名称前缀':'输出名称'
 el('convert').innerHTML=icon('transform')+(running?'正在转换…':count>1?'批量转换 ('+count+')':'开始转换')
 queue()
}
function queue(){
 const rows=el('rows'),ok=jobs.filter(j=>j.result).length
 el('queue').hidden=jobs.length<2
 el('count').textContent=ok+' / '+jobs.length
 el('zip').disabled=running||!ok
 rows.replaceChildren()
 if(jobs.length<2)return
 for(let job of jobs){
 const row=document.createElement('div'),path=document.createElement('button'),b=document.createElement('b'),sub=document.createElement('small'),status=document.createElement('span'),dl=document.createElement('button')
 row.className='job flex'+(selected===job?' active':'')
 path.className='path';path.disabled=!job.result||running;path.onclick=()=>show(job)
 b.textContent=job.name
 sub.textContent=job.error||job.result.warnings.join('、')||job.source
 sub.title=sub.textContent;path.append(b,sub)
 const warn=job.result?.warnings.length
 status.className='tag '+(job.error?'bad':warn?'warn':'done')
 status.textContent=job.error?'失败':warn?'有提示':mb(job.result.data.byteLength)
 dl.innerHTML=icon('download');dl.title='下载 '+job.name;dl.disabled=!job.result;dl.onclick=()=>saveGLB(job)
 row.append(path,status,dl);rows.append(row)
 }
}
function refresh(){
 jobs=[];resetView()
 el('filename').value=items.length===1?safeName(items[0].base):''
 update();notify('')
}
function importItems(list){
 if(running)return
 if(!list.length){notify('请选择 .3mf 文件，或导入包含该文件的文件夹。');return}
 items=list
 refresh()
}
el('model').onclick=()=>el('files').click()
el('demo').onclick=()=>{
 importItems([classify(new File([demo3MF()],'Robot.3mf'))])
 el('convert').click()
}
el('folder').onclick=()=>el('folders').click()
for(let i of ['files','folders'])el(i).onchange=e=>{
 const list=Array.from(e.target.files,f=>classify(f)).filter(Boolean)
 e.target.value='';importItems(list)
}
el('help').onclick=()=>el('guide').showModal()
el('close').onclick=()=>el('guide').close()
el('reset').onclick=()=>{items=[];refresh()}
let dragTimer
window.ondragover=e=>{
 e.preventDefault();if(running)return
 el('drag').hidden=false;clearTimeout(dragTimer);dragTimer=setTimeout(()=>el('drag').hidden=true,400)
}
window.ondrop=async e=>{
 e.preventDefault();el('drag').hidden=true;if(running)return
 try{importItems(await dropped(e.dataTransfer))}catch{notify('无法读取拖入的目录，请使用「导入文件夹」。')}
}
function save(data,name,type){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}))
 a.download=name;document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function saveGLB(job){save(job.result.data,job.name,'model/gltf-binary')}
el('filename').oninput=()=>{
 if(items.length!==1||!jobs.length)return
 const base=safeName(el('filename').value||items[0].base)
 const used=new Set()
 for(const job of jobs)if(job.result){
  job.name=job.result.name=uniqueName((job.suffix?base.slice(0,60):base)+job.suffix,used)
 }
 if(selected)el('resultName').textContent=selected.name
 queue()
}
el('download').onclick=()=>{if(selected)saveGLB(selected)}
el('zip').onclick=()=>{try{save(zipFiles(jobs.filter(j=>j.result).map(j=>j.result)),'MeshShift.zip')}catch(e){notify(e.message)}}
async function show(job){
 const id=++revision,r=job.result
 selected=job;queue()
 el('download').disabled=false;el('resultName').textContent=job.name
 const stats=[mb(r.data.byteLength),r.triangles.toLocaleString()+' 面',r.textures+' 贴图',r.parts+' 零件'].join(' · ')
 el('stats').textContent=stats;el('stats').title=stats
 if(jobs.length===1)notify(r.warnings.join('、'))
 working('载入 3D 预览')
 try{
 viewer??=createPreview()
 await viewer.show(r)
 if(id!==revision)return
 el('empty').hidden=true;el('stageHint').hidden=false
 for(const b of all('nav button'))b.disabled=false
 }catch(e){
 if(id!==revision)return
 console.warn(e);viewer?.clear();$('canvas').hidden=true;el('empty').hidden=false
 el('emptyTitle').textContent='转换完成，可下载 GLB'
 el('emptyTip').textContent='预览不可用，请在支持 WebGL 2 的浏览器中打开'
 el('stageHint').hidden=true;for(const b of all('nav button'))b.disabled=true
 }finally{if(id===revision)working('')}
}
el('merge').onchange=el('split').onchange=el('keep').onchange=()=>{
 if(jobs.length){jobs=[];resetView();notify('导出设置已修改，请重新转换。')}
 update()
}
function processFile(input,report){
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}))
  let worker
  try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
  worker.onmessage=({data})=>{
   if(data.progress)return report(data.progress)
   worker.terminate()
   if(data.error)reject(Error(data.error))
   else resolve(data.results)
  }
  worker.onerror=e=>{worker.terminate();reject(Error(e.message||'浏览器未能启动转换线程，请使用新版 Chrome 或 Edge'))}
  worker.postMessage(input,[input.buffer])
 })
}
el('convert').onclick=async()=>{
 if(running)return
 if(!items.length){el('files').click();return}
 running=true;jobs=[];resetView();notify('');update()
 let remaining=512*1048576
 const split=el('split').checked,keep=el('keep').checked,used=new Set()
 try{
  for(const [i,item] of items.entries()){
   const {file,dir}=item,source=dir?dir+'/'+file.name:file.name
   const base=safeName(items.length===1&&el('filename').value.trim()||item.base)
   const report=msg=>working((items.length>1?(i+1)+' / '+items.length+'　':'')+msg)
   report('读取源文件')
   try{
    check(file.size<=384*1048576,'单个源文件请控制在 384 MB 以内')
    const results=await processFile({buffer:await file.arrayBuffer(),base,split,keep,remaining},report)
    for(const result of results){
     remaining-=result.data.byteLength
     const suffix=result.name.slice(split?Math.min(60,base.length):base.length,-4)
     const name=result.name=uniqueName(result.name,used)
     jobs.push({source,name,result,suffix})
    }
   }catch(e){jobs.push({source,name:file.name,error:e.message||'转换失败'})}
  }
 }finally{running=false;working('');update()}
 const done=jobs.filter(j=>j.result)
 if(done.length)await show(done[0])
 if(!done.length)notify(jobs[0].error||'转换失败，请检查下方列表。')
 else if(done.length<jobs.length)notify('部分文件转换失败，请查看导出列表。ZIP 仅包含成功的结果。')
}
update()
