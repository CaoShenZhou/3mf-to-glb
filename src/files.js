function safeName(name){
 let stem=name.normalize('NFC').trim().replace(/\.glb$/i,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^\.+|[ .]+$/g,'').slice(0,120)
 while(encoder.encode(stem).length>238)stem=stem.slice(0,-1)
 return stem.replace(/[\ud800-\udbff]$/,'')||'model'
}
function classify(file,path=file.webkitRelativePath||file.name){
 const match=/^(.*)\.(3mf)$/i.exec(file.name)
 if(!match||file.name.startsWith('.'))return null
 return {file,dir:path.slice(0,path.length-file.name.length).replace(/\/$/,'').normalize('NFC'),base:match[1].normalize('NFC')}
}
async function dropped(transfer){
 const queue=Array.from(transfer.items||[],i=>({entry:i.webkitGetAsEntry?.(),file:i.getAsFile()}))
 const output=[]
 async function visit(entry,parent){
 const path=parent+entry.name
 if(entry.isFile){
 if(/\.3mf$/i.test(path))output.push(classify(await new Promise((ok,no)=>entry.file(ok,no)),path))
 }else if(entry.isDirectory){
 const reader=entry.createReader()
 while(true){
 const batch=await new Promise((ok,no)=>reader.readEntries(ok,no))
 if(!batch.length)break
 for(const child of batch)await visit(child,path+'/')
 }
 }
 }
 if(!queue.length)return Array.from(transfer.files,f=>classify(f)).filter(Boolean)
 for(const {entry,file} of queue){
 if(entry)await visit(entry,'')
 else if(file)output.push(classify(file))
 }
 return output.filter(Boolean)
}

function uniqueName(base,used){
 const stem=safeName(base)
 let name=stem,n=1
 while(used.has(name.toLowerCase()))name=stem+'_'+(++n)
 used.add(name.toLowerCase())
 return name+'.glb'
}
