// Original sample assembled from rounded boxes. It uses the same import path as a file.
function demo3MF(){
 const palette=['#FFA634','#212C46','#53F3E0','#E8EFF5','#EC5A39']
 const objects=[],items=[]
 function box(name,color,x,y,z,w,d,h,r){
  const half=[w/2,d/2,h/2],vertices=[],faces=[],seen=new Map()
  const axis=half.map(v=>[-v,-v+r*.55,-v+r,v-r,v-r*.55,v])
  function vertex(p){
   const key=p.join()
   if(seen.has(key))return seen.get(key)
   const center=p.map((v,i)=>Math.max(-half[i]+r,Math.min(half[i]-r,v)))
   const dir=unit(vsub(p,center))
   const [a,b,c]=center.map((v,i)=>(v+r*dir[i]).toFixed(4))
   const id=vertices.push('<vertex x="'+a+'" y="'+b+'" z="'+c+'"/>')-1
   seen.set(key,id)
   return id
  }
  function triangle(a,b,c){faces.push('<triangle v1="'+a+'" v2="'+b+'" v3="'+c+'"/>')}
  for(let k=0;k<3;k++)for(const sign of [-1,1]){
   const u=(k+1)%3,v=(k+2)%3
   function point(i,j){
    const p=[]
    p[k]=sign*half[k];p[u]=axis[u][i];p[v]=axis[v][j]
    return vertex(p)
   }
   for(let i=0;i<5;i++)for(let j=0;j<5;j++){
    const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),e=point(i,j+1)
    if(sign>0){triangle(a,b,c);triangle(a,c,e)}
    else{triangle(a,c,b);triangle(a,e,c)}
   }
  }
  const id=objects.length+2
  objects.push('<object id="'+id+'" name="'+name+'" type="model" pid="1" pindex="'+color+'"><mesh><vertices>'+vertices.join('')+'</vertices><triangles>'+faces.join('')+'</triangles></mesh></object>')
  items.push('<item objectid="'+id+'" transform="1 0 0 0 1 0 0 0 1 '+[x,y,z].join(' ')+'"/>')
 }
 box('Body',3,0,0,30,42,29,32,6)
 box('Panel',1,0,-14,31,25,4,12,1.8)
 for(let i=-1;i<=1;i++)box('Button',i===1?4:2,i*7,-16,31,4,2,5,.8)
 box('Neck',1,0,0,48,20,18,7,2)
 box('Head',0,0,0,68,60,36,39,9)
 box('Display',1,0,-16,68,49,9,27,4.4)
 box('Antenna',1,0,0,92,4,4,12,1.5)
 box('Beacon',4,0,0,100,10,10,10,4.9)
 for(const s of [-1,1]){
  box('Eye',2,s*11,-20,69,6,3,12,1.4)
  box('Ear',3,s*31,1,67,8,17,19,3.5)
  box('Shoulder',1,s*23,0,36,9,15,15,4)
  box('Arm',0,s*30,0,30,12,21,24,5)
  box('Hand',1,s*30,-1,16,11,15,10,4)
  box('Leg',1,s*12,0,13,12,14,11,3)
  box('Boot',0,s*12,-3,6,20,25,12,4)
 }
 const xml='<model unit="millimeter" xml:lang="zh-CN" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1">'+palette.map((c,i)=>'<base name="Color '+i+'" displaycolor="'+c+'"/>').join('')+'</basematerials>'+objects.join('')+'</resources><build>'+items.join('')+'</build></model>'
 return zipFiles([
  {name:'[Content_Types].xml',data:encoder.encode('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>')},
  {name:'_rels/.rels',data:encoder.encode('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="r1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')},
  {name:'3D/3dmodel.model',data:encoder.encode(xml)}
 ])
}
