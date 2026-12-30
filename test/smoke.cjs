const fs=require('node:fs')
const assert=require('node:assert/strict')
const zlib=require('node:zlib')
const {test}=require('node:test')
const html=fs.readFileSync('dist/index.html','utf8')
const worker=JSON.parse(html.match(/const workerSource=(.*);\n/)[1])
const api=new Function('self',worker+'\n'+fs.readFileSync('src/demo.js','utf8')+
 '\nreturn {demo3MF,convertFile,readGLB,zipFiles,openArchive,inflateZip,paintSlot,uniqueName}')({})
const {demo3MF,convertFile,readGLB,zipFiles,openArchive,inflateZip,paintSlot,uniqueName}=api
const run=(buffer,options={})=>convertFile({buffer,keep:true,remaining:512*1048576,base:'测试',...options},()=>{})
const pkg=(xml,files={})=>zipFiles(Object.entries({'3D/3dmodel.model':xml,...files}).map(([name,value])=>({name,data:Buffer.from(value)}))).arrayBuffer()
const triangle='<triangle v1="0" v2="1" v3="2" />'
const mesh='<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles>'+triangle+'</triangles></mesh>'
const model=(body,extra='',transform='')=>'<model unit="inch"><resources>'+extra+'<object id="1">'+body+'</object></resources><build><item objectid="1" '+transform+'/></build></model>'
const scene=buffer=>readGLB(run(buffer)[0].data)

