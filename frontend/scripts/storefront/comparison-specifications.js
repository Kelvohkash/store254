// Explicit values only. Extracted fields have the same labels across manufacturers.
(function(root){
  "use strict";
  const text = v => String(v??"").trim();
  const clean = v => text(v).toLowerCase().replace(/[_-]/g," ").replace(/\s+/g," ").trim();
  const aliasKey = v => clean(v).replace(/[^a-z0-9]/g,"");
  const aliases = {};
  const alias = (label, ...names) => [label,...names].forEach(n=>aliases[aliasKey(n)]=label);
  alias("Brand","manufacturer");alias("Model","model number","mpn");alias("Colour","color","finish");
  alias("Screen size","display size","diagonal");alias("Resolution","display resolution");alias("Display type","panel type","panel technology","technology");
  alias("Operating system","OS");alias("Refresh rate","native refresh rate");alias("HDR formats","HDR");
  alias("Capacity","net capacity","total capacity","volume");alias("Power","wattage","rated power","motor wattage");
  alias("Microwave output","microwave power output","output power","microwave power");
  alias("Input power","power input","power consumption");alias("Wash capacity","washing capacity");alias("Dry capacity","drying capacity");
  alias("Energy rating","energy class","energy efficiency rating");alias("HDMI ports","HDMI inputs");alias("USB ports","USB inputs");
  alias("Control type","controls","control panel");alias("Gas burners","no. of gas burners");alias("Electric plates","hot plates");
  alias("Dimensions","size dimensions","product dimensions");alias("Audio channels","channel configuration");alias("Audio output","speaker output","audio power");
  alias("Spin speed","maximum spin speed","max spin speed");alias("Place settings","place setting");alias("Cooling capacity","BTU");
  alias("Tank capacity","water tank capacity");alias("Jar material","jar type");alias("Soleplate","soleplate material");
  alias("RAM","memory");alias("Storage","internal storage");alias("Maximum load","max load","load capacity");
  alias("Warranty","manufacturer warranty");
  const canonical = k => aliases[aliasKey(k)] || text(k).replace(/([a-z])([A-Z])/g,"$1 $2").replace(/[_-]/g," ").replace(/^./,c=>c.toUpperCase());
  function stripDescription(v){
    return text(v).replace(/#[\w-]+\s*\[[^\]]+\]\s*\{[^}]*\}/g," ").replace(/<[^>]*>/g," ").split(/(?:official (?:kenya |manufacturer |model )?(?:product |model )?reference|https?:\/\/)/i)[0];
  }
  // Use all occurrences of a labelled measurement; conflicting explicit numbers stay unlisted.
  function matchValue(source, pattern, format = m=>m[0]){
    const matches = Array.from(source.matchAll(new RegExp(pattern.source,pattern.flags.includes("g")?pattern.flags:pattern.flags+"g")));
    const vals = [...new Map(matches.map(m=>{const v=text(format(m));return [clean(v),v]}).filter(([k])=>k)).values()];
    return vals.length===1?vals[0]:null;
  }
  const number = v=>String(v).replace(/,/g,"");
  function extract(p,type,fields){
    const map=new Map();
    const permitted=new Set(fields.map(clean));
    const put = (name,value,extra=false)=>{
      if(value==null||typeof value==="object"||text(value)==="")return;
      const label=canonical(name),k=clean(label);
      if(!label||label.length>60||/(?:url|image|link|description|source|internal|reference)/i.test(label)||(!extra&&!permitted.has(k)))return;
      if(!map.has(k))map.set(k,{label,value:typeof value==="boolean"?(value?"Yes":"No"):text(value).slice(0,180)});
    };
    put("Brand",p.brand);put("Model",p.model);put("Variant",p.variant);
    const desc=stripDescription(p.description), title=text(p.title), combined=title+"\n"+desc;
    try{const attrs=typeof p.attributes==="string"?JSON.parse(p.attributes):p.attributes;if(attrs&&!Array.isArray(attrs)&&typeof attrs==="object")Object.entries(attrs).forEach(([k,v])=>put(k,v,true));}catch{}
    // Only explicit named lines with a short scalar value. Never print imported prose as a spec.
    for(const line of desc.split(/\n+|[ \t]+[•·]\s*/)){
      const m=/^\s*[-–•]*\s*([\p{L}][\p{L}\p{N} +&/()._-]{0,40}):\s*(\S.{0,85})$/u.exec(line);
      if(m&&permitted.has(clean(canonical(m[1])))&&!/(?:https?:|[<>]|;|[.]\s+|\w+:)/i.test(m[2]))put(m[1],m[2]);
    }
    const m=(label,re,fmt)=>put(label,matchValue(combined,re,fmt));
    const tm=(label,re,fmt)=>put(label,matchValue(title,re,fmt));
    const yes=(label,re)=>{if(re.test(combined)&&!new RegExp("(?:no|without|not supported)\\s+(?:"+re.source+")", "i").test(combined))put(label,"Yes")};
    const lit=/\b(\d+(?:\.\d+)?)\s*-?\s*(?:litres?|liters?|ltrs?|lt|l)\b/gi;
    const watts=/\b(\d{2,5}(?:\.\d+)?(?:\s*[-–]\s*\d{2,5}(?:\.\d+)?)?)\s*(?:watts?|w)\b/gi;
    const formatUnit=unit=>x=>number(x[1])+" "+unit;
    // Do not take first of multiple potentially conflicting capacities or power figures.
    m("Capacity",lit,formatUnit("L"));
    // Fridge lighting, audio output, and microwave cooking power are different measurements.
    if(!["Refrigerators","Freezers","Display coolers","Wine coolers","Microwaves"].includes(type)){
      m("Power",watts,formatUnit("W"));
    }else{
      m("Power",/\b(?:rated power|power consumption|input power|total power)\s*:?\s*(\d{2,5})\s*w\b/gi,formatUnit("W"));
    }
    m("Voltage",/\b(\d{2,3}(?:\s*[-–]\s*\d{2,3})?)\s*v(?:olts?)?\b/gi,x=>x[1].replace(/\s+/g,"")+" V");
    m("Energy rating",/\b([A-G](?:\+{1,3})?)\s*(?:energy (?:rating|class)|energy efficiency rating)\b|\b(?:energy rating|energy class)\s*:?\s*([A-G](?:\+{1,3})?)\b/gi,x=>(x[1]||x[2]).toUpperCase());
    m("Annual energy use",/\b(\d+(?:\.\d+)?)\s*kwh\s*(?:\/|per)\s*year\b/gi,formatUnit("kWh/year"));
    m("Dimensions",/\b(\d+(?:\.\d+)?)\s*(?:cm|mm)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:[x×]\s*(\d+(?:\.\d+)?)\s*)?(cm|mm)\b/gi,x=>[x[1],x[2],x[3]].filter(Boolean).join(" × ")+" "+x[4].toLowerCase());
    m("Weight",/\b(?:net weight|product weight|weight)\s*:?\s*(\d+(?:\.\d+)?)\s*kg\b/gi,formatUnit("kg"));
    m("Warranty",/\b(\d+)[ -]?(?:year|month)s?\s+(?:manufacturer |product )?warranty\b/gi,x=>x[0]);
    tm("Colour",/\b(?:black|white|silver|grey|gray|blue|red|green|beige|gold)\b/gi,x=>x[0][0].toUpperCase()+x[0].slice(1).toLowerCase());
    m("Control type",/\b(?:digital control|touch control|mechanical control|manual control|dial control)\b/gi,x=>x[0].replace(/ control$/i,""));
    m("Speed settings",/\b(\d+)\s*[- ]?speed(?: settings?| control|s)?\b/gi,x=>x[1]);
    m("Power levels",/\b(\d+)\s*(?:microwave )?power levels?\b/gi,x=>x[1]);
    m("Cooking modes",/\b(\d+)\s*[- ]?functions?\b/gi,x=>x[1]);
    m("Auto menus",/\b(\d+)\s*auto[- ]?(?:cook )?menus?\b/gi,x=>x[1]);
    m("Temperature range",/\b(\d{1,3})\s*[-–]\s*(\d{1,3})\s*(?:°\s*c|℃|degrees\s*c)\b/gi,x=>x[1]+"–"+x[2]+" °C");
    m("Timer",/\b(\d+)\s*[- ]?(?:minute|min)s?\s*(?:digital |mechanical )?timer\b/gi,formatUnit("min"));
    yes("Timer",/\btimer\b/i);yes("Auto shut-off",/\b(?:auto(?:matic)? shut[ -]?off|auto(?:matic)? switch[ -]?off)\b/i);
    yes("Child lock",/\bchild (?:safety )?lock\b/i);yes("Non-stick coating",/\bnon[ -]?stick\b/i);
    yes("Defrost",/\bdefrost(?:ing)?\b/i);yes("Keep warm",/\b(?:keep warm|warm keeping)\b/i);
    yes("Safety lock",/\bsafety lock\b/i);yes("Remote control",/\bremote control\b/i);
    yes("Oscillation",/\boscil(?:lation|lating)\b/i);yes("Overheat protection",/\b(?:overheat|over[ -]?heating) protection\b/i);
    yes("Boil-dry protection",/\bboil[ -]?dry protection\b/i);yes("Cordless",/\bcordless\b/i);
    yes("Wi-Fi",/\bwi[ -]?fi\b/i);yes("Bluetooth",/\bbluetooth\b/i);
    m("HDMI ports",/\b(\d+)\s*(?:x\s*)?hdmi(?:\s+\d\.\d)?\s*(?:ports?|inputs?)?\b|\bhdmi(?: ports?| inputs?)\s*:?\s*(\d+)\b/gi,x=>x[1]||x[2]);
    m("USB ports",/\b(\d+)\s*(?:x\s*)?usb(?:\s+\d\.\d)?\s*(?:ports?|inputs?)?\b|\busb(?: ports?| inputs?)\s*:?\s*(\d+)\b/gi,x=>x[1]||x[2]);
    yes("HDMI eARC",/\b(?:hdmi\s+)?earc\b/i);yes("Optical input",/\boptical (?:input|audio)\b/i);yes("Aux input",/\baux(?:iliary)? input\b/i);
    const list=(label,re)=>{const vals=[...new Set(Array.from(combined.matchAll(re),x=>x[0].toUpperCase()))];if(vals.length)put(label,vals.join(", "))};
    if(["Televisions","Monitors","Phones","Tablets","Laptops"].includes(type)){
      m("Screen size",/\b(\d{1,3}(?:\.\d+)?)\s*-?\s*(?:inch(?:es)?\b|["″”])/gi,formatUnit("inch"));
      m("Resolution",/\b(?:8K|4K(?: UHD)?|Full HD|FHD|HD Ready|UHD|QHD|HD)\b/gi,x=>({FHD:"Full HD",UHD:"4K UHD","4K":"4K UHD","FULL HD":"Full HD","HD READY":"HD Ready"}[x[0].toUpperCase()]||x[0].toUpperCase()));
      // Prefer a specific display name over generic LED mentioned inside it.
      const displays=Array.from(combined.matchAll(/\b(?:QD[ -]?Mini[ -]?LED|Mini[ -]?LED|QD[ -]?OLED|QNED|QLED|OLED|LED|LCD)\b/gi),x=>x[0]);
      const precise=displays.filter(x=>! /^(?:LED|LCD)$/i.test(x));const chosen=[...new Map((precise.length?precise:displays).map(x=>[clean(x),x])).values()];
      if(chosen.length===1)put("Display type",chosen[0]);else if(chosen.some(x=>/qd[ -]?mini/i.test(x))&&chosen.every(x=>/mini/i.test(x)))put("Display type",chosen.find(x=>/qd/i.test(x)));
      m("Operating system",/\b(?:Google TV|Android TV|webOS(?:\s*\d+)?|Tizen|Roku TV|VIDAA)\b/gi,x=>x[0]);
      m("Refresh rate",/\b(\d{2,3})\s*hz\s*(?:native )?refresh rate\b|\b(?:native )?refresh rate\s*:?\s*(\d{2,3})\s*hz\b/gi,x=>(x[1]||x[2])+" Hz");
      list("HDR formats",/\b(?:Dolby Vision(?: IQ)?|HDR10\+|HDR10|HLG)\b/gi);
      list("Gaming features",/\b(?:ALLM|VRR|FreeSync|G-Sync)\b/gi);
    }
    if(type==="Microwaves"){
      m("Microwave type",/\b(solo|grill|convection) microwave\b|\bmicrowave(?: oven)?\s+with (grill|convection)\b/gi,x=>x[1]||x[2]);
      m("Microwave output",/\b(?:microwave\s+)?(?:power output|output power)\s*:?\s*(\d{2,4})\s*w\b/gi,formatUnit("W"));
      m("Input power",/\b(?:power input|input power)\s*:?\s*(\d{2,4})\s*w\b/gi,formatUnit("W"));
      m("Grill power",/\bgrill power\s*:?\s*(\d{2,4})\s*w\b/gi,formatUnit("W"));
      m("Turntable size",/\b(\d+(?:\.\d+)?)\s*cm\s*(?:glass )?turntable\b/gi,formatUnit("cm"));
    }
    if(["Washing machines","Washer dryers","Tumble dryers"].includes(type)){
      m("Load type",/\b(?:front[ -]?load(?:ing)?|top[ -]?load(?:ing)?|twin[ -]?tub)\b/gi,x=>x[0]);
      const kg=/\b(\d+(?:\.\d+)?)\s*kg\b/gi;
      if(type==="Washing machines")m("Wash capacity",kg,formatUnit("kg"));
      if(type==="Tumble dryers")m("Dry capacity",kg,formatUnit("kg"));
      m("Wash capacity",/\b(\d+(?:\.\d+)?)\s*kg\s*wash(?:ing)?\b/gi,formatUnit("kg"));
      m("Dry capacity",/\b(\d+(?:\.\d+)?)\s*kg\s*dry(?:ing)?\b/gi,formatUnit("kg"));
      const pair=title.match(/\b(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*kg\b/i);
      if(type==="Washer dryers"&&pair){put("Wash capacity",pair[1]+" kg");put("Dry capacity",pair[2]+" kg")}
      m("Spin speed",/\b(\d{3,4})\s*rpm\b/gi,formatUnit("rpm"));
      m("Motor type",/\b(?:digital inverter|inverter direct drive|direct drive|inverter|universal) motor\b/gi,x=>x[0]);
      m("Dryer technology",/\b(?:heat pump|condenser|vented)\b/gi,x=>x[0]);yes("Steam",/\bsteam\b/i);yes("Sensor drying",/\bsensor drying\b/i);
      m("Wash programs",/\b(\d+)\s*(?:wash(?:ing)? )?program(?:me)?s\b/gi,x=>x[1]);
    }
    if(["Refrigerators","Freezers","Display coolers","Wine coolers"].includes(type)){
      m("Cooling type",/\b(?:direct cool|no[ -]?frost|frost[ -]?free|fan[ -]?assisted cooling)\b/gi,x=>x[0]);
      m("Compressor type",/\b(?:inverter|tropicalised|tropicalized) compressor\b/gi,x=>x[0]);
      m("Door configuration",/\b(?:single[ -]?door|double[ -]?door|side[ -]?by[ -]?side|french[ -]?door|triple[ -]?door)\b/gi,x=>x[0]);
      m("Freezer type",/\b(?:chest|upright) freezer\b/gi,x=>x[0]);
      m("Refrigerant",/\bR(?:600a|32|134a|410a|22)\b/gi,x=>x[0].toUpperCase());
      m("Shelves",/\b(\d+)\s*(?:adjustable |wire |wired |glass |strong )*shelves\b/gi,x=>x[1]);m("Drawers",/\b(\d+)\s*drawers\b/gi,x=>x[1]);
      yes("Door lock",/\b(?:door lock|lock and key|lock & key|lock with (?:the )?key)\b/i);yes("Interior lighting",/\b(?:interior lighting|interior lamp|interior light)\b/i);
      yes("Water dispenser",/\bwater dispenser\b/i);yes("Ice maker",/\bice maker\b/i);
      m("Bottle capacity",/\b(\d+)\s*bottles?\b/gi,x=>x[1]);
    }
    if(["Cookers","Cooktops","Ovens"].includes(type)){
      m("Gas burners",/\b(\d+)\s*(?:gas burners?|gas burner hob|g(?=\s*\+))\b/gi,x=>x[1]);
      m("Electric plates",/\b(\d+)\s*(?:hot plates?|electric plates?|e\b(?=\s|$))\b/gi,x=>x[1]);
      m("Oven capacity",lit,formatUnit("L"));
      m("Cooker type",/\b(?:freestanding|standing|table[ -]?top|built[ -]?in) cooker\b/gi,x=>x[0]);
      m("Oven type",/\b(?:gas oven|electric oven|convection oven|fan oven)\b/gi,x=>x[0]);
      m("Pan support",/\b(?:cast iron|enamel(?:led|-coated)?)\s+pan support\b/gi,x=>x[0]);yes("Ignition",/\bauto ignition\b/i);
      yes("Flame failure protection",/\bflame failure\b/i);yes("Grill",/\bgrill\b/i);yes("Rotisserie",/\b(?:rotisserie|turnspit)\b/i);
      m("Door glazing",/\b(?:double|triple)(?: fixed)? glass oven door\b/gi,x=>x[0]);
      m("Hob type",/\b(?:gas hob|ceramic hob|induction hob|electric hob)\b/gi,x=>x[0]);
    }
    if(type==="Water dispensers"){
      m("Dispenser type",/\b(?:table[ -]?top|floor[ -]?standing|freestanding)\b/gi,x=>x[0]);
      m("Loading type",/\b(?:top|bottom)[ -]?load(?:ing)?\b/gi,x=>x[0]);
      m("Water temperatures",/\bhot\s*(?:,|&|and)\s*(?:normal\s*(?:,|&|and)\s*cold|cold\s*(?:,|&|and)\s*normal|normal|cold)\b/gi,x=>x[0]);
      m("Taps",/\b(\d+)\s*[- ]?taps?\b/gi,x=>x[1]);m("Cooling type",/\b(?:compressor cooling|electric cooling|compressor water dispenser)\b/gi,x=>/compressor/i.test(x[0])?"Compressor":"Electric");yes("Cabinet",/\bcabinet\b/i);
    }
    if(type==="Air conditioners"){
      m("Cooling capacity",/\b(\d{2,3},?\d{3}|\d{1,2}k)\s*btu(?:\/h)?\b/gi,x=>String(/k$/i.test(x[1])?parseInt(x[1],10)*1000:Number(number(x[1])))+" BTU/h");
      m("AC type",/\b(?:high wall|wall split|ceiling cassette|cassette|portable)\b/gi,x=>x[0]);yes("Heating mode",/\bheating and cooling\b|\bheating & cooling\b/i);m("Compressor type",/\binverter\b/gi,x=>"Inverter");
    }
    if(type==="Fans"){
      m("Fan type",/\b(?:stand|standing|pedestal|table|ceiling|wall|tower) fan\b/gi,x=>x[0]);
      m("Blade size",/\b(\d{1,2})\s*[- ]?(?:inch\b|["″”])/gi,formatUnit("inch"));
      m("Blade count",/\b(\d+)\s*(?:tough |as |plastic |metal )*blades\b/gi,x=>x[1]);yes("Height adjustment",/\badjustable (?:tilt\/)?height\b/i);
    }
    if(type==="Soundbars"||type==="Home audio systems"){
      m("Audio channels",/\b([2-9]\.[0-9](?:\.[0-9])?)\s*(?:channel|ch\b|soundbar|woofer|speaker|home theat(?:er|re))\b/gi,x=>x[1]);
      m("Audio output",/\b(?:audio |speaker )?power output\s*:?\s*(\d{1,5})\s*w\b|\b(\d{1,5})\s*w\s*(?:rms|audio output)\b/gi,x=>(x[1]||x[2])+" W");
      m("Subwoofer",/\b(?:wireless|wired) subwoofer\b/gi,x=>x[0]);list("Audio formats",/\b(?:Dolby Atmos|Dolby Audio|Dolby Digital(?: Plus)?|DTS:X|DTS Virtual:X)\b/gi);
    }
    if(type==="Dishwashers")m("Place settings",/\b(\d{1,2})\s*[- ]?place(?: settings?)?\b/gi,x=>x[1]);
    if(["Toasters","Sandwich makers"].includes(type))m("Slice capacity",/\b(\d+)\s*[- ]?slices?\b/gi,x=>x[1]);
    if(type==="Toasters")m("Browning settings",/\b(\d+)\s*(?:browning )?settings\b/gi,x=>x[1]);
    if(["Irons","Garment steamers"].includes(type)){
      m("Soleplate",/\b(?:ceramic(?:-coated)?|non[ -]?stick|stainless steel) soleplate\b/gi,x=>x[0]);
      m("Tank capacity",/\b(\d+)\s*ml\s*(?:water )?tank\b/gi,formatUnit("mL"));
      m("Steam output",/\b(?:continuous steam|steam output)\s*:?\s*(?:max\s*)?(\d+(?:\s*[–-]\s*\d+)?)\s*g\s*\/\s*min\b/gi,formatUnit("g/min"));
      m("Iron type",/\b(?:dry iron|steam iron|steam station)\b/gi,x=>x[0]);yes("Anti-drip",/\banti[ -]?drip\b/i);
    }
    if(["Blenders","Mixers","Food processors","Choppers","Juicers"].includes(type)){
      m("Jar material",/\b(?:glass|plastic|tritan|stainless steel) jar\b/gi,x=>x[0]);m("Bowl material",/\b(?:glass|plastic|stainless steel) bowl\b/gi,x=>x[0]);yes("Pulse function",/\bpulse\b/i);yes("Grinder",/\bgrinder\b/i);
    }
    if(type==="Cookware")m("Diameter",/\b(\d{2})\s*cm\b/gi,formatUnit("cm"));
    if(type==="TV stands"){
      m("Compatible screen sizes",/\b(\d{2,3})\s*["″”]?\s*[-–]\s*(\d{2,3})\s*["″”]/gi,x=>x[1]+"–"+x[2]+" inch");
      m("VESA mount",/\b(?:vesa[^.]{0,50}?)(\d{2,4}\s*[x×]\s*\d{2,4}\s*mm)\b/gi,x=>x[1]);
      m("Maximum load",/\b(?:up to|maximum load)\s*(\d+)\s*kg(?:s)?\b/gi,formatUnit("kg"));
    }
    if(["Air fryers","Air fryer ovens"].includes(type)){
      m("Basket capacity",/\b(\d+(?:\.\d+)?)\s*l(?:itres?)?\s*\(?basket\)?\b|\bbasket capacity\s*:?\s*(\d+(?:\.\d+)?)\s*l\b/gi,x=>(x[1]||x[2])+" L");
      m("Drawer capacity",/\b(\d+(?:\.\d+)?)\s*l(?:itres?)?\s*\(?drawer\)?\b/gi,formatUnit("L"));
      m("Basket count",/\b(\d+)\s*(?:interchangeable )?baskets?\b/gi,x=>x[1]);
      m("Basket type",/\b(?:dual basket|single basket)\b/gi,x=>x[0]);
    }
    if(type==="Room heaters"){
      m("Heater type",/\b(?:ceramic|quartz|fan|oil filled|infrared) heater\b/gi,x=>x[0]);
      m("Heat settings",/\b(\d+)\s*(?:heat(?:ing)? )?(?:settings|modes)\b/gi,x=>x[1]);yes("Thermostat",/\bthermostat\b/i);yes("Tip-over protection",/\btip[ -]?over (?:safety|protection|switch)\b/i);
    }
    if(type==="Kettles")yes("Filter",/\bremovable filter\b/i);
    if(type==="Vacuum cleaners"){
      m("Dust capacity",/\b(?:dust|total|tank) capacity\s*:?\s*(\d+(?:\.\d+)?)\s*(?:litres?|liters?|l)\b/gi,formatUnit("L"));
      m("Suction power",/\bsuction power\s*[:(]?\s*(\d+)\s*w\b/gi,formatUnit("W"));
      m("Power",/\b(?:motor wattage|motor power)\s*[:(]?\s*(\d+)\s*w\b/gi,formatUnit("W"));
      m("Vacuum type",/\b(?:wet and dry|wet & dry|dry bagless|bagless|bagged)\b/gi,x=>x[0]);m("Filter type",/\bhepa\b/gi,x=>"HEPA");
    }
    if(type==="Cooker hoods"){
      m("Hood type",/\b(?:under cabinet|chimney|island|telescopic|inclined|pyramid|curved glass) hood\b/gi,x=>x[0]);
      m("Extraction rate",/\b(\d+)\s*m(?:³|3)\s*\/\s*h\b/gi,formatUnit("m³/h"));
      m("Filter type",/\b(?:charcoal|aluminium|aluminum|carbon|grease) filters?\b/gi,x=>x[0]);
    }
    if(type==="Extension sockets"){m("Socket count",/\b(\d+)\s*[- ]?way\b/gi,x=>x[1]);yes("Surge protection",/\bsurge protect(?:ion|ed)\b/i)}
    if(type==="Scales"||type==="TV stands")m("Maximum load",/\b(?:max(?:imum)? (?:load|capacity)|weighing capacity)\s*:?\s*(\d+(?:\.\d+)?)\s*kg\b/gi,formatUnit("kg"));
    if(type==="Ironing boards")m("Board size",/\b(\d+)\s*[x×]\s*(\d+)\s*cm\b/gi,x=>x[1]+" × "+x[2]+" cm");
    if(type==="Water purifiers"){m("Filtration type",/\b(?:reverse osmosis|ro purifier|gravity purifier)\b/gi,x=>x[0]);m("Filter stages",/\b(\d+)\s*[- ]?stage filtration\b/gi,x=>x[1])}
    if(type==="Bins")m("Lid type",/\bsoft close lid\b/gi,x=>x[0]);
    if(type==="Printers"){m("Print technology",/\b(?:inkjet|laser|dot matrix)\b/gi,x=>x[0]);yes("Duplex printing",/\b(?:automatic duplex|duplex printing)\b/i);m("Paper size",/\b(?:A3|A4|A2|A5)\b/g,x=>x[0]);}
    if(type==="Projectors"){m("Brightness",/\b([\d,]+)\s*(?:ansi )?lumens\b/gi,formatUnit("lm"));m("Resolution",/\b(?:WXGA|WUXGA|XGA|SVGA|Full HD|4K)\b/gi,x=>x[0]);m("Projection technology",/\b(?:3LCD|DLP|LCoS)\b/gi,x=>x[0]);}
    if(type==="Cookware"){m("Material",/\b(?:stainless steel|cast iron|aluminium|aluminum)\b/gi,x=>x[0]);yes("Lid",/\bwith lid\b/i);}
    m("Noise level",/\b(\d{2,3})\s*dba?\b/gi,formatUnit("dB"));
    m("Cord length",/\b(\d+(?:\.\d+)?)\s*m\s*(?:power )?(?:cord|cable)\b/gi,formatUnit("m"));
    m("Maximum current",/\b(\d+)\s*(?:amps?|a)\b/gi,formatUnit("A"));
    return map;
  }
  const api={extract,canonical,clean};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.Store254ComparisonSpecifications=api;
})(typeof window!=="undefined"?window:globalThis);
