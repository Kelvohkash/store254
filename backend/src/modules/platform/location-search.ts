import wardData from "./kenya-wards.generated.json";
import { getStaticCounties, getStaticConstituencies, getStaticCommercialLocations } from "./kenya-static-data";
export type LocationSearchResult = {
  id:string; name:string; type:"COUNTY"|"CONSTITUENCY"|"WARD"|"TOWN"|"ESTATE"|"SHOPPING_CENTRE"|"TRADING_CENTRE"|"CUSTOM";
  countyId:string; countyName:string; constituencyId?:string; constituencyName?:string;
  wardId?:string; wardName?:string;
};
const counties=getStaticCounties();
const constituencies=getStaticConstituencies();
const countiesById=new Map(counties.map(x=>[x.id,x]));
const constituenciesById=new Map(constituencies.map(x=>[x.id,x]));
const wards=wardData.wards.map(([id,name,countyId,constituencyId])=>({id:String(id),name:String(name),countyId:String(countyId),constituencyId:String(constituencyId)}));
const wardsById=new Map(wards.map(w=>[w.id,w]));
const wardIndexes=wardData.locationWards as Record<string,number>;
export function getWardByLocationId(id:string|null|undefined){
  if(!id||!Object.hasOwn(wardIndexes,id))return undefined;
  return wards[wardIndexes[id]];
}
export function getMappedWard(id:string){return wardsById.get(id);}
export const wardCoverage={wards:wards.length,mappedCentres:Object.keys(wardIndexes).length,source:wardData.source};
export function normalizePlace(value:string){return value.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g,"").replace(/['\u2018\u2019\u02bc]/g,"").replace(/[^a-z0-9]+/g," ").trim();}
type Indexed=LocationSearchResult & { n:string; context:string; popularity:number };
let index: Indexed[]|undefined;
function toIndex(item:LocationSearchResult,popularity=0):Indexed{return {...item,n:normalizePlace(item.name),context:normalizePlace([item.name,item.countyName,item.constituencyName,item.wardName].filter(Boolean).join(" ")),popularity};}
function getIndex(){
 if(index)return index;
 const admin:Indexed[]=[
   ...counties.map(c=>toIndex({id:c.id,name:c.name,type:"COUNTY",countyId:c.id,countyName:c.name})),
   ...constituencies.map(c=>toIndex({id:c.id,name:c.name,type:"CONSTITUENCY",countyId:c.countyId,countyName:countiesById.get(c.countyId)?.name||"",constituencyId:c.id,constituencyName:c.name})),
   ...wards.map(w=>toIndex({id:w.id,name:w.name,type:"WARD",countyId:w.countyId,countyName:countiesById.get(w.countyId)?.name||"",constituencyId:w.constituencyId,constituencyName:constituenciesById.get(w.constituencyId)?.name||"",wardId:w.id,wardName:w.name})),
 ];
 const centres=getStaticCommercialLocations().map(l=>{
   const w=getWardByLocationId(l.id);
   return toIndex({id:l.id,name:l.name,type:l.kind,countyId:l.countyId,countyName:l.countyName,constituencyId:l.constituencyId,constituencyName:l.constituencyName,
     wardId:w?.id,wardName:w?.name},l.population);
 });
 return index=[...admin,...centres];
}
// A small bounded edit distance (only after exact/prefix/substring checks).
function editDistance(a:string,b:string){if(Math.abs(a.length-b.length)>2)return 3;let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const row=[i];for(let j=1;j<=b.length;j++)row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=row;}return prev[b.length];}
function relevance(x:Indexed,q:string,words:string[],fuzzy=false){
 if(x.n===q)return 0;
 if(x.n.startsWith(q))return 1;
 if(x.n.split(" ").some(w=>w.startsWith(q)))return 2;
 if(words.length>1&&words.some(w=>x.n.includes(w))&&words.every(w=>x.context.split(" ").some(v=>v.startsWith(w))))return 3;
 if(x.n.includes(q))return 4;
 if(fuzzy&&q.length>=4&&q.length<=24&&!q.includes(" ")){
   const max=q.length>=7?2:1;
   if(x.n.split(" ").some(w=>w.length>=q.length-2&&editDistance(w.slice(0,q.length),q)<=max))return 5;
 }
 return Infinity;
}
export function searchLocationSuggestions(query:string,extra:LocationSearchResult[]=[]):LocationSearchResult[]{
 const q=normalizePlace(query);
 if(q.length<2)return [];
 const tokens=q.split(" ");
 const seen=new Set<string>();
 const candidates=[...getIndex(),...extra.map(x=>toIndex(x))].filter(x=>{if(seen.has(x.id))return false;seen.add(x.id);return true;});
 let matches=candidates.map(x=>({x,rank:relevance(x,q,tokens)})).filter(x=>Number.isFinite(x.rank));
 if(matches.length<8&&q.length>=4){const known=new Set(matches.map(x=>x.x.id));matches=[...matches,...candidates.filter(x=>!known.has(x.id)).map(x=>({x,rank:relevance(x,q,tokens,true)})).filter(x=>Number.isFinite(x.rank))];}
 const typeOrder=(x:Indexed)=>x.type==="COUNTY"?0:x.type==="CONSTITUENCY"?1:x.type==="WARD"?2:3;
 const out:LocationSearchResult[]=[];
 // Separate kinds so a matching county is never drowned out by tiny villages.
 for(let kind=0;kind<4;kind++){
  const cap=[4,5,6,12][kind];
  const group=matches.filter(({x})=>typeOrder(x)===kind).sort((a,b)=>a.rank-b.rank||
    (a.x.type==="TOWN"?0:a.x.type==="SHOPPING_CENTRE"?1:2)-(b.x.type==="TOWN"?0:b.x.type==="SHOPPING_CENTRE"?1:2)||
    b.x.popularity-a.x.popularity||a.x.name.localeCompare(b.x.name)||a.x.constituencyName?.localeCompare(b.x.constituencyName||"")||a.x.id.localeCompare(b.x.id));
  for(const {x} of group.slice(0,cap)){const {n,context,popularity,...result}=x;out.push(result);}
 }
 return out;
}
