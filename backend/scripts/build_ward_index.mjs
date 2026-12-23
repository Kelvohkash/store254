// Derive a compact ward lookup from the original cached IEBC ward polygons.
// Input: backend/scripts/.cache/wards.geojson (WARDS_URL in build_kenya_locations.py).
// Only uniquely contained original commercial centre points receive a ward.
// No polygon/centroid is turned into a commercial centre, and no coordinates are invented.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here=path.dirname(fileURLToPath(import.meta.url));
const source=JSON.parse(fs.readFileSync(path.join(here,".cache/wards.geojson"),"utf8"));
const raw=fs.readFileSync(path.join(here,"../src/modules/platform/kenya-static-data.ts"),"utf8");
const locations=JSON.parse(raw.match(/^const RAW_LOCATIONS: CompactLocTuple\[\] = (\[.+\]);$/m)[1]);
const counties=JSON.parse(raw.match(/^export const STATIC_KENYA_COUNTIES: KenyaCounty\[\] = (\[.+\]);$/m)[1]);
const constituencies=JSON.parse(raw.match(/^export const STATIC_KENYA_CONSTITUENCIES: KenyaConstituency\[\] = (\[.+\]);$/m)[1]);
const countyIds=new Set(counties.map(c=>c.id)),constById=new Map(constituencies.map(c=>[c.id,c]));
const pad=n=>String(n).padStart(3,"0"),clean=s=>s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"");
function title(s){return String(s).toLowerCase().replace(/(^|[\s/\-])([a-z])/g,(_,a,b)=>a+b.toUpperCase()).trim();}
function polygonGeometry(g){return g?.type==="Polygon"?[g.coordinates]:g?.type==="MultiPolygon"?g.coordinates:[]}
function bbox(poly){let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const ring of poly)for(const point of ring){const [x,y]=point;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}return [minX,minY,maxX,maxY]}
function inRing(x,y,ring){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
 const [a,b]=ring[i], [c,d]=ring[j]; const dx=c-a,dy=d-b;
 const cross=Math.abs((x-a)*dy-(y-b)*dx);
 if((Math.abs(dx)>1e-12||Math.abs(dy)>1e-12)&&cross<1e-10&&x>=Math.min(a,c)-1e-9&&x<=Math.max(a,c)+1e-9&&y>=Math.min(b,d)-1e-9&&y<=Math.max(b,d)+1e-9)return -1;
 if(((b>y)!==(d>y))&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
 }return inside?1:0}
function inPoly(x,y,{poly,box}){if(x<box[0]||x>box[2]||y<box[1]||y>box[3])return 0;const outer=inRing(x,y,poly[0]);if(outer!==1)return outer;
 for(const hole of poly.slice(1)){const r=inRing(x,y,hole);if(r!==0)return r===-1?-1:0;}return 1;}
const groups=new Map(),byConst=new Map();let skipped=0;
for(const f of source.features){
 const p=f.properties,cid="county-"+pad(p.COUNTY_COD),sid="const-"+pad(p.CONST_CODE),name=title(p.COUNTY_A_1||"");
 const polygons=polygonGeometry(f.geometry);
 if(!name||!countyIds.has(cid)||constById.get(sid)?.countyId!==cid||!polygons.length){skipped++;continue}
 const key=sid+"/"+clean(name);let w=groups.get(key);
 if(!w){w={id:"ward-"+sid.slice(6)+"-"+clean(name),name,countyId:cid,constituencyId:sid,parts:[],count:0};groups.set(key,w);const list=byConst.get(sid)||[];list.push(w);byConst.set(sid,list);}
 for(const poly of polygons)if(poly.length&&poly[0].length>3)w.parts.push({poly,box:bbox(poly)});
}
const ordered=[...groups.values()].sort((a,b)=>a.id.localeCompare(b.id)),indices=new Map(ordered.map((w,i)=>[w.id,i]));
const locationWards={};let ambiguous=0;
for(const [id,c,s,name,kind,y,x] of locations){
 const choices=byConst.get("const-"+pad(s))||[];const hits=[];let boundary=false;
 for(const w of choices){let hit=false;for(const part of w.parts){const r=inPoly(x,y,part);if(r===-1)boundary=true;if(r===1)hit=true;}if(hit)hits.push(w)}
 if(boundary||hits.length!==1){if(boundary||hits.length>1)ambiguous++;continue;}
 const w=hits[0];locationWards[id]=indices.get(w.id);w.count++;
}
const output={source:"IEBC ward polygon snapshot from https://raw.githubusercontent.com/mikelmaron/kenya-election-data/master/data/wards.geojson (cached original source); unique point-in-polygon against existing mapped centre coordinates; not a current-boundary guarantee",wards:ordered.map(({id,name,countyId,constituencyId,count})=>[id,name,countyId,constituencyId,count]),locationWards};
const dest=path.join(here,"../src/modules/platform/kenya-wards.generated.json");fs.writeFileSync(dest,JSON.stringify(output)+"\n","utf8");
console.log(JSON.stringify({sourceFeatures:source.features.length,wardRecords:ordered.length,skippedFeatures:skipped,matchedCentres:Object.keys(locationWards).length,totalCentres:locations.length,ambiguous},null,2));
