(function(g){
 const groups={COUNTY:"Counties",CONSTITUENCY:"Constituencies",WARD:"Wards",TOWN:"Towns & centres",ESTATE:"Towns & centres",SHOPPING_CENTRE:"Towns & centres",TRADING_CENTRE:"Towns & centres",CUSTOM:"Towns & centres"};
 const labels={COUNTY:"County",CONSTITUENCY:"Constituency",WARD:"Ward",TOWN:"Town",ESTATE:"Estate",SHOPPING_CENTRE:"Shopping centre",TRADING_CENTRE:"Trading centre",CUSTOM:"Mapped centre"};
 function label(item){return item.name+(item.type==="COUNTY"?" County":item.type==="WARD"&&!/\bward$/i.test(item.name)?" Ward":"");}
 function context(item){
  const parts=item.type==="WARD"?[]:[labels[item.type]||"Centre"];
  if(item.type==="COUNTY")return "";
  if(item.wardName&&item.type!=="WARD")parts.push(item.wardName+" Ward");
  if(item.constituencyName&&item.type!=="CONSTITUENCY")parts.push(item.constituencyName);
  if(item.countyName)parts.push(item.countyName+" County");
  return parts.join(" | ");
 }
 function create({input,list,status,onSelect,onEdit}){
  let rows=[],active=-1,seq=0,timer;
  function say(message,problem=false){status.textContent=message;status.setAttribute("data-state",problem?"problem":"normal");}
  function close(){list.hidden=true;input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant");active=-1;}
  function open(){list.hidden=false;input.setAttribute("aria-expanded","true");}
  function move(index){if(!rows.length)return;active=Number(index);for(let i=0;i<rows.length;i++){rows[i].element.setAttribute("aria-selected",String(i===active));}const chosen=rows[active];if(!chosen)return;input.setAttribute("aria-activedescendant",chosen.element.id);chosen.element.scrollIntoView?.({block:"nearest"});}
  function choose(item){seq++;clearTimeout(timer);input.value=label(item);close();say("Selected "+label(item)+(context(item)?". "+context(item):""));onSelect(item);}
  function render(results){
   rows=[];list.replaceChildren();let last="";
   for(const item of results){
    const group=groups[item.type]||"Other";
    if(last!==group){const h=document.createElement("div");h.className="location-group";h.setAttribute("role","presentation");h.textContent=group;list.append(h);last=group;}
    const option=document.createElement("div");option.id=input.id+"-option-"+rows.length;option.className="location-option";option.setAttribute("role","option");option.setAttribute("aria-selected","false");
    const name=document.createElement("strong");name.textContent=label(item);const subtitle=document.createElement("small");subtitle.textContent=context(item);option.append(name);if(subtitle.textContent)option.append(subtitle);
    option.addEventListener("pointerdown",e=>e.preventDefault());option.addEventListener("click",()=>choose(item));list.append(option);rows.push({element:option,item});
   }
   if(rows.length){open();move(0);say(rows.length+" location matches. Use arrow keys or tap a location.");}
   else{close();say("No locations found. Try another name.",true);}
  }
  async function lookup(value,request){try{const response=await fetch("/api/platform/locations/search?q="+encodeURIComponent(value)),d=await response.json();if(request!==seq)return;if(!response.ok||!Array.isArray(d.results))throw Error();render(d.results);}catch{if(request===seq){close();say("Could not search locations. Try again.",true);}}}
  input.addEventListener("input",()=>{const q=input.value.trim();const request=++seq;clearTimeout(timer);close();rows=[];list.replaceChildren();onEdit?.();if(q.length<2){say("Type at least 2 characters.");return;}say("Searching locations...");timer=setTimeout(()=>void lookup(q,request),180);});
  input.addEventListener("keydown",e=>{
   if(e.key==="Escape"){e.preventDefault();seq++;clearTimeout(timer);close();return;}
   if(!rows.length||list.hidden){if(e.key==="Enter")e.preventDefault();return;}
   if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();move((active+(e.key==="ArrowDown"?1:-1)+rows.length)%rows.length);}
   else if(e.key==="Enter"){e.preventDefault();e.stopPropagation?.();if(active>=0)choose(rows[active].item);}
   else if(e.key==="Tab")close();
  });
  input.addEventListener("blur",()=>{seq++;clearTimeout(timer);close()});
  return {set(item){seq++;clearTimeout(timer);input.value=item?label(item):"";say("");close();},focus(){input.focus?.();},clear(){seq++;clearTimeout(timer);rows=[];input.value="";list.replaceChildren();say("");close();}};
 }
 g.Store254LocationSearch={create,label,context};
})(globalThis);
