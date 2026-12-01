import {readFileSync, writeFileSync, mkdirSync, copyFileSync} from 'node:fs'
import {dirname} from 'node:path'
const input = name => 'src/data/'+name+'.json'
const read = name => JSON.parse(readFileSync(input(name),'utf8'))
function write(name, value) {
  const path='public/data/'+name+'.json'
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,JSON.stringify(value))
}
const {stations,meta}=read('stations'), {distillations}=read('distillations')
const cross=read('crossIndex'), {chunks}=read('searchIndex')
const tests=read('testItems').items, snippets=read('codeSnippets').items
const pick=(obj,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,obj[k]]))
const quiz=[]
write('stations-index',stations.map(s=>{
  write('stations/'+s.id,s)
  s.quiz.forEach((q,i)=>quiz.push({...q,id:s.id+':'+i,stationOrder:s.order,stationTitle:s.title,stage:s.stage,dim:q.dim??s.dimensions[0]}))
  return {...pick(s,'id order title station stage prerequisites dimensions dimensionLabels tags status charCount relatedDistillIds testItemIds codeSnippetIds'),headline:s.plain.headline,keyPointCount:s.keyPoints.length,quizCount:s.quiz.length}
}))
write('quiz-bank',quiz)
write('distill-index',distillations.map(d=>{
  write('distill/'+d.id,d)
  return {...pick(d,'id title date time topics relatedStationOrders dimensions charCount'),duration:d.video.duration,headline:d.plain.headline,keyPointCount:d.keyPoints.length}
}))
for(const [from,to] of Object.entries({crossIndex:'crossIndex',testItems:'testItems',codeSnippets:'codeSnippets',conflictsAndClarifications:'conflicts'}))copyFileSync(input(from),'public/data/'+to+'.json')
const functions=new Map()
for(const s of snippets.filter(s=>s.lang==='cpp')){
  const code=s.code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"/g,' ')
  for(const m of code.matchAll(/\b([A-Za-z_]\w*(?:(?:\.|->)[A-Za-z_]\w*)?)\s*\(([^(){};]*)/g)){
    const name=m[1]
    if(['if','while','switch','for','return','sizeof','catch'].includes(name))continue
    const row=functions.get(name)??{name,kind:/\.|->/.test(name)?'method':/^Sts|^T\d/.test(name)?'api':'util',signature:name+'('+m[2].trim()+')',occurrences:0,snippetIds:[],stationOrders:[],snippetTitles:[]}
    row.occurrences++
    if(!row.snippetIds.includes(s.id)){row.snippetIds.push(s.id);row.snippetTitles.push(s.title)}
    row.stationOrders=[...new Set([...row.stationOrders,...s.relatedStationOrders])].sort((a,b)=>a-b)
    functions.set(name,row)
  }
}
write('functions',[...functions.values()].sort((a,b)=>a.name.localeCompare(b.name)))
const shards=[]
for(let from=0;from<chunks.length;from+=320){
  const part=chunks.slice(from,from+320),to=from+part.length-1
  const file='shard-'+String(shards.length).padStart(2,'0')+'.json',freq=new Map(),sources={}
  for(const c of part){sources[c.sourceType]=(sources[c.sourceType]??0)+1;for(const k of new Set(c.keywords))freq.set(k,(freq.get(k)??0)+1)}
  write('search/'+file.slice(0,-5),{from,to,chunks:part})
  shards.push({file,from,to,count:part.length,keywords:[...freq].sort((a,b)=>b[1]-a[1]).slice(0,120).map(([k])=>k),stages:[...new Set(part.map(c=>c.stageCode).filter(Boolean))],sources})
}
// 倒排表：keywords 中长度 ≥2 的词条（原样保留）→ 出现过的分片序号（升序去重），不截断。
// 单文件约 450KB 超出预算，按词条首字符（小写后码位 % TOKEN_BUCKETS）拆成 token-shards-<n>.json。
const TOKEN_BUCKETS=4,tokenShards=Array.from({length:TOKEN_BUCKETS},()=>({}))
chunks.forEach((c,i)=>{
  const shard=Math.floor(i/320)
  for(const k of new Set(c.keywords)){
    if(Array.from(k).length<2)continue
    const bucket=tokenShards[k.toLowerCase().codePointAt(0)%TOKEN_BUCKETS]
    const list=Object.hasOwn(bucket,k)?bucket[k]:(bucket[k]=[])
    if(list[list.length-1]!==shard)list.push(shard)
  }
})
tokenShards.forEach((bucket,n)=>write('search/token-shards-'+n,bucket))
// 页面上下文（站点/测试项/代码）对应块所在分片，检索时强制并入。
const sourceShards={}
chunks.forEach((c,i)=>{
  if(!['station','testItem','code'].includes(c.sourceType))return
  const list=sourceShards[c.sourceId]??=[],shard=Math.floor(i/320)
  if(list[list.length-1]!==shard)list.push(shard)
})
write('search/manifest',{chunks:chunks.length,tokenBuckets:TOKEN_BUCKETS,sourceShards,shards})
const counts={stations:stations.length,quizzes:quiz.length,chunks:chunks.length,distills:distillations.length,testItems:tests.length,codeSnippets:snippets.length,conflicts:cross.conflictSummary.count}
write('meta',{generatedAt:meta.generatedAt,counts,conflictSummary:cross.conflictSummary})
console.log(counts,shards.length+' shards',functions.size+' functions',tokenShards.reduce((n,b)=>n+Object.keys(b).length,0)+' tokens')
