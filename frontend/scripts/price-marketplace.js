(() => {
 const $ = id => document.getElementById(id);
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const state={products:[],categories:[],category:"",query:"",county:"",constituency:"",ward:"",scopePlace:null,town:null,ripple:new Map(),rings:[],directLinks:[],rippleLoading:false,rippleError:false,mode:"auto",stage:0,includeNational:true,shown:24,sort:"recommended",loaded:false,catalogComplete:false,catalogLoading:false,catalogMessage:""};
 const norm=x=>String(x??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const clean=x=>norm(x).replace(/[^a-z0-9]+/g," ").trim();
 const money=n=>"KES "+Number(n).toLocaleString("en-KE");
 const safeUrl=x=>{try{const u=new URL(x,location.origin);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch{return "";}};
 const isJiji=o=>{if(o.matchStatus==="UNVERIFIED_JIJI")return true;try{const h=new URL(o.productUrl).hostname.toLowerCase();return h==="jiji.co.ke"||h.endsWith(".jiji.co.ke");}catch{return false;}};
 const slugUrl=p=>"/compare/"+encodeURIComponent(p.slug);
 function scopedUrl(p){const qs=new URLSearchParams();if(state.county)qs.set("county",state.county);if(state.constituency)qs.set("constituency",state.constituency);if(state.ward)qs.set("ward",state.ward);if(state.town){qs.set("town",state.town.id);qs.set("ripple",state.mode);qs.set("ring",String(state.stage));}if(!state.includeNational)qs.set("nationwide","0");return slugUrl(p)+(qs.size?"?"+qs:"");}
 function localMatch(o){
  if(o.coverage!=="LOCAL")return false;
  if(state.town)return o.locationId===state.town.id;
  if(state.ward)return o.wardId===state.ward;
  if(state.constituency)return o.constituencyId===state.constituency;
  return !state.county||o.countyId===state.county;
 }
 const stageNames=["Exact centre","8 nearest linked centres","Constituency & local hubs","Regional trading towns","Major national hubs","Nationwide dispatch","Location not mapped"];
 function ringInfo(o){
  if(o.coverage!=="LOCAL")return {ring:5,distanceKm:null};
  if(o.locationId===state.town?.id)return {ring:0,distanceKm:0,distanceKind:"same_centre"};
  return state.ripple.get(o.locationId)||{ring:6,distanceKm:null};
 }
 function compareRing(a,b){return (a?.ring??7)-(b?.ring??7)||(Number.isFinite(a?.distanceKm)?a.distanceKm:Infinity)-(Number.isFinite(b?.distanceKm)?b.distanceKm:Infinity)||0;}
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
  summary.textContent+=" Counts reflect confirmed seller matches.";
  zones.textContent=state.directLinks.length?"Direct links: "+state.directLinks.map(n=>n.name+(Number.isFinite(n.distanceKm)?" ("+n.distanceKm.toFixed(1)+" km)":"")).join(", ")+". Distances refer to centres, not shop doors.":"Distances refer to mapped centres, not shop doors.";
 }
 function imageFor(p){try{const v=typeof p.imageUrls==="string"?JSON.parse(p.imageUrls):p.imageUrls;return safeUrl((Array.isArray(v)&&v[0])||p.imageUrl||"");}catch{return safeUrl(p.imageUrl||"");}}
 function productCategory(p){return p.categoryName||"Product";}
 function matchesCategoryTerms(text,category){return Boolean(category?.terms.some(term=>text.includes(" "+term+" ")));}
 function filterCategory(p,selected){
  if(!selected)return true;
  if(selected.id==="services")return false;
  const text=" "+clean([p.title,productCategory(p)].join(" "))+" ";
  // A kitchen appliance is not a grocery just because its name contains rice, food, or milk.
  if(selected.id==="food"||selected.parent==="food"){
   const appliances=state.categories.find(c=>c.id==="appliances");
   if(matchesCategoryTerms(text,appliances))return false;
  }
  // A broad category always includes the matching products of its immediate subcategories.
  return matchesCategoryTerms(text,selected)||state.categories.some(c=>c.parent===selected.id&&matchesCategoryTerms(text,c));
 }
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
  const eligible=selected.map(p=>({product:p,offers:(Array.isArray(p.offers)?p.offers:[]).filter(o=>o.priceRefreshStatus!=="OUT_OF_STOCK"&&Number.isFinite(Number(o.price))&&Number(o.price)>0&&(!countyScoped||!state.county||Boolean(state.town)||(o.coverage==="LOCAL"?localMatch(o):state.includeNational)))
    .filter(o=>!countyScoped||!state.town||state.includeNational||o.coverage==="LOCAL").sort((a,b)=>Number(a.price)-Number(b.price))}));
  const rippling=countyScoped&&Boolean(state.town);
  if(rippling){
   // Approximate classified ads remain visible but cannot stop expansion or rank as confirmed sellers.
   for(const row of eligible)row.nearest=row.offers.filter(o=>!isJiji(o)).map(ringInfo).sort(compareRing)[0];
   const counts=Array(7).fill(0);for(const row of eligible)if(row.nearest)counts[row.nearest.ring]++;
   const hasUnmapped=eligible.some(row=>row.offers.some(o=>ringInfo(o).ring===6));
   const max=hasUnmapped?6:state.includeNational?5:4;
   let total=0;state.stage=0;
   if(!state.rippleLoading&&!state.rippleError&&state.mode!=="exact"){
    if(state.mode==="full")state.stage=max;
    else {for(let ring=0;ring<=max;ring++){if(ring===5&&!state.includeNational)continue;state.stage=ring;total+=counts[ring];if(total>=10)break;}}
   }
   rippleTrail(eligible);
  }
  return eligible.map(row=>{
   const scoped=rippling?row.offers.filter(o=>ringInfo(o).ring<=state.stage):row.offers;
   const offers=scoped.filter(o=>!isJiji(o)), jijiLeads=scoped.filter(isJiji);
   const nearest=rippling&&offers.length?offers.map(ringInfo).sort(compareRing)[0]:null;
   return {product:row.product,offers,jijiCount:jijiLeads.length,min:offers[0]?Number(offers[0].price):null,count:new Set(offers.map(o=>norm(o.sellerName))).size,nearest,localCount:new Set(offers.filter(o=>localMatch(o)).map(o=>norm(o.sellerName))).size};
  }).filter(row=>countyScoped?row.offers.length>0||row.jijiCount>0:true);
 }
 function makeCard(row,index){
  const p=row.product,card=el("article",undefined,"product-card"),media=el("a",undefined,"product-media");
  media.href=scopedUrl(p);media.setAttribute("aria-label","View "+p.title);
  const licensed=p.icecatCard;
  const hasLicensed=licensed&&/^\/api\/platform\/comparisons\/icecat-image\/(?:[A-Za-z0-9_-]{1,64}\/\d{1,20}-[a-f0-9]{64}|[a-z0-9-]{1,110}\/[a-z0-9-]{1,110}-photo-\d{1,20})$/.test(licensed.imageUrl)
   &&/^Database Right data-sheet 20\d{2} Icecat\. All rights reserved\.$/.test(licensed.attribution);
  const ownImage=imageFor(p);const usesLicensed=hasLicensed&&(!ownImage||ownImage===location.origin+"/");
  if(usesLicensed)media.className+=" is-licensed";
  const imgUrl=usesLicensed?safeUrl(licensed.imageUrl):ownImage;
  const status=el("span",undefined,"product-photo-status");
  const icon=el("span",undefined,"product-photo-icon");icon.setAttribute("aria-hidden","true");
  const label=el("span");status.append(icon,label);
  const setPhotoState=value=>{media.dataset.photoState=value;label.textContent=value==="loading"?"Loading photo…":value==="failed"?"Photo couldn’t load":value==="missing"?"No photo yet":"";status.hidden=value==="ready";};
  if(imgUrl&&imgUrl!==location.origin+"/"){
   const img=el("img");img.loading="lazy";img.alt=p.title;
   if(usesLicensed){img.setAttribute("aria-describedby","icecat-credit");img.title="Photo: Open Icecat";}
   const display=usesLicensed?window.StoreMediaOptimizer?.licensedProductPresentation(licensed.imageUrl,index===0):null;
   if(display){img.loading=display.loading;img.decoding=display.decoding;img.fetchPriority=display.fetchPriority;img.referrerPolicy=display.referrerPolicy;}
   // Keep the expected photo and its fixed frame visible as a loading state.
   // A cached image may already be complete before a load/error event is observed.
   setPhotoState("loading");
   img.addEventListener("load",()=>setPhotoState(img.naturalWidth>0?"ready":"failed"));
   img.addEventListener("error",()=>setPhotoState("failed"));
   media.append(img,status);
   img.src=display?.src||imgUrl;
   if(img.complete)setPhotoState(img.naturalWidth>0?"ready":"failed");
  }else{setPhotoState("missing");media.append(status);}
  const body=el("div",undefined,"product-body"),cat=el("span",productCategory(p),"product-cat"),h=el("h3"),link=el("a",p.title);link.href=scopedUrl(p);h.append(link);
  const price=el("div",undefined,"product-price");if(row.count>1)price.append(el("small","From "));price.append(document.createTextNode(row.min===null?"No confirmed prices":money(row.min)));
  const meta=el("div",row.count+" listed seller"+(row.count===1?"":"s")+(row.jijiCount?" · "+row.jijiCount+" unverified Jiji listing"+(row.jijiCount===1?"":"s"):""),"product-meta");
  const visit=el("a","Compare sellers","button secondary");visit.href=scopedUrl(p);
  body.append(cat,h,price,meta);
  if(state.town&&row.nearest){body.append(el("div",ringLabel(row.nearest),"product-meta location-badge"));if(row.nearest.ring<5&&row.offers[0]&&ringInfo(row.offers[0]).ring!==row.nearest.ring)body.append(el("div","Lowest price may be from a farther seller.","product-meta"));}
  else if(state.town&&row.jijiCount)body.append(el("div","No confirmed seller location","product-meta"));
  else if(state.county&&row.count)body.append(el("div",row.localCount?row.localCount+" matching local seller"+(row.localCount===1?"":"s"):"Nationwide offers only","product-meta"));
  body.append(visit);
  const compare=window.Store254ProductCompare?.button(p);if(compare)body.append(compare);
  card.append(media,body);return card;
 }
 function render(){
  if(!state.loaded)return;
  const category=state.categories.find(c=>c.id===state.category);
  const rows=matchProducts(state.query,category);
  if(state.sort==="low")rows.sort((a,b)=>(a.min??Infinity)-(b.min??Infinity));if(state.sort==="high")rows.sort((a,b)=>(b.min??-Infinity)-(a.min??-Infinity));if(state.sort==="offers")rows.sort((a,b)=>b.count-a.count);if(state.town&&(state.sort==="nearest"||state.sort==="recommended"))rows.sort((a,b)=>compareRing(a.nearest,b.nearest)||(a.min??Infinity)-(b.min??Infinity)||0);
  const grid=$("product-grid");grid.replaceChildren();grid.setAttribute("aria-busy",String(state.catalogLoading));
  const scope=state.town?state.town.name+(state.mode!=="exact"?" and connected centres":""):state.scopePlace?Store254LocationSearch.label(state.scopePlace):"All Kenya";
  $("results-label").textContent=rows.length+" product"+(rows.length===1?"":"s")+(category?" in "+category.label:"")+(state.query?' for “'+state.query+'”':"")+" · "+scope+(state.ward?" (mapped centres only)":"")+(state.catalogComplete?"":state.catalogMessage?" · "+state.catalogMessage:" · More products loading…");
  if(!rows.length){const empty=el("div",undefined,"empty");empty.append(el("strong",state.catalogComplete?"No matching products yet.":"No matches in the products loaded so far."),el("p",state.catalogComplete?"Try another model, category or location.":"More products may be available as loading continues."));grid.append(empty);}
  else rows.slice(0,state.shown).forEach((row,index)=>grid.append(makeCard(row,index)));
  $("more").hidden=rows.length<=state.shown;
  const credits=[...new Set(rows.slice(0,state.shown).map(row=>row.product.icecatCard?.attribution).filter(value=>/^Database Right data-sheet 20\d{2} Icecat\. All rights reserved\.$/.test(value||"")))];
  if(credits.length)$("icecat-attributions").textContent=credits.join(" ");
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
  try{const r=await fetch("/scripts/storefront/marketplace-categories.json?v=20261226-appliance-coverage");if(!r.ok)throw Error();state.categories=await r.json();renderCategories();
  const choices=state.categories.filter(c=>c.parent||!state.categories.some(child=>child.parent===c.id));
  for(const c of choices){const opt=el("option",c.label);opt.value=c.label;$("request-category").append(opt);}
  }catch{$("category-grid").textContent="Categories temporarily unavailable. Search by model above.";}
 }

 async function locationData(path){const r=await fetch("/api/platform/locations/"+path),d=await r.json();if(!r.ok)throw Error(d.error||"Location search unavailable");return d;}
 let nearbyLoad=0,geoLoad=0;
 const picker=Store254LocationSearch.create({input:$("location-query"),list:$("location-results"),status:$("location-search-status"),onEdit:()=>{if(!$("location-query").value.trim()&&state.scopePlace)void chooseLocation(null)},onSelect:item=>void chooseLocation(item)});
 function locationControls(){
  $("national-wrap").hidden=!state.county;$("ripple-mode-wrap").hidden=!state.town;$("ripple-trail").hidden=!state.town;
  $("national").disabled=Boolean(state.town&&state.mode==="exact");
  $("all-kenya-scope").setAttribute("aria-pressed",String(!state.county));$("nearby-scope").setAttribute("aria-pressed",String(Boolean(state.county)));
  $("nearby-scope").textContent=state.scopePlace?"Local search":"Near me";
  const nearest=$("sort").querySelector('[value="nearest"]');if(nearest)nearest.disabled=!state.town;
  if(!state.town&&state.sort==="nearest"){state.sort="recommended";$("sort").value="recommended";}
 }
 async function setTown(item,mode="auto"){
  state.town=item||null;state.ripple.clear();state.directLinks=[];state.rippleError=false;state.mode=mode;$("ripple-mode").value=mode;
  state.rippleLoading=Boolean(item);state.stage=0;const load=++nearbyLoad;locationControls();state.shown=24;
  if(!item){state.rippleLoading=false;$("location-status").textContent=state.county?"Choose a centre to use Smart Ripple.":"All Kenya. Choose an area to compare nearby sellers.";render();return;}
  $("location-status").textContent="";state.sort="nearest";$("sort").value="nearest";render();
  try{const res=await fetch("/api/platform/comparisons/ripple?locationId="+encodeURIComponent(item.id)),d=await res.json();if(!res.ok||!d.success||d.data?.origin?.id!==item.id)throw Error();if(load!==nearbyLoad)return;
   state.ripple=new Map((d.data.locations||[]).map(n=>[n.id,n]));state.rings=d.data.rings||[];state.directLinks=d.data.directLinks||[];state.rippleLoading=false;
   if(!d.data.origin.mapped)$("location-status").textContent="This centre's precise coordinates have not been verified. Other unmapped sellers are listed without distances.";
   saveLocation(item);
   $("location-panel").hidden=false; $("change-location").hidden=true;render();
  }catch{if(load!==nearbyLoad)return;state.rippleLoading=false;state.rippleError=true;render();}
 }
 function saveLocation(item){try{if(typeof localStorage!=="undefined"){const {id,name,type,countyId,countyName,constituencyId,constituencyName,wardId,wardName}=item;localStorage.setItem("store254_buyer_centre_v2",JSON.stringify({id,name,type,countyId,countyName,constituencyId,constituencyName,wardId,wardName}));}}catch{}}
 async function chooseLocation(item){
  geoLoad++;state.scopePlace=item||null;state.county=item?.countyId||"";state.constituency=item?.constituencyId||"";state.ward=item?.type==="WARD"?item.id:"";
  state.town=null;state.ripple.clear();state.rippleLoading=false;state.rippleError=false;state.mode="auto";state.stage=0;state.shown=24;++nearbyLoad;
  picker.set(item);locationControls();
  if(item&&!["COUNTY","CONSTITUENCY","WARD"].includes(item.type)){await setTown(item,"auto");return;}
  $("location-panel").hidden=false;$("change-location").hidden=true;
  if(item){saveLocation(item);$("location-status").textContent="";}
  else {$("location-status").textContent="";}
  render();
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
   await chooseLocation({...item,type:item.kind||"TOWN"});
  }catch{if(load===geoLoad)$("location-status").textContent="Couldn't determine your nearby centre. Select a county, constituency or town manually.";}
  finally{button.disabled=false;}
 }


 function hydrateInitialPhotos(){
  // Server-rendered product cards retain their photos while the full searchable catalog loads.
  // An unknown image is still being checked (e.g. licensed pictures arrive with catalog data).
  for(const media of document.querySelectorAll("[data-initial-photo]")){
   const img=media.querySelector("img"),status=media.querySelector(".product-photo-status"),label=media.querySelector(".product-photo-label");
   if(!img||!status||!label)continue;
   const setPhotoState=value=>{media.dataset.photoState=value;label.textContent=value==="failed"?"Photo couldn’t load":"";status.hidden=value==="ready";};
   const reconcile=()=>{if(img.complete)setPhotoState(img.naturalWidth>0?"ready":"failed");};
   img.addEventListener("load",reconcile);img.addEventListener("error",()=>setPhotoState("failed"));reconcile();
  }
 }
 let nextCatalogPage=1,catalogRetryAt=0;
 const catalogProducts=new Map();
 async function fetchCatalog(){
  if(state.catalogLoading||state.catalogComplete||Date.now()<catalogRetryAt)return;
  state.catalogLoading=true;state.catalogMessage="";$("catalog-retry").hidden=true;
  let retried=false;
  try{
   for(let batch=0;batch<100;batch++){
    const r=await fetch("/api/platform/comparisons?page="+nextCatalogPage+"&limit=50&licensedPhotos=1");
    if(r.status===429){
     // Respect the server's retry interval; do not throw away loaded pages or restart scans.
     const raw=Number(r.headers.get("Retry-After")||60),seconds=Number.isFinite(raw)?Math.max(1,raw):60;
     catalogRetryAt=Date.now()+seconds*1000;
     if(!retried&&seconds<=60){retried=true;state.catalogMessage="More products loading shortly";if(state.loaded)render();else $("results-label").textContent=state.catalogMessage;await new Promise(resolve=>setTimeout(resolve,seconds*1000));batch--;continue;}
     state.catalogMessage="More products are available. Try again shortly.";throw Error("Rate limited");
    }
    if(!r.ok)throw Error("Catalogue request failed");
    const d=await r.json();if(!d.success||!Array.isArray(d.data))throw Error("Invalid catalogue page");
    const categories=new Map((d.categories||[]).map(c=>[c.id,c.name]));
    for(const p of d.data){if(p.status==="PUBLISHED"&&/^[a-z0-9-]+$/i.test(String(p.slug||"")))catalogProducts.set(p.id,{...p,categoryName:categories.get(p.categoryId)||"Product"});}
    state.products=[...catalogProducts.values()];state.loaded=true;state.catalogMessage="";nextCatalogPage++;
    window.Store254ProductCompare?.update(state.products,!d.pagination?.hasMore);
    if(!d.pagination?.hasMore){state.catalogComplete=true;break;}
    // Show results immediately, while clearly labelling the incomplete catalogue.
    if(batch===0||state.query||batch%5===0)render();
   }
   if(!state.catalogComplete)state.catalogMessage="More products available";
  }catch{
   if(!state.catalogMessage)state.catalogMessage="Some products could not load. Continue loading to retry.";
  }finally{
   state.catalogLoading=false;const retry=$("catalog-retry");retry.hidden=state.catalogComplete;
   if(!state.catalogComplete&&Date.now()<catalogRetryAt){retry.disabled=true;setTimeout(()=>{retry.disabled=false;},Math.max(0,catalogRetryAt-Date.now()));}else retry.disabled=false;
   if(state.loaded)render();
   else{$("product-grid").setAttribute("aria-busy","false");$("results-label").textContent=state.catalogMessage||"Couldn't load the catalog. Continue loading to retry.";
    for(const media of document.querySelectorAll('[data-initial-photo][data-photo-state=checking]')){media.dataset.photoState="failed";const label=media.querySelector(".product-photo-label");if(label)label.textContent="Photo preview unavailable";}
   }
  }
 }
 function sellerFind(){
  const q=$("seller-query").value.trim(),list=$("seller-matches");list.replaceChildren();
  if(!state.loaded){list.append(el("p","Catalog still loading. Please try again.","muted"));return;}
  if(q.length<2){list.append(el("p","Enter a brand or model to find matching products.","muted"));return;}
  const matches=matchProducts(q,null,false).slice(0,10);if(!matches.length){list.append(el("p",state.catalogComplete?"No published match found. Request the exact model below for verification.":"No match in the products loaded so far. Wait for the catalogue to finish loading.","muted"));return;}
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

 $("ripple-mode").addEventListener("change",()=>{state.mode=$("ripple-mode").value;locationControls();state.shown=24;render();});
 $("national").addEventListener("change",()=>{state.includeNational=$("national").checked;state.shown=24;render();});
 $("near-me").addEventListener("click",()=>void locateVisitor());
 $("nearby-scope").addEventListener("click",()=>void showNearby());
 $("change-location").addEventListener("click",()=>{$("location-panel").hidden=false;picker.focus();});
 $("all-kenya-scope").addEventListener("click",()=>void chooseLocation(null));
 $("sort").addEventListener("change",()=>{state.sort=$("sort").value;render();});
 $("more").addEventListener("click",()=>{state.shown+=24;render();});
 $("catalog-retry").addEventListener("click",()=>void fetchCatalog());
 $("seller-find").addEventListener("click",sellerFind);
 $("seller-query").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();sellerFind();}});
 $("request-form").addEventListener("submit",submitRequest);
 $("report-form").addEventListener("submit",async event=>{event.preventDefault();const form=event.currentTarget,status=$("report-status"),btn=form.querySelector("button[type=submit]");const data=Object.fromEntries(new FormData(form));data.goodFaithConfirmed=true;data.targetType="ITEM_IMAGE";btn.disabled=true;status.textContent="Submitting report…";try{const r=await fetch("/api/platform/copyright-reports",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const d=await r.json();if(!r.ok||!d.success)throw Error(d.error?.message||"Could not submit the report.");form.reset();status.textContent="Report received. Store254 will review it.";}catch(e){status.textContent=e.message||"Could not submit.";}finally{btn.disabled=false;}});
 function openCopyrightReport(){if(location.hash==="#report"||new URLSearchParams(location.search).get("report")==="copyright"){$("report").open=true;if(location.hash!=="#report")$("report").scrollIntoView({block:"start"});}}
 window.addEventListener("hashchange",openCopyrightReport);openCopyrightReport();
 state.query=new URLSearchParams(location.search).get("q")||"";$("query").value=state.query;
 async function showNearby(){
  $("location-panel").hidden=false;$("change-location").hidden=true;picker.focus();if(state.county)return;
  try{if(typeof localStorage==="undefined")return;const saved=JSON.parse(localStorage.getItem("store254_buyer_centre_v2")||"null");if(!saved?.id||!saved.countyId)return;await chooseLocation({...saved,type:saved.type||"TOWN"});}catch{}
 }
 async function coverage(){try{const d=await locationData("stats");if(!Number.isFinite(d.counties)||!Number.isFinite(d.constituencies))return;
  const towns=d.locations??d.totalLocations??d.towns, links=d.neighbors??d.neighborLinks??d.links??d.neighborEdges;
  const fmt=x=>Number(x).toLocaleString("en-KE");const stats=[[d.counties,"counties"],[d.constituencies,"constituencies"],[towns,"connected centres"],[links,"mapped links"]].filter(([n])=>Number.isFinite(n));$("coverage-label").replaceChildren(...stats.map(([n,label])=>{const metric=el("span",undefined,"coverage-metric");metric.append(el("strong",fmt(n)),el("span",label));return metric;}));}catch{}}
 hydrateInitialPhotos();void fetchCategories();void fetchCatalog();void coverage();
})();