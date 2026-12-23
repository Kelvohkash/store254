(() => {
 const $ = id => document.getElementById(id);
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const state={products:[],categories:[],category:"",query:"",county:"",constituency:"",town:null,ripple:new Map(),rings:[],directLinks:[],rippleLoading:false,rippleError:false,mode:"auto",stage:0,includeNational:true,shown:24,sort:"recommended",loaded:false};
 const norm=x=>String(x??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const clean=x=>norm(x).replace(/[^a-z0-9]+/g," ").trim();
 const money=n=>"KES "+Number(n).toLocaleString("en-KE");
 const safeUrl=x=>{try{const u=new URL(x,location.origin);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch{return "";}};
 const slugUrl=p=>"/compare/"+encodeURIComponent(p.slug);
 function scopedUrl(p){const qs=new URLSearchParams();if(state.county)qs.set("county",state.county);if(state.constituency)qs.set("constituency",state.constituency);if(state.town){qs.set("town",state.town.id);qs.set("ripple",state.mode);qs.set("ring",String(state.stage));}if(!state.includeNational)qs.set("nationwide","0");return slugUrl(p)+(qs.size?"?"+qs:"");}
 function localMatch(o){
  if(o.coverage!=="LOCAL")return false;
  if(state.town)return o.locationId===state.town.id;
  if(state.constituency)return o.constituencyId===state.constituency;
  return !state.county||o.countyId===state.county;
 }
 const stageNames=["Exact centre","8 nearest linked centres","Constituency & local hubs","Regional trading towns","Major national hubs","Nationwide dispatch","Location not mapped"];
 function ringInfo(o){
  if(o.coverage!=="LOCAL")return {ring:5,distanceKm:null};
  if(o.locationId===state.town?.id)return {ring:0,distanceKm:0,distanceKind:"same_centre"};
  return state.ripple.get(o.locationId)||{ring:6,distanceKm:null};
 }
 function compareRing(a,b){return a.ring-b.ring||(Number.isFinite(a.distanceKm)?a.distanceKm:Infinity)-(Number.isFinite(b.distanceKm)?b.distanceKm:Infinity)||0;}
 function ringLabel(info){if(!info)return "";if(info.ring===0)return "In "+state.town.name;
  if(info.ring===5)return "Nationwide offer";if(info.ring===6)return "Local seller; centre not verified";
  return stageNames[info.ring]+(Number.isFinite(info.distanceKm)?" | "+info.distanceKm.toFixed(1)+" km "+(info.distanceKind==="linked_centre"?"linked-centre":"straight-line"):"");}
 function rippleTrail(rows){
  const trail=$("ripple-trail");trail.hidden=!state.town;if(!state.town)return;
  const summary=$("ripple-summary"), stages=$("ripple-stages"),zones=$("linked-centres");
  if(state.rippleLoading){summary.textContent="Connecting "+state.town.name+" to the Kenyan centre network...";stages.replaceChildren();zones.textContent="";return;}
  if(state.rippleError){summary.textContent="Could not load connected centres. Showing only this centre; retry or choose All Kenya.";stages.replaceChildren();zones.textContent="";return;}
  const counts=Array(7).fill(0);
  for(const row of rows){if(row.nearest)counts[row.nearest.ring]++;}
  stages.replaceChildren(...stageNames.map((name,i)=>{const chip=el("span",(i===0?state.town.name:name)+": "+counts[i],"ripple-stage");
    if(i>state.stage||i===5&&!state.includeNational)chip.className+=" not-searched";return chip;}));
  summary.textContent=state.mode==="exact"?"Only "+state.town.name:state.mode==="full"?"Showing every connected stage from "+state.town.name:"Smart Ripple expanded from "+state.town.name+" to "+stageNames[state.stage]+".";
  if(state.mode!=="exact"&&counts.slice(0,5).every(n=>!n)&&counts[5])summary.textContent+=" No mapped seller matches yet; nationwide offers are shown.";
  if(counts[6]&&state.stage===6)summary.textContent+=" Some sellers have no verified mapped centre.";
  zones.textContent=state.directLinks.length?"Direct links: "+state.directLinks.map(n=>n.name+(Number.isFinite(n.distanceKm)?" ("+n.distanceKm.toFixed(1)+" km)":"")).join(", ")+". Distances refer to centres, not shop doors.":"Distances refer to mapped centres, not shop doors.";
 }
 function imageFor(p){try{const v=typeof p.imageUrls==="string"?JSON.parse(p.imageUrls):p.imageUrls;return safeUrl((Array.isArray(v)&&v[0])||p.imageUrl||"");}catch{return safeUrl(p.imageUrl||"");}}
 function productCategory(p){return p.categoryName||"Product";}
 function filterCategory(p,selected){if(!selected)return true;if(selected.id==="services")return false;const t=" "+clean([p.title,productCategory(p)].join(" "))+" ";return selected.terms.some(term=>t.includes(" "+term+" "));}
 function searchMatch(p,q){
  const text=clean([p.title,p.brand,p.model,p.variant,p.description,p.slug,p.attributes,productCategory(p)].join(" "));
  const compact=clean(p.title).replaceAll(" ","");
  return clean(q).split(" ").filter(Boolean).every(word=>{
   const candidates=word==="tvs"||word==="tv"||word==="television"||word==="televisions"?["tv","television","smarttv"]:[word];
   return candidates.some(w=>(" "+text+" ").includes(" "+w+" ")||(w.length>2&&(text.includes(w)||compact.includes(w))));
  });
 }
 function matchProducts(q,category,countyScoped=true){
  const selected=state.products.filter(p=>filterCategory(p,category)&&searchMatch(p,q));
  const eligible=selected.map(p=>({product:p,offers:(Array.isArray(p.offers)?p.offers:[]).filter(o=>Number.isFinite(Number(o.price))&&Number(o.price)>0&&(!countyScoped||!state.county||Boolean(state.town)||(o.coverage==="LOCAL"?localMatch(o):state.includeNational)))
    .filter(o=>!countyScoped||!state.town||state.includeNational||o.coverage==="LOCAL").sort((a,b)=>Number(a.price)-Number(b.price))}));
  const rippling=countyScoped&&Boolean(state.town);
  if(rippling){
   for(const row of eligible)row.nearest=row.offers.map(ringInfo).sort(compareRing)[0];
   const counts=Array(7).fill(0);for(const row of eligible)if(row.nearest)counts[row.nearest.ring]++;
   let total=0;state.stage=0;
   if(!state.rippleLoading&&!state.rippleError&&state.mode!=="exact"){
    if(state.mode==="full")state.stage=counts[6]?6:state.includeNational?5:4;
    else {const max=counts[6]?6:state.includeNational?5:4;for(let ring=0;ring<=max;ring++){if(ring===5&&!state.includeNational)continue;state.stage=ring;total+=counts[ring];if(total>=10)break;}}
   }
   rippleTrail(eligible);
  }
  return eligible.map(row=>{
   const offers=rippling?row.offers.filter(o=>ringInfo(o).ring<=state.stage):row.offers;
   const nearest=rippling&&offers.length?offers.map(ringInfo).sort(compareRing)[0]:null;
   return {product:row.product,offers,min:offers[0]?Number(offers[0].price):null,count:new Set(offers.map(o=>norm(o.sellerName))).size,nearest,localCount:new Set(offers.filter(o=>localMatch(o)).map(o=>norm(o.sellerName))).size};
  }).filter(row=>countyScoped?row.offers.length>0:true);
 }
 function makeCard(row){
  const p=row.product,card=el("article",undefined,"product-card"),media=el("a",undefined,"product-media");
  media.href=scopedUrl(p);media.setAttribute("aria-label","View "+p.title);
  const imgUrl=imageFor(p);const placeholder=()=>el("span",p.title.split(" ").slice(0,3).join(" "),"product-placeholder");
  if(imgUrl&&imgUrl!==location.origin+"/"){
   const img=el("img");img.src=imgUrl;img.loading="lazy";img.alt=p.title;img.addEventListener("error",()=>media.replaceChildren(placeholder()),{once:true});media.append(img);
  }else media.append(placeholder());
  const body=el("div",undefined,"product-body"),cat=el("span",productCategory(p),"product-cat"),h=el("h3"),link=el("a",p.title);link.href=scopedUrl(p);h.append(link);
  const price=el("div",undefined,"product-price");if(row.count>1)price.append(el("small","From "));price.append(document.createTextNode(money(row.min)));
  const meta=el("div",row.count+" listed seller"+(row.count===1?"":"s"),"product-meta");
  const visit=el("a","Compare sellers","button secondary");visit.href=scopedUrl(p);
  body.append(cat,h,price,meta);
  if(state.town&&row.nearest){body.append(el("div",ringLabel(row.nearest),"product-meta location-badge"));if(row.nearest.ring<5&&row.offers[0]&&ringInfo(row.offers[0]).ring!==row.nearest.ring)body.append(el("div","Lowest price may be from a farther seller.","product-meta"));}
  else if(state.county)body.append(el("div",row.localCount?row.localCount+" matching local seller"+(row.localCount===1?"":"s"):"Nationwide offers only","product-meta"));
  body.append(visit);card.append(media,body);return card;
 }
 function render(){
  if(!state.loaded)return;
  const category=state.categories.find(c=>c.id===state.category);
  const rows=matchProducts(state.query,category);
  if(state.sort==="low")rows.sort((a,b)=>a.min-b.min);if(state.sort==="high")rows.sort((a,b)=>b.min-a.min);if(state.sort==="offers")rows.sort((a,b)=>b.count-a.count);if(state.town&&(state.sort==="nearest"||state.sort==="recommended"))rows.sort((a,b)=>compareRing(a.nearest,b.nearest)||a.min-b.min);
  const grid=$("product-grid");grid.replaceChildren();grid.setAttribute("aria-busy","false");
  const scope=state.town?state.town.name+(state.mode!=="exact"?" and connected centres":""):state.constituency?$("constituency").selectedOptions[0]?.textContent:($("county").selectedOptions[0]?.textContent||"All Kenya");
  $("results-label").textContent=rows.length+" product"+(rows.length===1?"":"s")+(category?" in "+category.label:"")+(state.query?' for “'+state.query+'”':"")+" · "+scope;
  if(!rows.length){const empty=el("div",undefined,"empty");empty.append(el("strong","No matching products yet."),el("p","Try another model, category or location."));grid.append(empty);}
  else for(const row of rows.slice(0,state.shown))grid.append(makeCard(row));
  $("more").hidden=rows.length<=state.shown;
 }
 function categoryButton(entry,selected){
  const b=el("button",entry.label);b.type="button";b.dataset.category=entry.id;b.setAttribute("aria-pressed",String(selected===entry.id));b.addEventListener("click",()=>{state.category=entry.id;state.query="";$("query").value="";state.shown=24;renderCategories();render();});return b;
 }
 function renderCategories(){
  const selected=state.categories.find(c=>c.id===state.category);const parent=selected?.parent||selected?.id||"";
  $("category-grid").replaceChildren(...[{id:"",label:"All products"},...state.categories.filter(c=>!c.parent)].map(c=>categoryButton(c,parent)));
  const children=state.categories.filter(c=>c.parent&&c.parent===parent);const root=state.categories.find(c=>c.id===parent);
  $("subcategory-panel").hidden=!children.length;
  if(children.length){$("subcategory-label").textContent=root.label;$("subcategory-grid").replaceChildren(categoryButton({id:parent,label:"All "+root.label.toLowerCase()},state.category),...children.map(c=>categoryButton(c,state.category)));}
  else $("subcategory-grid").replaceChildren();
 }
 async function fetchCategories(){
  try{const r=await fetch("/scripts/storefront/marketplace-categories.json?v=20261223-category-levels");if(!r.ok)throw Error();state.categories=await r.json();renderCategories();
  const choices=state.categories.filter(c=>c.parent||!state.categories.some(child=>child.parent===c.id));
  for(const c of choices){const opt=el("option",c.label);opt.value=c.label;$("request-category").append(opt);}
  }catch{$("category-grid").textContent="Categories temporarily unavailable. Search by model above.";}
 }

 async function locationData(path){const r=await fetch("/api/platform/locations/"+path),d=await r.json();if(!r.ok)throw Error(d.error||"Location search unavailable");return d;}
 function selectOptions(id,entries,firstLabel){const empty=el("option",firstLabel);empty.value="";$(id).replaceChildren(empty,...entries.map(item=>{const o=el("option",item.name+(id==="town"&&item.constituencyName?" ("+item.constituencyName+")":""));o.value=item.id;return o;}));}
 let townEntries=[],townLoad=0,constituencyLoad=0,nearbyLoad=0,townTimer,geoLoad=0;
 function locationControls(){
  $("constituency-wrap").hidden=!state.county;$("town-query-wrap").hidden=!state.county;$("town-wrap").hidden=!state.county;
  $("national-wrap").hidden=!state.county;$("ripple-mode-wrap").hidden=!state.town;$("ripple-trail").hidden=!state.town;
  $("national").disabled=Boolean(state.town&&state.mode==="exact");
  $("all-kenya-scope").setAttribute("aria-pressed",String(!state.county));$("nearby-scope").setAttribute("aria-pressed",String(Boolean(state.county)));
  $("nearby-scope").textContent=state.town?"Near "+state.town.name:"Near me";
  const nearest=$("sort").querySelector('[value="nearest"]');if(nearest)nearest.disabled=!state.town;
  if(!state.town&&state.sort==="nearest"){state.sort="recommended";$("sort").value="recommended";}
 }
 async function fetchCounties(){try{const d=await locationData("counties");if(!Array.isArray(d.counties))throw Error();for(const c of d.counties){const o=el("option",c.name);o.value=c.id;$("county").append(o);}}catch{$("location-status").textContent="County lookup unavailable. All Kenya search still works."}}
 async function loadConstituencies(preselect=""){
  const load=++constituencyLoad;
  selectOptions("constituency",[],"All constituencies");if(!state.county)return;
  try{const d=await locationData("constituencies?countyId="+encodeURIComponent(state.county));if(load!==constituencyLoad)return;selectOptions("constituency",d.constituencies||[],"All constituencies");if(preselect){$("constituency").value=preselect;state.constituency=$("constituency").value;}}
  catch{if(load===constituencyLoad)$("location-status").textContent="Constituencies unavailable. County search still works.";}
 }
 async function loadTowns(selected=null){
  const load=++townLoad;if(!state.county){townEntries=[];selectOptions("town",[],"Any centre");return;}
  const qs=new URLSearchParams({countyId:state.county,q:$("town-query").value.trim(),limit:"50"});if(state.constituency)qs.set("constituencyId",state.constituency);
  try{const d=await locationData("towns?"+qs);if(load!==townLoad)return;townEntries=Array.isArray(d.locations)?d.locations:[];if(selected&&!townEntries.some(t=>t.id===selected.id))townEntries.unshift(selected);selectOptions("town",townEntries,"Any centre");if(selected)$("town").value=selected.id;}
  catch{if(load===townLoad){townEntries=selected?[selected]:[];selectOptions("town",townEntries,"Any centre");if(selected)$("town").value=selected.id;$("location-status").textContent="Centres unavailable. You can still search the county.";}}
 }
 async function setTown(item,mode="auto"){
  state.town=item||null;state.ripple.clear();state.directLinks=[];state.rippleError=false;state.mode=mode;$("ripple-mode").value=mode;
  state.rippleLoading=Boolean(item);state.stage=0;const load=++nearbyLoad;locationControls();state.shown=24;
  if(!item){state.rippleLoading=false;$("location-status").textContent=state.county?"Choose a centre to use Smart Ripple.":"All Kenya. Choose an area to compare nearby sellers.";render();return;}
  $("location-status").textContent="Selected: "+item.name+". Smart Ripple finds linked towns automatically.";state.sort="nearest";$("sort").value="nearest";render();
  try{const res=await fetch("/api/platform/comparisons/ripple?locationId="+encodeURIComponent(item.id)),d=await res.json();if(!res.ok||!d.success||d.data?.origin?.id!==item.id)throw Error();if(load!==nearbyLoad)return;
   state.ripple=new Map((d.data.locations||[]).map(n=>[n.id,n]));state.rings=d.data.rings||[];state.directLinks=d.data.directLinks||[];state.rippleLoading=false;
   if(!d.data.origin.mapped)$("location-status").textContent="This centre's precise coordinates have not been verified. Other unmapped sellers are listed without distances.";
   try{if(typeof localStorage!=="undefined")localStorage.setItem("store254_buyer_centre_v2",JSON.stringify({id:item.id,name:item.name,countyId:state.county,constituencyId:state.constituency}));}catch{}
   $("location-panel").hidden=true; $("change-location").hidden=false;render();
  }catch{if(load!==nearbyLoad)return;state.rippleLoading=false;state.rippleError=true;render();}
 }
 async function areaChanged(countyChanged){
  geoLoad++;state.county=$("county").value;state.constituency=countyChanged?"":$("constituency").value;state.town=null;state.ripple.clear();state.rippleLoading=false;state.rippleError=false;++nearbyLoad;state.mode="auto";$("town-query").value="";state.shown=24;
  locationControls();render();$("location-status").textContent=state.county?"Choose a constituency or search for a town to narrow local offers.":"All Kenya. Choose an area to compare nearby sellers.";
  if(countyChanged)await loadConstituencies();await loadTowns();
 }
 async function locateVisitor(){
  if(typeof navigator==="undefined"||!navigator.geolocation){$("location-status").textContent="GPS is not available. Choose a county and town manually.";return;}
  const load=++geoLoad;const button=$("near-me");button.disabled=true;$("location-status").textContent="Waiting for location permission. You can choose your area instead.";
  try{
   const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:10000,maximumAge:60000}));
   if(load!==geoLoad)return;const {latitude,longitude}=pos.coords;
   if(latitude< -5.1||latitude>5.5||longitude<33.7||longitude>42.2)throw Error("Outside Kenya");
   const d=await locationData("nearest?lat="+latitude.toFixed(3)+"&lng="+longitude.toFixed(3));if(load!==geoLoad)return;
   const item=d.location;if(!item?.id||Number(item.distanceKm)>35)throw Error("No nearby centre");
   await fetchCountiesIfMissing(item.countyId);if(load!==geoLoad)return;
   $("county").value=item.countyId;if($("county").value!==item.countyId)throw Error("No county");
   state.county=item.countyId;state.constituency=item.constituencyId;locationControls();await loadConstituencies(item.constituencyId);if(load!==geoLoad)return;
   $("town-query").value=item.name;await loadTowns(item);if(load!==geoLoad)return;
   await setTown(item,"auto");
  }catch{if(load===geoLoad)$("location-status").textContent="Couldn't determine your nearby centre. Select a county, constituency or town manually.";}
  finally{button.disabled=false;}
 }
 async function fetchCountiesIfMissing(id){if(!Array.from($("county").options).some(o=>o.value===id))await fetchCounties();}

 async function fetchCatalog(){
  const products=new Map();let page=1;
  try{
   for(;;){
    const r=await fetch("/api/platform/comparisons?page="+page+"&limit=50"),d=await r.json();if(!r.ok||!d.success||!Array.isArray(d.data))throw Error();
    const categories=new Map((d.categories||[]).map(c=>[c.id,c.name]));
    for(const p of d.data){if(p.status==="PUBLISHED"&&/^[a-z0-9-]+$/i.test(String(p.slug||"")))products.set(p.id,{...p,categoryName:categories.get(p.categoryId)||"Product"});}
    if(!d.pagination?.hasMore||page>=100)break;
    page++;
   }
   state.products=[...products.values()];state.loaded=true;render();
  }catch{state.loaded=false;$("product-grid").setAttribute("aria-busy","false");$("results-label").textContent="Couldn't load the catalog. Refresh to try again."; if(!$("product-grid").children.length)$("product-grid").append(el("p","Catalog temporarily unavailable.","empty"));}
 }
 function sellerFind(){
  const q=$("seller-query").value.trim(),list=$("seller-matches");list.replaceChildren();
  if(!state.loaded){list.append(el("p","Catalog still loading. Please try again.","muted"));return;}
  if(q.length<2){list.append(el("p","Enter a brand or model to find matching products.","muted"));return;}
  const matches=matchProducts(q,null,false).slice(0,10);if(!matches.length){list.append(el("p","No published match found. Request the exact model below for verification.","muted"));return;}
  for(const row of matches){const item=el("div",undefined,"seller-match"),a=el("a","Add your offer","button secondary");a.href=slugUrl(row.product)+"#submit-price";item.append(el("span",row.product.title),a);list.append(item);}
 }
 async function submitRequest(event){
  event.preventDefault();const form=event.currentTarget,button=form.querySelector("button[type=submit]"),status=$("request-status");
  const data=Object.fromEntries(new FormData(form));data.price=Number(data.price);
  for(const k of Object.keys(data))if(data[k]==="")delete data[k];
  if(!data.productUrl&&!data.phone){status.textContent="Add a product link or shop phone.";return;}
  button.disabled=true;status.textContent="Submitting…";
  try{const r=await fetch("/api/platform/comparisons/product-requests",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const d=await r.json();if(!r.ok||!d.success){status.textContent=d.error?.message||"Check the details and try again.";return;}form.reset();status.textContent="Request received. Store254 will review the model and offer before publishing.";}
  catch{status.textContent="Could not submit right now. Please try again.";}finally{button.disabled=false;}
 }
 $("search-form").addEventListener("submit",e=>{e.preventDefault();state.query=$("query").value.trim();state.shown=24;render();$("catalog").scrollIntoView({block:"start"});});
 $("query").addEventListener("input",()=>{if(!$("query").value){state.query="";state.shown=24;render();}});
 for(const b of document.querySelectorAll("[data-query]"))b.addEventListener("click",()=>{state.category="";state.query=b.dataset.query;$("query").value=state.query;state.shown=24;renderCategories();render();$("catalog").scrollIntoView({block:"start"});});
 $("county").addEventListener("change",()=>void areaChanged(true));
 $("constituency").addEventListener("change",()=>void areaChanged(false));
 $("town-query").addEventListener("input",()=>{geoLoad++;clearTimeout(townTimer);townTimer=setTimeout(()=>void loadTowns(state.town),250);});
 $("town").addEventListener("change",()=>void setTown(townEntries.find(t=>t.id===$("town").value),"auto"));
 $("ripple-mode").addEventListener("change",()=>{state.mode=$("ripple-mode").value;locationControls();state.shown=24;render();});
 $("national").addEventListener("change",()=>{state.includeNational=$("national").checked;state.shown=24;render();});
 $("near-me").addEventListener("click",()=>void locateVisitor());
 $("nearby-scope").addEventListener("click",()=>void showNearby());
 $("change-location").addEventListener("click",()=>{$("location-panel").hidden=!$("location-panel").hidden;});
 $("all-kenya-scope").addEventListener("click",()=>{$("county").value="";$("location-panel").hidden=true;$("change-location").hidden=true;void areaChanged(true);});
 $("sort").addEventListener("change",()=>{state.sort=$("sort").value;render();});
 $("more").addEventListener("click",()=>{state.shown+=24;render();});
 $("seller-find").addEventListener("click",sellerFind);
 $("seller-query").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();sellerFind();}});
 $("request-form").addEventListener("submit",submitRequest);
 $("report-form").addEventListener("submit",async event=>{event.preventDefault();const form=event.currentTarget,status=$("report-status"),btn=form.querySelector("button[type=submit]");const data=Object.fromEntries(new FormData(form));data.goodFaithConfirmed=true;data.targetType="ITEM_IMAGE";btn.disabled=true;status.textContent="Submitting report…";try{const r=await fetch("/api/platform/copyright-reports",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const d=await r.json();if(!r.ok||!d.success)throw Error(d.error?.message||"Could not submit the report.");form.reset();status.textContent="Report received. Store254 will review it.";}catch(e){status.textContent=e.message||"Could not submit.";}finally{btn.disabled=false;}});
 state.query=new URLSearchParams(location.search).get("q")||"";$("query").value=state.query;
 async function showNearby(){
  $("location-panel").hidden=false;$("change-location").hidden=false;if(state.county)return;
  try{if(typeof localStorage==="undefined")return;const saved=JSON.parse(localStorage.getItem("store254_buyer_centre_v2")||"null");if(!saved?.id||!saved.countyId)return;
    await fetchCountiesIfMissing(saved.countyId);$("county").value=saved.countyId;if(!$("county").value)return;
    state.county=saved.countyId;state.constituency=saved.constituencyId||"";locationControls();await loadConstituencies(state.constituency);$("town-query").value=saved.name;await loadTowns(saved);await setTown(saved);
  }catch{}
 }
 async function coverage(){try{const d=await locationData("stats");if(!Number.isFinite(d.counties)||!Number.isFinite(d.constituencies))return;
  const towns=d.locations??d.totalLocations??d.towns, links=d.neighbors??d.neighborLinks??d.links??d.neighborEdges;
  const fmt=x=>Number(x).toLocaleString("en-KE");$("coverage-label").textContent=[fmt(d.counties)+" counties",fmt(d.constituencies)+" constituencies",Number.isFinite(towns)?fmt(towns)+" connected centres":"",Number.isFinite(links)?fmt(links)+" mapped links":""].filter(Boolean).join(" | ");}catch{}}
 void fetchCategories();void fetchCounties();void fetchCatalog();void coverage();
})();