import type {BankItem,CodeSnippet,Conflict,ConflictMeta,CrossIndex,DimensionKey,Distill,DistillSummary,FunctionRef,Station,StationSummary,TestItem} from '../types'
export class DataError extends Error {}
export class DataEmptyError extends DataError {}
const cache=new Map<string,Promise<unknown>>()
export function getJson<T>(rel:string):Promise<T>{
  if(!cache.has(rel)) cache.set(rel,fetch(import.meta.env.BASE_URL+'data/'+rel).then(async r=>{
    if(!r.ok)throw Error()
    const value:unknown=await r.json()
    if(value==null)throw Error()
    return value
  }).catch(()=>{cache.delete(rel);throw new DataEmptyError('数据没加载出来，点这里重试')}))
  return cache.get(rel) as Promise<T>
}
export const loadMeta=()=>getJson<{generatedAt:string;counts:Record<string,number>;conflictSummary:CrossIndex['conflictSummary']}>('meta.json')
export const loadCrossIndex=()=>getJson<CrossIndex>('crossIndex.json')
let stations:StationSummary[]=[]
export const loadStationsIndex=async()=>stations=await getJson<StationSummary[]>('stations-index.json')
export const stationList=()=>stations
export const stationByOrder=(order:number)=>stations.find(s=>s.order===order)
export const loadStation=(order:number)=>getJson<Station>('stations/S'+String(order).padStart(2,'0')+'.json')
export const loadTestItems=async()=>(await getJson<{items:TestItem[]}>('testItems.json')).items
export const loadCodeSnippets=async()=>(await getJson<{items:CodeSnippet[]}>('codeSnippets.json')).items
export const loadConflicts=()=>getJson<{meta:ConflictMeta;conflicts:Conflict[]}>('conflicts.json')
export const loadDistillIndex=()=>getJson<DistillSummary[]>('distill-index.json')
export const loadDistill=(id:string)=>getJson<Distill>('distill/'+encodeURIComponent(id)+'.json')
export const loadFunctions=()=>getJson<FunctionRef[]>('functions.json')
export const loadQuizBank=()=>getJson<BankItem[]>('quiz-bank.json')
export const stationsByStage=(index:StationSummary[])=>index.reduce<Record<string,StationSummary[]>>((groups,s)=>{(groups[s.stage.code]??=[]).push(s);return groups},{})
export const dimensionStations=(cross:CrossIndex,key:DimensionKey)=>cross.dimensions.find(d=>d.key===key)?.stationOrders??[]
export const searchStations=(list:StationSummary[],q:string)=>list.filter(s=>[s.title,s.headline,...s.tags].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
