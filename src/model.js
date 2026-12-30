const meters={micron:1e-6,millimeter:.001,centimeter:.01,inch:.0254,foot:.3048,meter:1}
function number(s){
 check(s!=null&&s.trim()!==''&&Number.isFinite(+s)&&Math.abs(+s)<=1e12,'无效的模型数值')
 return +s
}
function indexOf3MF(s){
 const n=number(s)
 check(Number.isInteger(n)&&n>=0&&n<2147483648,'无效的资源编号或索引')
 return n
}
function transform(s,scale){
 if(!s)return ident()
 const v=s.trim().split(/\s+/).map(number)
 check(v.length===12,'零件变换矩阵应有 12 个数值')
 return [v[0],v[1],v[2],0,v[3],v[4],v[5],0,v[6],v[7],v[8],0,v[9]*scale,v[10]*scale,v[11]*scale,1]
}
function linearColor(hex){
 if(!/^#[a-f\d]{6}([a-f\d]{2})?$/i.test(hex))return null
 return [1,3,5,7].map(i=>{
  const v=parseInt(hex.slice(i,i+2)||'ff',16)/255
  return i===7?v:v<=.04045?v/12.92:((v+.055)/1.055)**2.4
 })
}
function paintSlot(s){
 if(s==='4'||s==='8')return +s/4
 if(/^[0-e]f*c$/i.test(s))return 3+parseInt(s[0],16)+15*(s.length-2)
 return s==='0'?0:-1
}
function readSettings(zip,warn){
 const settings=new Map()
 let palette=[],obj,part
 const json='metadata/project_settings.config',config='metadata/model_settings.config'
 if(zip.files.has(json))try{
  const colors=JSON.parse(zip.text(json)).filament_colour
  if(Array.isArray(colors))palette=colors.map(linearColor)
 }catch{warn('无法读取耗材色表')}
 if(zip.files.has(config))try{
  scanXML(zip.text(config),(tag,a)=>{
   if(tag==='object'){obj={parts:new Map()};settings.set(a.id,obj)}
   if(tag==='part'&&obj){part={};obj.parts.set(a.id,part)}
   if(tag==='metadata'&&obj&&['name','extruder'].includes(a.key))(part||obj)[a.key]=a.value
  },tag=>{if(tag==='part')part=null;if(tag==='object')obj=null})
 }catch{warn('部分零件配置读取失败')}
 return {settings,palette}
}

function parseModel(xml,path,zip,warn){
 const objects=new Map(),resources=new Map(),items=[]
 let scale,obj,group,hasBuild=false
 function ref(a){
  return {path:a.path?zip.resolve(a.path,path):path,id:a.objectid,m:transform(a.transform,scale)}
 }
 scanXML(xml,(tag,a,parent)=>{
  switch(tag){
   case 'model':
    scale=meters[a.unit||'millimeter']
    check(typeof scale==='number','无法识别长度单位 '+a.unit)
    break
   case 'basematerials':case 'colorgroup':case 'texture2dgroup':
    group={type:tag,values:[],texid:a.texid}
    resources.set(a.id,group)
    break
   case 'texture2d':
    resources.set(a.id,{...a,type:tag,key:zip.resolve(a.path,path)})
    break
   case 'color':case 'base':
    if(group)group.values.push(linearColor(a.color||a.displaycolor))
    break
   case 'tex2coord':
    if(group)group.values.push([number(a.u),1-number(a.v)])
    break
   case 'object':
    check(a.id&&!objects.has(a.id),'模型对象编号缺失或重复')
    obj={id:a.id,name:a.name,pid:a.pid,prop:a.pindex,vertices:[],indices:[],props:[],children:[]}
    objects.set(a.id,obj)
    break
   case 'vertex':
    if(obj&&parent==='vertices')obj.vertices.push(number(a.x)*scale,number(a.y)*scale,number(a.z)*scale)
    break
   case 'triangle':{
    if(!obj||parent!=='triangles')break
    const f=obj.indices.length/3
    obj.indices.push(indexOf3MF(a.v1),indexOf3MF(a.v2),indexOf3MF(a.v3))
    const paint=a.paint_color||a.mmu_segmentation
    if(a.pid!=null||a.p1!=null||paint){
     const p=a.p1??obj.prop??'0'
     obj.props[f]={pid:a.pid??obj.pid,ids:[p,a.p2??p,a.p3??p],slot:paint?paintSlot(paint):0}
    }
    break
   }
   case 'component':if(obj)obj.children.push(ref(a));break
   case 'build':hasBuild=true;break
   case 'item':if(parent==='build')items.push(ref(a));break
  }
 },tag=>{
  if(tag==='object')obj=null
  if(tag===group?.type)group=null
 })
 check(scale&&objects.size,'未找到 3MF 三维网格，可能仅包含切片数据')
 if(!hasBuild){
  const nested=new Set()
  for(const o of objects.values())for(const child of o.children)if(child.path===path)nested.add(child.id)
  for(const id of objects.keys())if(!nested.has(id))items.push({path,id,m:ident()})
  warn('缺少构建列表，按顶层对象导出')
 }
 return {objects,resources,items}
}

function loadScene(buffer,keep=true){
 const zip=openArchive(buffer),notes=new Set(),warn=s=>notes.add(s)
 let root
 if(zip.files.has('_rels/.rels'))scanXML(zip.text('_rels/.rels'),(tag,a)=>{
  if(tag==='Relationship'&&/\/3dmodel$/i.test(a.Type))root=zip.resolve(a.Target,'')
 })
 root??=zip.files.has('3d/3dmodel.model')?'3d/3dmodel.model':[...zip.files.keys()].find(f=>f.endsWith('.model'))
 check(root,'包内没有 .model 文件，请选择包含模型的 3MF')
 const models=new Map(),parts=[],active=new Set()
 const {settings,palette}=keep?readSettings(zip,warn):{settings:new Map(),palette:[]}
 function model(path){
  if(!models.has(path))models.set(path,parseModel(zip.text(path),path,zip,warn))
  return models.get(path)
 }
 let faces=0,visits=0
 function visit(ref,parent,config,slot){
  const {objects,resources}=model(ref.path),obj=objects.get(ref.id)
  check(obj,'找不到零件 '+ref.id+' ('+ref.path+')')
  check(!active.has(obj)&&active.size<64,'零件引用循环或嵌套过深')
  check(++visits<=50000,'零件引用过多')
  active.add(obj)
  const m=mul(parent,ref.m)
  const info=active.size>1?config?.parts.get(obj.id):config
  slot=+info?.extruder||slot
  if(obj.indices.length){
   faces+=obj.indices.length/3
   check(faces<=3000000&&parts.length<5000,'模型超过 300 万面或 5000 个零件，请拆分文件')
   const name=info?.name||obj.name||config?.name||'Part '+obj.id
   parts.push({obj,resources,m,name,slot})
  }
  for(const child of obj.children)visit(child,m,config,slot)
  active.delete(obj)
 }
 // Rotation about X by -90 degrees maps (x,y,z) to (x,z,-y).
 const rotate=[1,0,0,0,0,0,-1,0,0,1,0,0,0,0,0,1]
 for(const item of model(root).items)visit(item,rotate,settings.get(item.id),0)
 check(parts.length,'构建列表中没有可导出的三角网格')
 return {parts,zip,keep,palette,notes,warn,images:new Map()}
}
