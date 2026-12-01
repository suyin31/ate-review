export type DimensionKey='machine'|'chip'|'test'|'caution'
export interface Stage {code:string;name:string;index:number;stations:number[];goal:string}
export interface Dimension {key:DimensionKey;label:string;summary:string;stationOrders:number[];distillIds:string[]}
export interface StationSummary {id:string;order:number;title:string;station:string;stage:Pick<Stage,'code'|'name'|'index'>;prerequisites:string[];dimensions:DimensionKey[];dimensionLabels:string[];tags:string[];status:string;headline:string;keyPointCount:number;quizCount:number;charCount:number;relatedDistillIds:string[];testItemIds:string[];codeSnippetIds:string[]}
export interface KeyPoint {title:string;plain:string;detail:string;dim:DimensionKey}
export interface QuizItem {q:string;a:string;plain:string}
export interface BankItem extends QuizItem {id:string;stationOrder:number;stationTitle:string;stage:StationSummary['stage'];dim:DimensionKey}
interface Intro {plain:{headline:string;body:string};analogy:{text:string};keyPoints:KeyPoint[];pitfalls:string[]}
export interface Station extends Omit<StationSummary,'headline'|'quizCount'|'keyPointCount'>,Intro {sections:Record<string,string[]>;quiz:QuizItem[];rawMarkdown:string}
export interface TestItem {id:string;name:string;why:string;how:string;criteria:string;pitfalls:string[];dimension:DimensionKey;relatedStationOrders:number[]}
export interface CodeSnippet {id:string;title:string;lang:string;code:string;plain:string;relatedStationOrders:number[]}
export interface Conflict {id:string;priority:string;title:string;question:string;stationOrders:number[];positions:{side:string;verdict?:string;evidence?:string[];confidence?:string;stance?:string;points?:string[];counterEvidence?:string[];riskIfWrong?:string}[];final:{conclusion:string;basis:string[];howToConfirm:string;plain:string;status:string};resolution:ConflictResolution}
export type ResolutionState='closed'|'partial'|'open'
export interface ConflictResolution {state:ResolutionState;date:string;source:string;conclusion:string;evidence:string[];stillOpen:string}
export interface ConflictMeta {count:number;verified:number;partial:number;open:number;resolutionDate:string;resolutionSource:string;states:Record<ResolutionState,string>}
export interface DistillSummary {id:string;title:string;date:string;time:string;duration:string;topics:string[];headline:string;keyPointCount:number;relatedStationOrders:number[];dimensions:DimensionKey[];charCount:number}
export interface Distill extends Omit<DistillSummary,'headline'|'keyPointCount'|'duration'>,Intro {video:{duration:string};sections:{heading:string;time?:string|null;text:string}[];codeSnippets:{lang:string;heading:string;code:string}[];fullMarkdown:string}
export interface CrossIndex {stages:Stage[];dimensions:Dimension[];openQuestions:{id:string;title:string;stationOrders:number[]}[];testItems:{id:string;name:string;stationOrders:number[]}[];codeIndex:{id:string;title:string;stationOrders:number[]}[];conflictSummary:{count:number;consensus:number;needsHandsOn:number;needsTeacher:number}}
export interface FunctionRef {name:string;kind:'api'|'method'|'util';signature?:string;occurrences:number;snippetIds:string[];stationOrders:number[];snippetTitles:string[]}
export interface SearchChunk {id:string;title:string;heading:string;text:string;sourceType:string;sourceId:string;stageCode?:string;keywords:string[];priority:number}
