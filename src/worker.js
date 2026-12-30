// Keep large XML scans and GLB assembly off the rendering thread.
function convertFile({buffer,base,split,keep,remaining},progress){
 progress('解析 3MF 模型')
 const scene=loadScene(buffer,keep)
 const sets=split?scene.parts.map(part=>[part]):[scene.parts]
 const used=new Set(),results=[]
 for(let i=0;i<sets.length;i++){
  if(i%20===0)progress('生成 GLB'+(split?' · '+(i+1)+' / '+sets.length:''))
  const parts=sets[i]
  const name=uniqueName(split?base.slice(0,60)+'_'+String(i+1).padStart(3,'0')+'_'+parts[0].name:base,used)
  const result=exportGLB(scene,parts,name)
  remaining-=result.data.byteLength
  check(remaining>=0,'本批输出超过 512 MB，请分批处理')
  results.push(result)
 }
 return results
}
self.onmessage=e=>{
 try{
  const results=convertFile(e.data,progress=>self.postMessage({progress}))
  self.postMessage({results},results.map(r=>r.data))
 }catch(error){self.postMessage({error:error.message||'转换失败'})}
}
