(() => {
 const $ = id => document.getElementById(id);
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const state={products:[],categories:[],category:"",query:"",county:"",constituency:"",town:null,neighbors:new Map(),includeNearby:false,includeNational:true,shown:24,sort:"recommended",loaded:false};
 const norm=x=>String(x??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const clean=x=>norm(x).replace(/[^a-z0-9]+/g," ").trim();
 const money=n=>"KES "+Number(n).toLocaleString("en-KE");
 const safeUrl=x=>{try{const u=new URL(x,location.origin);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch{return "";}};
 const slugUrl=p=>"/compare/"+encodeURIComponent(p.slug);
 function scopedUrl(p){const qs=new URLSearchParams();if(state.county)qs.set("county",state.county);if(state.constituency)qs.set("constituency",state.constituency);if(state.town)qs.set("town",state.town.id);if(state.town&&state.includeNearby)qs.set("nearby","1");if(!state.includeNational)qs.set("nationwide","0");return slugUrl(p)+(qs.size?"?"+qs:"");}
 function localMatch(o){
  if(o.coverage!=="LOCAL")return false;
  if(state.town)return o.locationId===state.town.id||(state.includeNearby&&state.neighbors.has(o.locationId));
  if(state.constituency)return o.constituencyId===state.constituency;
  return !state.county||o.countyId===state.county;
 }
 function areaDistance(o){
  if(!state.town||o.coverage!=="LOCAL")return Infinity;
  if(o.locationId===state.town.id)return 0;
  if(state.includeNearby&&state.neighbors.has(o.locationId))return state.neighbors.get(o.locationId);
  return Infinity;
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
 function offersFor(p){
  return (Array.isArray(p.offers)?p.offers:[]).filter(o=>Number.isFinite(Number(o.price))&&Number(o.price)>0&&(!state.county||(o.coverage==="LOCAL"?localMatch(o):state.includeNational))).sort((a,b)=>Number(a.price)-Number(b.price));
 }
 function matchProducts(q,category,countyScoped=true){
  return state.products.filter(p=>filterCategory(p,category)&&searchMatch(p,q)).map(p=>{
   const offers=countyScoped?offersFor(p):(Array.isArray(p.offers)?p.offers:[]).filter(o=>Number(o.price)>0).sort((a,b)=>a.price-b.price);
   return {product:p,offers,min:offers[0]?Number(offers[0].price):null,count:new Set(offers.map(o=>norm(o.sellerName))).size,distance:Math.min(...offers.map(areaDistance)),localCount:new Set(offers.filter(o=>localMatch(o)).map(o=>norm(o.sellerName))).size};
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
  if(state.county){const label=row.localCount?row.localCount+" matching local seller"+(row.localCount===1?"":"s"):"Nationwide offers only";const distance=Number.isFinite(row.distance)?(row.distance===0?" | in selected centre":" | area approx. "+row.distance.toFixed(1)+" km away"):"";body.append(el("div",label+distance,"product-meta"));}
  body.append(visit);card.append(media,body);return card;
 }
 function render(){
  if(!state.loaded)return;
  const category=state.categories.find(c=>c.id===state.category);
  const rows=matchProducts(state.query,category);
  if(state.sort==="low")rows.sort((a,b)=>a.min-b.min);if(state.sort==="high")rows.sort((a,b)=>b.min-a.min);if(state.sort==="offers")rows.sort((a,b)=>b.count-a.count);if(state.sort==="nearest")rows.sort((a,b)=>(a.distance===b.distance?0:a.distance-b.distance)||a.min-b.min);
  const grid=$("product-grid");grid.replaceChildren();grid.setAttribute("aria-busy","false");
  const scope=state.town?state.town.name+(state.includeNearby?" and connected centres":""):state.constituency?$("constituency").selectedOptions[0]?.textContent:($("county").selectedOptions[0]?.textContent||"All Kenya");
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
  $("national-wrap").hidden=!state.county;$("nearby-wrap").hidden=!state.town;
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
 async function setTown(item,nearby){
  state.town=item||null;state.neighbors.clear();state.includeNearby=Boolean(item&&nearby);$("nearby").checked=state.includeNearby;
  const load=++nearbyLoad;locationControls();state.shown=24;render();if(!item){$("location-status").textContent=state.county?"Search the selected area, or choose a more specific centre.":"All Kenya. Choose an area to compare nearby sellers.";return;}
  $("location-status").textContent="Selected: "+item.name+". Seller matches reflect listed shop areas, not exact shop coordinates.";
  if(!state.includeNearby)return;
  try{const d=await locationData("towns/"+encodeURIComponent(item.id)+"/nearby?limit=24");if(load!==nearbyLoad)return;
   for(const n of d.neighbors||[]){if(n.id&&Number.isFinite(Number(n.distanceKm)))state.neighbors.set(n.id,Number(n.distanceKm));}
   $("location-status").textContent=item.name+" and "+state.neighbors.size+" connected centres. Distances are between centres, not shop doors.";render();
  }catch{if(load===nearbyLoad){$("nearby").checked=false;state.includeNearby=false;$("location-status").textContent="Connected centres unavailable. Showing the selected centre.";render();}}
 }
 async function areaChanged(countyChanged){
  geoLoad++;state.county=$("county").value;state.constituency=countyChanged?"":$("constituency").value;state.town=null;state.neighbors.clear();++nearbyLoad;$("nearby").checked=false;state.includeNearby=false;$("town-query").value="";state.shown=24;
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
   state.sort="nearest";await setTown(item,true);$("sort").value="nearest";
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
 $("town").addEventListener("change",()=>void setTown(townEntries.find(t=>t.id===$("town").value),$("nearby").checked));
 $("nearby").addEventListener("change",()=>void setTown(state.town,$("nearby").checked));
 $("national").addEventListener("change",()=>{state.includeNational=$("national").checked;state.shown=24;render();});
 $("near-me").addEventListener("click",()=>void locateVisitor());
 $("sort").addEventListener("change",()=>{state.sort=$("sort").value;render();});
 $("more").addEventListener("click",()=>{state.shown+=24;render();});
 $("seller-find").addEventListener("click",sellerFind);
 $("seller-query").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();sellerFind();}});
 $("request-form").addEventListener("submit",submitRequest);
 $("report-form").addEventListener("submit",async event=>{event.preventDefault();const form=event.currentTarget,status=$("report-status"),btn=form.querySelector("button[type=submit]");const data=Object.fromEntries(new FormData(form));data.goodFaithConfirmed=true;data.targetType="ITEM_IMAGE";btn.disabled=true;status.textContent="Submitting report…";try{const r=await fetch("/api/platform/copyright-reports",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const d=await r.json();if(!r.ok||!d.success)throw Error(d.error?.message||"Could not submit the report.");form.reset();status.textContent="Report received. Store254 will review it.";}catch(e){status.textContent=e.message||"Could not submit.";}finally{btn.disabled=false;}});
 state.query=new URLSearchParams(location.search).get("q")||"";$("query").value=state.query;
 void fetchCategories();void fetchCounties();void fetchCatalog();
})();