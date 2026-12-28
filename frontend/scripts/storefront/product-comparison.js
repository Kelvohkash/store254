(() => {
  "use strict";
  const clean = value => String(value ?? "").toLowerCase().replace(/[_-]/g, " ").replace(/\s+/g, " ").trim();
  const isNode=typeof module !== "undefined" && module.exports;
  const templates=isNode?require("./comparison-templates.js"):window.Store254ComparisonTemplates;
  const specifications=isNode?require("./comparison-specifications.js"):window.Store254ComparisonSpecifications;
  // Specific product types only, not parent categories. Match the title first;
  // category metadata is fallback for older model-only titles.
  const families = [
    ["TV stands", /\b(?:tv|television)\s+(?:stand|wall mount|bracket|cart)\b/],
    ["Air fryer ovens", /\bair\s*fryer ovens?\b/],
    ["Air fryers", /\bair\s*fryers?\b/],
    ["Microwaves", /\bmicrowaves?\b/],
    ["Rice cookers", /\brice cookers?\b/],
    ["Pressure cookers", /\bpressure cookers?\b/],
    ["Sandwich makers", /\bsandwich (?:maker|toaster)s?\b/],
    ["Coffee makers", /\bcoffee (?:maker|machine)s?\b/],
    ["Blenders", /\bblenders?\b/],
    ["Juicers", /\bjuicers?\b/],
    ["Food processors", /\bfood processors?\b/],
    ["Mixers", /\b(?:stand mixer|hand mixer|mixer grinder)s?\b/],
    ["Deep fryers", /\bdeep fryers?\b/],
    ["Kettles", /\bkettles?\b/],
    ["Toasters", /\btoasters?\b/],
    ["Water dispensers", /\bwater dispensers?\b/],
    ["Water purifiers", /\bwater (?:purifier|filter)s?\b/],
    ["Water heaters", /\b(?:water heater|instant shower)s?\b/],
    ["Cookers", /\b(?:standing cooker|cooking range|gas cooker|electric cooker|freestanding cooker|cooker)s?\b/],
    ["Cooktops", /\b(?:hob|cooktop)s?\b/],
    ["Ovens", /\bovens?\b/],
    ["Washer dryers", /\bwasher dryer\b|\bwasher and dryer\b|\bwash(?:ing)? machine with dryer\b/],
    ["Washing machines", /\b(?:washing machine|washer)s?\b/],
    ["Tumble dryers", /\b(?:tumble dryer|clothes dryer)s?\b/],
    ["Dishwashers", /\bdishwashers?\b/],
    ["Refrigerators", /\b(?:refrigerator|fridge)s?\b/],
    ["Freezers", /\bfreezers?\b/],
    ["Air conditioners", /\bair conditioners?\b/],
    ["Air coolers", /\bair coolers?\b/],
    ["Room heaters", /\b(?:(?:room|space|ceramic|quartz|fireplace|fan) heater|heater)s?\b/],
    ["Fans", /\bfans?\b/],
    ["Irons", /\b(?:(?:dry|steam|electric) iron|irons?)\b/],
    ["Garment steamers", /\bgarment steamers?\b/],
    ["Vacuum cleaners", /\bvacuum cleaners?\b/],
    ["Soundbars", /\bsound\s*bars?\b/],
    ["Home audio systems", /\b(?:subwoofer|woofer|speakers?|home theat(?:er|re)|sound system)s?\b/],
    ["Headphones", /\b(?:headphones?|headsets?|earbuds?)\b/],
    ["Televisions", /\b(?:tv|tvs|televisions?|smarttv)\b/],
    ["Power banks", /\bpower banks?\b/],
    ["Chargers", /\bchargers?\b/],
    ["Phones", /\b(?:smartphone|phone|iphone|handset)s?\b/],
    ["Laptops", /\b(?:laptop|notebook|macbook)s?\b/],
    ["Tablets", /\btablets?\b/],
    ["Monitors", /\bmonitors?\b/],
    ["Printers", /\bprinters?\b/],
    ["Desktop computers", /\b(?:desktop pc|desktop computer)s?\b/],
    ["Solar panels", /\bsolar panels?\b/],
    ["Mattresses", /\bmattresses?\b|\bmattress\b/],
    ["Sofas", /\bsofas?\b/],
    ["Chairs", /\bchairs?\b/],
    ["Beds", /\bbeds?\b/],
    ["Tyres", /\b(?:tyre|tire)s?\b/],
  ];
  const additionalFamilies = [
    ["Projectors", /\bprojectors?\b/],
    ["Cooker hoods", /\b(?:built[ -]?in|chimney|island|under cabinet|telescopic(?: concealed)?|inclined|pyramid|curved glass|cooker|range) hoods?\b|\bbuilt in .* hood\b/],
    ["Display coolers", /\b(?:showcase (?:chiller|cooler)|vertical cooler|display cooler)\b/],
    ["Wine coolers", /\bwine (?:chiller|cooler)\b/],
    ["Extension sockets", /\b(?:extension (?:cable|socket)|power extension|power socket cube|surge[ -]?protected extension)\b/],
    ["Voltage protectors", /\b(?:voltage protector|voltage switcher|a\/c protector|ac protector)\b/],
    ["Hair dryers", /\bhair dryers?\b/],
    ["Hair straighteners", /\bhair straighteners?\b/],
    ["Hand dryers", /\bhand dryers?\b/],
    ["Garment steamers", /\bsteam station\b/],
    ["Cookware", /\b(?:fry(?:ing)? pan|grill pan|non stick pan|casserole|griddle)\b/],
    ["Scales", /\b(?:bathroom scale|weighing scale|body fat scale|kitchen scale|weighing)\b/],
    ["Ironing boards", /\bironing boards?\b/],
    ["Drying racks", /\bdrying racks?\b/],
    ["Bread boxes", /\bbread box\b/],
    ["Bins", /\bpedal bins?\b/],
    ["Massagers", /\bmassagers?\b/],
    ["Insect killers", /\binsect killers?\b/],
    ["Ice makers", /\bice (?:cube )?makers?\b/],
    ["Choppers", /\bchoppers?\b/],
    ["Grinders", /\b(?:mix grinder|grinder)s?\b/],
    ["Breakfast makers", /\bbreakfast makers?\b/],
    ["Ugali makers", /\bugali makers?\b/],
    ["Coffee makers", /\b(?:cappuccino|espresso) makers?\b/],
    ["Sandwich makers", /\b(?:panini maker|sandwich press)\b/],
    ["Juicers", /\bjuice extractor\b/],
    ["Water dispensers", /\b(?:hot & cold .*dispenser|electric cooling dispenser|bottom load dispenser|hot and cold dispenser)\b/],
    ["Water purifiers", /\b(?:gravity|ro) purifier\b/],
    ["Scanners", /\bscanners?\b/],
    ["Cooktops", /\bgas stove\b/],
  ];
  function family(p) {
    const title = clean(p?.title);
    // Reject bundles and replacement parts; their specs are not whole products.
    if (/\b(?:bundle|spare jug|replacement jug|germ kill kit|remote control holder|air conditioner wall bracket|a\/c wall bracket)\b/.test(title)
       || /\bjug for\b/.test(title)) return null;
    const extra=additionalFamilies.find(([,pattern])=>pattern.test(title));
    if(extra && !(["Grinders","Choppers"].includes(extra[0]) && /\bblender\b/.test(title)) && !(extra[0]==="Ice makers" && /\bwater dispenser\b/.test(title)))return extra[0];
    if(/\bwasher\s*(?:&|and|\/)\s*dryer\b|\bwash(?:ing)? machine with dryer\b/.test(title))return "Washer dryers";
    if(/\b(?:tumble dryer|heat pump dryer|condenser dryer|front load dryer|kg dryer|dryer, heat pump|dryer, condenser)\b/.test(title))return "Tumble dryers";
    if(/\b(?:air conditioner|split ac|cassette ac|wall ac|portable ac|high wall|\d+k btu|\d[0-9,]+ btu)\b/.test(title))return "Air conditioners";
    if(/\b(?:tv|television)\s+(?:stand|wall mount|bracket|cart)\b/.test(title))return "TV stands";
    // Accessory title even if it mentions a compatible device.
    if (/\b(?:screen protector|replacement (?:remote|part)|spare parts?|hdmi cable|tv box|tv remote|remote control for)\b/.test(title)
      || /^(?:[a-z0-9]+ ){0,2}(?:phone case|phone cover|remote control)\b/.test(title)) return null;
    if (/\b(?:charger|power bank)s?\b/.test(title)) return /\bpower bank/.test(title) ? "Power banks" : "Chargers";
    if (/\bpressure cooker\b/.test(title) && /\bair fryer\b/.test(title)) return "Pressure cooker air fryer combos";
    if (/\bbuilt in\b/.test(title) && /\bovens?\b/.test(title) && !/\bmicrowave\b/.test(title)) return "Ovens";
    if (/\bair fryer ovens?\b|\bovens? with air fry(?:er|ing)?\b/.test(title)) return "Air fryer ovens";
    if (/\b(?:air fryer|microwave|cooktop|rice cooker|pressure cooker)\b/.test(title)) {
      return families.find(([name, pattern]) => ["Air fryers","Microwaves","Cooktops","Rice cookers","Pressure cookers"].includes(name) && pattern.test(title))?.[0] ?? null;
    }
    if (/\b(?:soundbar|sound bar|woofer|subwoofer|speaker|home theatre|home theater)s?\b/.test(title))return /\bsound\s*bar\b/.test(title)?"Soundbars":"Home audio systems";
    if (/\b(?:tv|tvs|televisions?|smarttv)\b/.test(title) && !families[0][1].test(title)) return "Televisions";
    if (/\b(?:fridge|refrigerator)s?\b/.test(title)) return "Refrigerators";
    const found = families.find(([, pattern]) => pattern.test(title));
    if (found) return found[0];
    const description = clean(p?.description).split(/official model reference|https?:/)[0];
    const described = [...families,...additionalFamilies].filter(([name, pattern]) => name !== "TV stands" && pattern.test(description));
    const unique = [...new Set(described.map(([name])=>name))];
    if(unique.length===1)return unique[0];
    const category = clean(p?.categoryName);
    // Exact specific category only, never broad Electronics, Appliances, etc.
    const matches = families.filter(([, pattern]) => pattern.test(category));
    return matches.length === 1 ? matches[0][0] : null;
  }
  const isJiji = o => {
    if (o.matchStatus === "UNVERIFIED_JIJI") return true;
    try { const h = new URL(o.productUrl).hostname.toLowerCase(); return h === "jiji.co.ke" || h.endsWith(".jiji.co.ke"); }
    catch { return false; }
  };
  function offers(p) {
    const list = (Array.isArray(p.offers) ? p.offers : []).filter(o => !isJiji(o) && o.priceRefreshStatus !== "OUT_OF_STOCK" && Number.isFinite(Number(o.price)) && Number(o.price) > 0);
    return { price: list.length ? Math.min(...list.map(o => Number(o.price))) : null, sellers: new Set(list.map(o => clean(o.sellerName)).filter(Boolean)).size };
  }
  function specs(p) {
    const type=family(p);
    const fields=templates.schema(type).flatMap(g=>g.fields);
    return specifications.extract(p,type,fields);
  }
  const money = n => n == null ? "—" : "KES "+n.toLocaleString("en-KE");
  function rows(products) {
    const offerRows=products.map(offers), specRows=products.map(specs);
    const type=family(products[0]), seen=new Set();
    const result=[
      {section:"Prices and sellers",label:"Lowest listed price",values:offerRows.map(o=>money(o.price))},
      {section:"Prices and sellers",label:"Listed sellers",values:offerRows.map(o=>String(o.sellers))},
    ];
    for(const group of templates.schema(type)){
      for(const label of group.fields){
        const k=clean(label);if(seen.has(k))continue;seen.add(k);
        result.push({section:group.key,label,values:specRows.map(s=>s.get(k)?.value??"—")});
      }
    }
    for(const k of new Set(specRows.flatMap(s=>[...s.keys()]))){
      if(seen.has(k))continue;seen.add(k);
      result.push({section:"Other listed specifications",label:specRows.find(s=>s.has(k)).get(k).label,values:specRows.map(s=>s.get(k)?.value??"—")});
    }
    return result;
  }
  // Suggest comparable models first by explicitly listed size, capacity,
  // resolution and display type, then price proximity. This is not a quality score.
  function similarity(a,b) {
    const left=specs(a),right=specs(b);
    let score=0;
    for(const [k,weight] of [["screen size",8],["capacity",8],["wash capacity",8],["dry capacity",8],["cooling capacity",8],["oven capacity",6],["microwave type",5],["load type",4],["resolution",4],["display type",2],["operating system",1]]){
      if(left.has(k)&&right.has(k)&&clean(left.get(k).value)===clean(right.get(k).value))score+=weight;
    }
    const x=offers(a).price,y=offers(b).price;
    if(x&&y)score+=Math.min(x,y)/Math.max(x,y);
    return score;
  }
  const core={family,specs,offers,rows,similarity};

  if(typeof module !== "undefined" && module.exports) module.exports=core;
  if(typeof window==="undefined") return;
  window.Store254ProductCompareCore=core;
  if(typeof document==="undefined") return;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const key="store254_compare_selection_v1", max=4;
  let ids=[], products=[], complete=false, autoSlugs=[...new Set((new URLSearchParams(location.hash.slice(1)).get("compare")||new URLSearchParams(location.search).get("compare")||"").split(",").filter(v=>/^[a-z0-9-]{1,180}$/i.test(v)))].slice(0,max), message="", selected=[];
  try {const value=JSON.parse(sessionStorage.getItem(key)||"[]");if(Array.isArray(value))ids=[...new Set(value.filter(v=>typeof v==="string"&&/^[a-z0-9-]{1,180}$/i.test(v)))].slice(0,max);}catch{}
  const panel=el("dialog",null,"product-compare-dialog");panel.id="product-compare-dialog";panel.setAttribute("aria-labelledby","product-compare-title");
  const header=el("div",null,"pc-header"), heading=el("h2","Compare products");heading.id="product-compare-title";
  const close=el("button","Close","button secondary");close.type="button";close.onclick=()=>panel.close();header.append(heading,close);
  const explanation=el("p","Compare models of the same product type. Prices are nationwide listed prices, not guaranteed quotes. — means not listed, not that a feature is absent.");
  const status=el("p",null,"pc-status");status.setAttribute("role","status");
  const picked=el("div",null,"pc-picked"), tableWrap=el("div",null,"pc-table-wrap"), searchLabel=el("label","Find a similar product"), search=el("input");
  search.type="search";search.placeholder="Brand or model";search.id="pc-search";searchLabel.htmlFor=search.id;
  const candidates=el("div",null,"pc-candidates");
  const differences=el("input");differences.type="checkbox";differences.id="pc-differences";
  const differencesLabel=el("label",null,"pc-differences");differencesLabel.htmlFor=differences.id;
  differencesLabel.append(differences,document.createTextNode(" Show differences only"));differencesLabel.hidden=true;differences.onchange=()=>draw();
  panel.append(header,explanation,status,picked,differencesLabel,tableWrap,searchLabel,search,candidates);
  const start=el("button","Compare products","button secondary pc-start");start.type="button";start.onclick=()=>open();
  let inserted=false;
  function insert(){
    if(inserted)return;
    const catalog=document.getElementById("catalog");if(!catalog)return;
    const h=catalog.querySelector(".section-head");if(h)h.append(start);else catalog.prepend(start);
    document.body.append(panel); inserted=true;
  }
  function persist(){try{sessionStorage.setItem(key,JSON.stringify(ids));}catch{}}
  function sync(){
    selected=ids.map(s=>products.find(p=>p.slug===s)).filter(Boolean);
    if(complete && selected.length!==ids.length){ids=selected.map(p=>p.slug);persist();message="Unavailable products were removed.";}
    const first=selected[0]&&family(selected[0]);const valid=selected.filter(p=>family(p)&&family(p)===first);
    if(valid.length!==selected.length){selected=valid;ids=valid.map(p=>p.slug);persist();message="Only models of the same product type can be compared.";}
    start.textContent=ids.length?"Compare products ("+ids.length+")":"Compare products";
    document.querySelectorAll("[data-pc-slug]").forEach(b=>{const on=ids.includes(b.dataset.pcSlug);b.textContent=on?"✓ Selected":"Compare product";b.setAttribute("aria-pressed",String(on));});
  }
  function toggle(p){
    if(ids.includes(p.slug)){ids=ids.filter(x=>x!==p.slug);message="";}
    else if(!family(p)){message="Product type is unclear. Choose a known product type.";}
    else if(ids.length>=max){message="Compare up to four products. Remove one to continue.";}
    else if(selected.length&&family(selected[0])!==family(p)){message="Choose another "+family(selected[0]).toLowerCase()+" model, or clear this comparison.";}
    else {ids.push(p.slug);message="";}
    persist();sync();draw();
  }
  function draw(){
    if(!inserted)return;
    status.textContent=message || (selected.length ? family(selected[0])+" · "+selected.length+" of 4 selected" : "Select the first product below.") + (!complete?" · Catalogue still loading":"");
    picked.replaceChildren();
    if(ids.length){const clear=el("button","Clear comparison","button secondary");clear.onclick=()=>{ids=[];message="";persist();sync();draw();};picked.append(clear);if(selected.length>1){const share=el("button","Copy comparison link","button secondary");share.onclick=async()=>{try{const u=new URL("/",location.origin);u.hash="compare="+selected.map(p=>p.slug).join(",");await navigator.clipboard.writeText(u.href);status.textContent="Comparison link copied.";}catch{status.textContent="Could not copy the link."}};picked.append(share);}}
    for(const p of selected){const b=el("button",p.title+" ×","pc-chip");b.setAttribute("aria-label","Remove "+p.title);b.onclick=()=>toggle(p);picked.append(b);}
    tableWrap.replaceChildren();differencesLabel.hidden=selected.length<2;
    if(selected.length>=2){
      const table=el("table",null,"pc-table"), thead=el("thead"), tr=el("tr"), lead=el("th","Specification");lead.scope="col";tr.append(lead);
      for(const p of selected){const th=el("th"),a=el("a",p.title);a.href="/compare/"+encodeURIComponent(p.slug);th.scope="col";
        try{if(p.imageUrl){const url=new URL(p.imageUrl,location.origin);if(["https:","http:"].includes(url.protocol)&&!url.pathname.includes("/icecat-image/")){const img=el("img");img.className="pc-thumb";img.src=url.href;img.alt="";img.loading="lazy";img.onerror=()=>img.remove();th.append(img);}}}catch{}
        th.append(a);tr.append(th);}thead.append(tr);table.append(thead);
      table.style.minWidth=(130+selected.length*175)+"px";
      const body=el("tbody");
      let section="";
      for(const row of rows(selected)){
        if(differences.checked&&new Set(row.values.map(clean)).size===1)continue;
        if(section!==row.section){section=row.section;const group=el("tr",null,"pc-group"),label=el("th",section);label.colSpan=selected.length+1;group.append(label);body.append(group);}
        const r=el("tr"),label=el("th",row.label);label.scope="row";r.append(label);
        row.values.forEach(v=>r.append(el("td",v,v==="—"?"pc-missing":null)));body.append(r);
      }
      table.append(body);tableWrap.append(table);
    }
    renderCandidates();
  }
  function renderCandidates(){
    candidates.replaceChildren();const q=clean(search.value);
    const filtered=products.filter(p=>family(p)&&!ids.includes(p.slug)&&(!selected.length||family(p)===family(selected[0]))&&clean([p.title,p.brand,p.model].join(" ")).includes(q));
    if(selected.length){const seed=selected[0];const scores=new Map(filtered.map(p=>[p,similarity(seed,p)]));filtered.sort((a,b)=>scores.get(b)-scores.get(a));}
    if(!filtered.length){candidates.append(el("p",complete?"No matching models found.":"More models are loading…"));return;}
    for(const p of filtered.slice(0,20)){const b=el("button",p.title,"pc-candidate");b.type="button";b.disabled=ids.length>=max;b.onclick=()=>toggle(p);candidates.append(b);}
    if(filtered.length>20)candidates.append(el("p","Search by brand or model to narrow "+filtered.length+" matches."));
  }
  search.oninput=renderCandidates;
  function open(){insert();sync();draw();if(!panel.open)panel.showModal();}
  window.Store254ProductCompare={
    update(list,done){insert();products=list;complete=done;sync();
      if(autoSlugs.length && (done || autoSlugs.every(slug=>products.some(p=>p.slug===slug)))){const requested=autoSlugs.map(slug=>products.find(p=>p.slug===slug)).filter(Boolean);autoSlugs=[];if(requested.length>1||requested.length===1&&selected.length&&family(requested[0])!==family(selected[0])){ids=[];sync();}for(const p of requested){if(!ids.includes(p.slug))toggle(p);}if(!requested.length)message="That product is no longer available.";open();}
      if(panel.open)draw();
    },
    button(p){if(!family(p))return null;const b=el("button",ids.includes(p.slug)?"✓ Selected":"Compare product","button secondary pc-card");b.type="button";b.dataset.pcSlug=p.slug;b.setAttribute("aria-pressed",String(ids.includes(p.slug)));b.onclick=()=>{toggle(p);open();};return b;}
  };
})();
