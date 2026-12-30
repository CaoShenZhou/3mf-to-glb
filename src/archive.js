const MiB=1048576
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)

// Resolve a package URI without ever passing it to a network or filesystem API.
function partPath(path,from=''){
 const result=path.startsWith('/')?[]:from.split('/').slice(0,-1)
 for(const s of path.replaceAll('\\','/').split('/')){
  if(!s||s==='.')continue
  if(s==='..'){check(result.length,'无效的资源路径');result.pop()}
  else result.push(s)
 }
 return result.join('/').normalize('NFC').toLowerCase()
}

function openArchive(buffer){
 const data=new Uint8Array(buffer),view=new DataView(buffer)
 const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true)
 let end=data.length-22
 const min=Math.max(0,end-65535)
 while(end>=min&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==data.length))end--
 check(end>=min,'无法打开 3MF，请确认文件完整且没有解压')
 let pos=u32(end+16),count=u16(end+10)
 check(!u32(end+4)&&count<65535&&pos+u32(end+12)===end,'不支持分卷或 ZIP64 归档')
 const files=new Map()
 for(let i=0;i<count;i++){
  check(pos+46<=end&&u32(pos)===0x02014b50,'3MF 文件目录损坏')
  const n=u16(pos+28),next=pos+46+n+u16(pos+30)+u16(pos+32)
  check(next<=end,'3MF 目录超出范围')
  const raw=decode(data.subarray(pos+46,pos+46+n))
  if(!raw.endsWith('/')){
   const key=partPath(raw)
   check(!files.has(key),'3MF 内包含重名资源')
   files.set(key,pos)
  }
  pos=next
 }
 let total=0
 function read(key){
  const i=files.get(key)
  check(i!==undefined,'找不到内部资源 '+key)
  const p=u32(i+42),method=u16(i+10),size=u32(i+24),n=u32(i+20)
  check(p+30<=end&&u32(p)===0x04034b50&&!(u16(i+8)&1),'资源已加密或文件头损坏')
  const start=p+30+u16(p+26)+u16(p+28)
  check(start+n<=u32(end+16)&&(method===8||method===0&&n===size),'不支持的 ZIP 压缩方法或资源长度')
  check((total+=size)<=384*MiB,'读取的资源超过 384 MB，请拆分源文件')
  const bytes=data.subarray(start,start+n)
  const out=method===8?inflateZip(bytes,size,key):bytes
  check(crc32(out)===u32(i+16),'资源校验失败：'+key)
  return out
 }
 function resolve(path,from){
  check(path&&!/^[a-z]+:|^\/\//i.test(path),'仅支持包内资源')
  const key=partPath(path,from)
  if(files.has(key))return key
  try{return partPath(decodeURIComponent(path),from)}catch{return key}
 }
 return {files,read,resolve,text:key=>decode(read(key))}
}

function xmlValue(s){
 if(!s.includes('&'))return s
 const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}
 return s.replace(/&(amp|lt|gt|quot|apos|#x[\da-fA-F]+|#\d+);/g,(_,k)=>
  k[0]==='#'?String.fromCodePoint(k[1]==='x'?parseInt(k.slice(2),16):Number(k.slice(1))):entities[k])
}

// Event-based reader for attribute-based 3MF elements. Avoid a DOM node per face.
function scanXML(xml,open,close=()=>{}){
 const stack=[]
 const tags=/<(?:!--[\s\S]*?--|!\[CDATA\[[\s\S]*?\]\]|\?[\s\S]*?\?|(?:[^<>"']|"[^"]*"|'[^']*')+)>/g
 const attr=/\s+([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y
 let t,last=0,root=false
 while((t=tags.exec(xml))){
  check(xml.indexOf('<',last)===t.index,'XML 标记不完整')
  last=tags.lastIndex
  const str=t[0]
  if(str.startsWith('<?')||str.startsWith('<!--')||str.startsWith('<![CDATA['))continue
  const m=/^<(\/?)([\w.:-]+)/.exec(str)
  check(m,'不支持 DTD 或无效的 XML')
  const tag=m[2].split(':').pop()
  if(m[1]){
   check(stack.pop()===m[2]&&/^\s*>$/.test(str.slice(m[0].length)),'XML 标签不匹配')
   close(tag)
   continue
  }
  check(stack.length<128&&(stack.length||!root),'XML 文档结构无效')
  root=true
  const a=Object.create(null)
  let at=m[0].length
  while(at<str.length){
   attr.lastIndex=at
   const pair=attr.exec(str)
   if(!pair)break
   const key=pair[1].split(':').pop()
   if(!pair[1].startsWith('xmlns'))a[key]=xmlValue(pair[2]??pair[3])
   at=attr.lastIndex
  }
  check(/^\s*\/?>$/.test(str.slice(at)),'XML 属性无效')
  open(tag,a,stack.at(-1)?.split(':').pop())
  if(str.endsWith('/>'))close(tag)
  else stack.push(m[2])
 }
 check(root&&!stack.length&&!xml.includes('<',last),'XML 文件不完整')
}