test('standalone HTML, merged demo, flat normals, split and ZIP round trip',async()=>{
 assert(!/<script[^>]+src=/i.test(html))
 const buffer=await demo3MF().arrayBuffer()
 const merged=scene(buffer)
 assert.equal(merged.parts.length,24)
 assert.equal(merged.g.materials.length,5)
 assert(Math.abs(merged.box.dim[1]-.105)<1e-6)
 assert.equal(merged.parts.reduce((n,q)=>n+q.p.length/9,0),7200)
 const results=run(buffer,{split:true})
 const zipped=openArchive(await zipFiles(results).arrayBuffer())
 assert.equal(zipped.files.size,24)
 for(const [i,result] of results.entries()){
  const bytes=zipped.read(result.name.toLowerCase())
  const part=readGLB(bytes.slice().buffer).parts[0]
  assert.deepEqual(part.p,merged.parts[i].p)
  assert.equal(part.n.length,part.p.length)
  assert.equal(part.col,null)
  for(let j=0;j<part.n.length;j+=3)assert(Math.abs(Math.hypot(...part.n.subarray(j,j+3))-1)<1e-5)
 }
})
test('DEFLATE stored, fixed and dynamic blocks, compressed ZIP entry',async()=>{
 const input=Buffer.from(model(mesh))
 for(const opts of [{level:0},{strategy:zlib.constants.Z_FIXED},{level:9}]){
  const raw=Buffer.from('abcxyz123'.repeat(5000)+input)
  assert.deepEqual(Buffer.from(inflateZip(zlib.deflateRawSync(raw,opts),raw.length,'test')),raw)
 }
 const stored=Buffer.from(await pkg(input)),deflated=zlib.deflateRawSync(input)
 const start=30+stored.readUInt16LE(26),dir=start+deflated.length
 const zip=Buffer.concat([stored.subarray(0,start),deflated,stored.subarray(start+input.length)])
 zip.writeUInt16LE(8,8);zip.writeUInt32LE(deflated.length,18)
 zip.writeUInt16LE(8,dir+10);zip.writeUInt32LE(deflated.length,dir+20)
 zip.writeUInt32LE(dir,zip.length-6)
 assert.equal(scene(Uint8Array.from(zip).buffer).parts.length,1)
})
test('nested package paths, mixed units, mirrored winding, extruder metadata',async()=>{
 const main=model('<components><component objectid="2" p:path="/3D/Objects/part.model" transform="-1 0 0 0 1 0 0 0 1 0 0 1"/></components>','','transform="1 0 0 0 1 0 0 0 1 2 0 0"')
 const child='<model><resources><object id="2">'+mesh+'</object></resources></model>'
 const buffer=await pkg(main,{
  '3D/Objects/part.model':child,
  'Metadata/model_settings.config':'<config><object id="1"><part id="2"><metadata key="name" value="A &amp; B"/><metadata key="extruder" value="2"/></part></object></config>',
  'Metadata/project_settings.config':'{"filament_colour":["#ff0000","#00ff00"]}'
 })
 const {parts:[q],g}=scene(buffer)
 assert.equal(g.nodes[0].name,'A & B')
 assert.deepEqual(q.mr.baseColorFactor,[0,1,0,1])
 assert(Math.abs(q.p[0]-.0508)<1e-7&&Math.abs(q.p[1]-.0254)<1e-7)
 assert(Math.abs(q.p[5]+.001)<1e-7&&q.n[1]===1)
})
test('corner alpha, paint slots and monochrome switch',async()=>{
 const xml=model(mesh.replace('/></triangles>','pid="2" p1="0" p2="1" p3="2"/></triangles>'),
  '<m:colorgroup id="2"><m:color color="#ff0000"/><m:color color="#00ff00"/><m:color color="#0000ff80"/></m:colorgroup>')
 const buffer=await pkg(xml)
 const q=scene(buffer).parts[0]
 assert.deepEqual([...q.col.slice(0,11)],[1,0,0,1,0,1,0,1,0,0,1])
 assert.equal(q.mat.alphaMode,'BLEND')
 assert.equal(readGLB(run(buffer,{keep:false})[0].data).parts[0].col,null)
 assert.deepEqual(['4','8','0C','1C','0FC','AB'].map(paintSlot),[1,2,3,4,18,-1])
 const painted=await pkg(model(mesh.replace('/></triangles>','paint_color="0C"/></triangles>')),{
  'Metadata/project_settings.config':'{"filament_colour":["#ff0000","#00ff00","#0000ff"]}'})
 assert.deepEqual(scene(painted).parts[0].mr.baseColorFactor,[0,0,1,1])
})
test('embedded PNG, UV orientation, wrapping, missing texture fallback',async()=>{
 const xml=model(mesh.replace('/></triangles>','pid="3" p1="0" p2="1" p3="2"/></triangles>'),
  '<m:texture2d id="2" path="/3D/Textures/a.png" tilestyleu="mirror"/><m:texture2dgroup id="3" texid="2"><m:tex2coord u="0" v="0"/><m:tex2coord u="1" v="0"/><m:tex2coord u="0" v="1"/></m:texture2dgroup>')
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')
 const o=scene(await pkg(xml,{'3D/Textures/a.png':png}))
 assert.deepEqual([...o.parts[0].uv],[0,1,1,1,0,0])
 assert.equal(o.g.samplers[0].wrapS,33648)
 assert.deepEqual(Buffer.from(await o.texture(0).arrayBuffer()),png)
 assert(run(await pkg(xml))[0].warnings.length)
})
test('bad package, cyclic assembly, invalid vertex, CRC and output limits',async()=>{
 assert.throws(()=>run(new ArrayBuffer(2)),/3MF/)
 const cycle=await pkg(model('<components><component objectid="1"/></components>'))
 assert.throws(()=>run(cycle),/循环/)
 const bad=await pkg(model(mesh.replace('v3="2"','v3="10"')))
 assert.throws(()=>run(bad),/顶点/)
 const buffer=await pkg(model(mesh))
 assert.throws(()=>run(buffer,{remaining:1}),/512/)
 new Uint8Array(buffer)[55]^=1
 assert.throws(()=>run(buffer),/校验/)
 const used=new Set()
 assert.equal(uniqueName('../A.glb',used),'_A.glb')
 assert.equal(uniqueName('_a',used),'_a_2.glb')
})
