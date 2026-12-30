const neutral=linearColor('#c2c9da')
function imageResource(scene,tex){
 if(!scene.images.has(tex.key)){
  const data=scene.zip.read(tex.key)
  const png=data.length>32&&[137,80,78,71,13,10,26,10].every((v,i)=>v===data[i])
  check(png||data[0]===255&&data[1]===216&&data[2]===255,'仅支持 PNG 和 JPEG')
  scene.images.set(tex.key,{data,mimeType:png?'image/png':'image/jpeg'})
 }
 return scene.images.get(tex.key)
}
function makeMaterial(writer,scene,cache,texture,alpha,uniform){
 const {g,write}=writer
 const key=texture||uniform||!!alpha
 if(cache.has(key))return cache.get(key)
 const pbr={metallicFactor:0,roughnessFactor:.74}
 if(uniform)pbr.baseColorFactor=uniform
 if(texture){
  const {data,mimeType}=imageResource(scene,texture)
  const wrap=style=>({mirror:33648,clamp:33071,none:33071})[style]||10497
  const source=(g.images??=[]).push({bufferView:write(data),mimeType})-1
  const sampler=(g.samplers??=[]).push({wrapS:wrap(texture.tilestyleu),wrapT:wrap(texture.tilestylev),
   ...(texture.filter==='nearest'?{magFilter:9728,minFilter:9728}:{})})-1
  pbr.baseColorTexture={index:(g.textures??=[]).push({source,sampler})-1}
  if(mimeType==='image/png')alpha=[4,6].includes(data[25])||data[25]===3
 }
 const id=g.materials.push({doubleSided:true,pbrMetallicRoughness:pbr,...(alpha?{alphaMode:'BLEND'}:{})})-1
 cache.set(key,id)
 return id
}

// Group only by texture, so a painted part can contain many colors in one draw call.
function faceGroups(scene,part){
 const {obj,resources,slot}=part,{keep,warn,palette}=scene
 const groups=new Map(),unpainted=keep?palette[slot-1]||palette[0]||neutral:neutral
 const defaults={pid:obj.pid,ids:Array(3).fill(obj.prop??'0'),slot:0}
 for(let f=0;f<obj.indices.length/3;f++){
  let tex=null,values=null,solid=unpainted
  if(keep){
   const prop=obj.props[f]||defaults
   const resource=resources.get(prop.pid)
   if(prop.slot<0)warn('存在细分涂色，已回退到整面或零件颜色')
   if(prop.slot>0&&palette[prop.slot-1])solid=palette[prop.slot-1]
   else if(resource?.values){
    values=prop.ids.map(i=>resource.values[i])
    if(values.some(v=>!v)){warn('部分颜色或 UV 索引无效，已使用默认颜色');values=null}
    else if(resource.type==='texture2dgroup'){
     tex=resources.get(resource.texid)
     try{
      check(tex?.type==='texture2d','缺少贴图')
      imageResource(scene,tex)
     }catch{warn('部分贴图缺失或无法读取，已使用默认颜色');tex=null;values=null}
    }
   }else if(prop.pid!=null||prop.slot>0)warn('部分材质或耗材配色无法识别')
  }
  if(!groups.has(tex))groups.set(tex,{faces:[],values:[],alpha:false})
  const batch=groups.get(tex)
  batch.faces.push(f)
  if(values)batch.values.push(...values)
  else batch.values.push(solid,solid,solid)
  if(!tex&&(values?values.some(c=>c[3]<1):solid[3]<1))batch.alpha=true
 }
 return groups
}

function primitive(writer,part,batch,texture,material){
 const {m,obj}=part,{vertices:v,indices:idx}=obj
 const count=batch.faces.length*3
 const p=new Float32Array(count*3),n=new Float32Array(count*3)
 const width=texture?2:4,appearance=batch.uniform?null:new Float32Array(count*width)
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
 // Bake the full affine transform, including shear. Reverse reflected faces.
 const flipped=dot(m.slice(0,3),cross(m.slice(4,7),m.slice(8,11)))<0
 const order=flipped?[0,2,1]:[0,1,2]
 for(let j=0;j<batch.faces.length;j++){
  const f=batch.faces[j],a=j*9
  for(let k=0;k<3;k++){
   const i=idx[f*3+order[k]]*3
   check(i+2<v.length,'三角面引用了不存在的顶点')
   for(let d=0;d<3;d++){
    const x=Math.fround(m[d]*v[i]+m[d+4]*v[i+1]+m[d+8]*v[i+2]+m[d+12])
    check(Number.isFinite(x),'顶点坐标超出范围')
    p[a+3*k+d]=x
    min[d]=Math.min(x,min[d]);max[d]=Math.max(x,max[d])
   }
   appearance?.set(batch.values[j*3+order[k]],(j*3+k)*width)
  }
  const x=p[a+3]-p[a],y=p[a+4]-p[a+1],z=p[a+5]-p[a+2]
  const u=p[a+6]-p[a],b=p[a+7]-p[a+1],w=p[a+8]-p[a+2]
  const nx=y*w-z*b,ny=z*u-x*w,nz=x*b-y*u,len=Math.hypot(nx,ny,nz)
  for(let k=a;k<a+9;k+=3){
   n[k]=len?nx/len:0;n[k+1]=len?ny/len:1;n[k+2]=len?nz/len:0
  }
 }
 const attributes={POSITION:writer.attr(p,'VEC3',{min,max}),NORMAL:writer.attr(n,'VEC3')}
 if(texture)attributes.TEXCOORD_0=writer.attr(appearance,'VEC2')
 else if(appearance)attributes.COLOR_0=writer.attr(appearance,'VEC4')
 return {attributes,material}
}

function exportGLB(scene,parts,name){
 const writer=glbWriter(),g=writer.g,materials=new Map()
 let triangles=0
 for(const part of parts){
  const primitives=[]
  for(const [tex,batch] of faceGroups(scene,part)){
   // Constant colors belong on the material, not on millions of repeated vertices.
   if(!tex&&batch.values.every(c=>c===batch.values[0]))batch.uniform=batch.values[0]
   const material=makeMaterial(writer,scene,materials,tex,batch.alpha,batch.uniform)
   primitives.push(primitive(writer,part,batch,tex,material))
   triangles+=batch.faces.length
  }
  const mesh=g.meshes.push({name:part.name,primitives})-1
  g.scenes[0].nodes.push(g.nodes.push({name:part.name,mesh})-1)
 }
 return {name,data:writer.finish(),triangles,textures:g.images?.length||0,parts:parts.length,warnings:[...scene.notes]}
}
