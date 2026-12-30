const fs = require('node:fs')
const read = file => fs.readFileSync(file, 'utf8')
const source = file => read('src/' + file)
const license = read('LICENSE').trim()
function bundle(names){
  const code=names.map(name=>source(name+'.js')).join('\n')
  new Function(code)
  return code
}
const worker=bundle(['glb','inflate','pack','archive','model','convert','files','worker'])
const ui=bundle(['icons','glb','pack','files','demo','preview','ui'])
  .replace('/*RENDER*/', () => source('render.js'))
const js='const workerSource='+JSON.stringify(worker)+';\n'+ui
new Function(js)
const html = source('page.html')
  .replace('<!doctype html>', s => s + '\n<!--\n' + license + '\n-->')
  .replace('/*STYLE*/', () => source('style.css'))
  .replace('/*CODE*/', () => js.replace(/<\/script/gi,'<\\/script'))
fs.mkdirSync('dist', {recursive:true})
fs.writeFileSync('dist/index.html', html)
