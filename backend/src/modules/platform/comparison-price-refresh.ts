type Dict = Record<string, unknown>;
export type RefreshStatus = "VERIFIED" | "OUT_OF_STOCK" | "UNVERIFIED" | "BLOCKED" | "UNSUPPORTED";
type Identity = { brand: string; model: string; variant?: string | null };
type Check = { status: RefreshStatus; price?: number };
type OfferRow = {
  id: string; product_id: string; price: number; product_url: string; updated_at: number;
  title: string; brand: string | null; model: string | null; variant: string | null;
};

// Explicit reviewed retail hosts only. Marketplace search pages and unknown hosts are not fetched.
const RETAIL_HOSTS = new Set([
  "overtech.co.ke", "skymall.co.ke", "kitalisuppliersltd.com", "benvicelectronics.net",
  "vitron.ke", "digitalstore.co.ke", "phonepoint.co.ke", // Shopit displays tax-exclusive and inclusive amounts; hold saved consumer prices until tax-aware parsing is supported.
  "nairobiappliances.co.ke", "jumbomart.co.ke", "urbanappliances.co.ke", "hotpoint.co.ke",
  "dinowelectronics.com", "opalnet.co.ke", "lgbypedaca.co.ke", "venstore.co.ke", "jumia.co.ke",
  "armcokenya.com",
]);
const AGENT = "Store254PriceCheck";
const USER_AGENT = AGENT + "/1.0 (+https://store254.co.ke/)";
const MAX_HTML = 1_500_000;
const MAX_BIDS_PER_TICK = 5;
const WEEK = 7 * 86400;
const object = (v: unknown): v is Dict => Boolean(v && typeof v === "object" && !Array.isArray(v));
const canonicalHost = (host: string) => host.toLowerCase().replace(/^www\./, "");
const compact = (s: unknown) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[\s_-]+/g, "");
const escapeRegex = (s:string) => s.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
const exactToken = (value: unknown, token: string) => {
  const normalized = compact(token);
  if (!/^[a-z0-9]+(?:\([a-z0-9]+\)[a-z0-9]*)*$/.test(normalized)) return false;
  const pattern = normalized.split("").map(escapeRegex).join("[\\s_-]*");
  return new RegExp("(^|[^a-z0-9])" + pattern + "(?![a-z0-9]|[-_][a-z0-9]|\\s*\\([a-z0-9]+\\))", "i").test(String(value ?? "").normalize("NFKC"));
};
export function approvedUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !RETAIL_HOSTS.has(canonicalHost(url.hostname))) return null;
    if (url.pathname === "/" || /^\/(?:slp|mlp|search|category|collections)(?:[/-]|$)/i.test(url.pathname)) return null;
    if (canonicalHost(url.hostname) === "armcokenya.com" && (!/^\/product\/[^/]+\/?$/i.test(url.pathname) || url.search)) return null;
    url.hash = "";
    return url;
  } catch { return null; }
}
// Explicit legacy titles reviewed before structured identity fields existed.
const LEGACY: Record<string, Identity> = {
  "Vitron 32 Digital TV HTC3218 Frameless": {brand:"Vitron",model:"HTC3218"},
  "itel 43-inch Full HD Smart TV (I431)": {brand:"itel",model:"I431"},
  "Hisense 43 inch A6N 4K UHD Smart TV (43A6N)": {brand:"Hisense",model:"43A6N"},
  "LG 43 inch Full HD Smart LED TV (43LM6370PVA)": {brand:"LG",model:"43LM6370PVA"},
};
export function refreshIdentity(row: Pick<OfferRow,"title"|"brand"|"model"|"variant">): Identity | null {
  if (row.brand && row.model && /[0-9]/.test(row.model)) return {brand:row.brand,model:row.model,variant:row.variant};
  return LEGACY[row.title] || null;
}
const types = (node: Dict) => (Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]]).map(v=>String(v).split("/").pop());
const asList = (v: unknown) => Array.isArray(v) ? v : v ? [v] : [];
function matchesProduct(node: Dict, identity: Identity): boolean {
  const name = String(node.name || "");
  if (!exactToken(name, identity.model)) return false;
  const brand = object(node.brand) ? node.brand.name : node.brand;
  if (brand && compact(brand) !== compact(identity.brand)) return false;
  if (!brand && !exactToken(name, identity.brand)) return false;
  const explicit = [node.mpn, typeof node.model === "string" ? node.model : null].filter(Boolean);
  if (explicit.some(v=>compact(v)!==compact(identity.model))) return false;
  if (identity.variant && !exactToken(name,identity.variant)) return false;
  return true;
}
function validPrice(v: unknown): number | null {
  if (typeof v === "string" && !/^\d+(?:\.0{1,2})?$/.test(v.trim())) return null;
  if (typeof v !== "string" && typeof v !== "number") return null;
  const price = Number(v);
  return Number.isSafeInteger(price) && price > 0 && price <= 100_000_000 ? price : null;
}
export function parseSellerPrice(html: string, identity: Identity, source?: URL): Check {
  const products: Dict[] = [];
  const add = (value: unknown, depth = 0) => {
    if (depth>8 || products.length>=20) return;
    if (Array.isArray(value)) { for (const entry of value.slice(0,100)) add(entry, depth+1); return; }
    if (!object(value)) return;
    if (types(value).includes("Product")) products.push(value);
    if (value["@graph"]) add(value["@graph"],depth+1);
    if (value.mainEntity) add(value.mainEntity,depth+1);
  };
  // Parse bounded JSON-LD only; never use arbitrary amounts scraped from page text.
  const scripts = /<script\b([^>]{0,2000})>([\s\S]*?)<\/script\s*>/gi;
  let count=0;
  for (const script of html.matchAll(scripts)) {
    if (!/\btype\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json)(?:\s|$)/i.test(script[1])) continue;
    if (++count>30 || script[2].length>250_000) continue;
    try { add(JSON.parse(script[2])); } catch { }
  }
  if (products.length !== 1 || !matchesProduct(products[0], identity)) return {status:"UNVERIFIED"};
  const product=products[0];
  // Armco publishes a product model in both its name and category-prefixed SKU.
  // Require both and the same canonical direct product URL to avoid variant mismatches.
  if(source && canonicalHost(source.hostname)==="armcokenya.com"){
    const sku=String(product.sku || "").replace(/^[a-z]{3}-/i,"");
    if(compact(identity.brand)!=="armco" || compact(sku)!==compact(identity.model)) return {status:"UNVERIFIED"};
    try { if(new URL(String(product.url)).href!==source.href) return {status:"UNVERIFIED"}; }
    catch { return {status:"UNVERIFIED"}; }
  }
  const offers = asList(product.offers);
  if (offers.length !== 1 || !object(offers[0]) || !types(offers[0]).includes("Offer")) return {status:"UNVERIFIED"};
  const offer = offers[0];
  if(source && canonicalHost(source.hostname)==="armcokenya.com"){
    try { if(new URL(String(offer.url)).href!==source.href) return {status:"UNVERIFIED"}; }
    catch { return {status:"UNVERIFIED"}; }
    // The payable Offer price is authoritative, not the separately listed original price.
    if(!object(offer.seller) || compact(offer.seller.name)!=="armcokenya") return {status:"UNVERIFIED"};
  }
  const availability = String(offer.availability || "").split("/").pop();
  if (["OutOfStock","SoldOut","Discontinued"].includes(availability || "")) return {status:"OUT_OF_STOCK"};
  if (availability !== "InStock" || String(offer.priceCurrency || "").toUpperCase() !== "KES") return {status:"UNVERIFIED"};
  const price = validPrice(offer.price);
  return price === null ? {status:"UNVERIFIED"} : {status:"VERIFIED",price};
}

// Respect robots restrictions. Specific crawler directives override wildcard groups.
export function robotsAllows(text: string, path: string): boolean {
  const groups: {agents:string[];rules:{allow:boolean;pattern:string}[]}[] = [];
  let group: typeof groups[number] | undefined;
  for (const row of text.split(/\r?\n/)) {
    const match = row.replace(/#.*$/,"").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
    if (!match) continue;
    const key=match[1].toLowerCase(), value=match[2];
    if (key==="user-agent") {
      if (!group || group.rules.length) { group={agents:[],rules:[]};groups.push(group); }
      if(value)group.agents.push(value.toLowerCase());
    } else if (group && (key==="allow" || key==="disallow")) {
      group.rules.push({allow:key==="allow",pattern:value});
    }
  }
  const specific=groups.filter(g=>g.agents.some(a=>a!=="*"&&AGENT.toLowerCase().includes(a)));
  const chosen=specific.length?specific:groups.filter(g=>g.agents.includes("*"));
  let best=-1,allow=true;
  for (const rule of chosen.flatMap(g=>g.rules)) {
    if (!rule.pattern) continue;
    if(rule.pattern.length>512 || rule.pattern.split("*").length>9)return false;
    const anchored=rule.pattern.endsWith("$"), prefix=anchored?rule.pattern.slice(0,-1):rule.pattern;
    const regex=new RegExp("^"+prefix.split("*").map(escapeRegex).join(".*")+(anchored?"$":""));
    if (!regex.test(path)) continue;
    const score=prefix.split("*").join("").length;
    if(score>best || (score===best&&rule.allow)){best=score;allow=rule.allow;}
  }
  return allow;
}
type Fetcher = typeof fetch;
async function boundedText(response: Response, limit: number): Promise<string> {
  if (!response.body || Number(response.headers.get("content-length"))>limit) throw Error("Response too large");
  const reader=response.body.getReader();const decoder=new TextDecoder();let size=0,result="";
  try {
    while(true){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>limit)throw Error("Response too large");result+=decoder.decode(item.value,{stream:true});}
    return result+decoder.decode();
  } finally { await reader.cancel().catch(()=>{}); }
}
async function request(url:URL, fetcher:Fetcher, maxBytes:number, accept:string):Promise<{status:number;body:string;redirect:string|null;type:string}> {
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),7000);
  try {
    const response=await fetcher(url.toString(),{redirect:"manual",signal:controller.signal,headers:{"User-Agent":USER_AGENT,Accept:accept}});
    const type=response.headers.get("content-type")||"";
    if(!response.ok){await response.body?.cancel().catch(()=>{});return {status:response.status,body:"",redirect:response.headers.get("location"),type};}
    if(accept==="text/html"&&!type.toLowerCase().includes("text/html")) {await response.body?.cancel().catch(()=>{});return {status:415,body:"",redirect:null,type};}
    return {status:response.status,body:await boundedText(response,maxBytes),redirect:null,type};
  } finally {clearTimeout(timer);}
}
export async function checkSellerLink(raw:string, identity:Identity, fetcher:Fetcher=fetch, robotCache=new Map<string,string|null>()):Promise<Check> {
  let url=approvedUrl(raw);
  if(!url)return {status:"UNSUPPORTED"};
  const host=canonicalHost(url.hostname);
  try {
    for(let hop=0;hop<=2;hop++){
      const origin=url.origin;
      if(!robotCache.has(origin)){
        const robots=await request(new URL("/robots.txt",origin),fetcher,128_000,"text/plain");
        robotCache.set(origin,robots.status===404||robots.status===410?"":robots.status===200&&robots.type.toLowerCase().includes("text/plain")?robots.body:null);
      }
      const rules=robotCache.get(origin);
      if(rules==null||!robotsAllows(rules,url.pathname+url.search))return {status:"BLOCKED"};
      const response=await request(url,fetcher,MAX_HTML,"text/html");
      if(response.status>=300&&response.status<400&&response.redirect){
        const next=approvedUrl(new URL(response.redirect,url).toString());
        if(!next||canonicalHost(next.hostname)!==host)return {status:"BLOCKED"};
        url=next;continue;
      }
      if(response.status===403||response.status===429){robotCache.set(origin,null);return {status:"BLOCKED"};}
      if(response.status!==200)return {status:"UNVERIFIED"};
      return parseSellerPrice(response.body,identity,url);
    }
  } catch { return {status:"UNVERIFIED"}; }
  return {status:"UNVERIFIED"};
}
// Drive the queue from an indexed due-time range, not a join followed by a full
// catalogue sort. Unsupported URLs are classified locally without network access;
// revisiting those rows weekly lets newly approved hosts/identities recover.
export const DUE_SELLER_PRICE_QUERY = `SELECT o.id,o.product_id,o.price,o.product_url,o.updated_at,p.title,p.brand,p.model,p.variant
    FROM comparison_offers o INDEXED BY comparison_offers_price_refresh_due_idx
    CROSS JOIN comparison_products p ON p.id=o.product_id
    WHERE p.status='PUBLISHED' AND o.product_url IS NOT NULL AND trim(o.product_url)<>''
      AND coalesce(o.price_refresh_attempted_at,0)<=?
    ORDER BY coalesce(o.price_refresh_attempted_at,0) ASC,o.id ASC LIMIT ?`;
const SAME_OFFER = `id=? AND product_id=? AND product_url=? AND price=? AND updated_at=?
    AND EXISTS(SELECT 1 FROM comparison_products p WHERE p.id=comparison_offers.product_id AND p.status='PUBLISHED' AND p.title=? AND p.brand IS ? AND p.model IS ? AND p.variant IS ?)`;

// The cron drains small batches through the week, but every link can be
// attempted at most once in a rolling seven-day period (even if it failed).
export async function refreshPublishedSellerPrices(db:D1Database, nowDate=new Date(), fetcher:Fetcher=fetch) {
  const now=Math.floor(nowDate.getTime()/1000);
  const cutoff=now-WEEK;
  const {results}=await db.prepare(DUE_SELLER_PRICE_QUERY).bind(cutoff,MAX_BIDS_PER_TICK).all<OfferRow>();
  const robots=new Map<string,string|null>();const totals:Record<string,number>={};
  for(const row of results){
    const sameOffer=[row.id,row.product_id,row.product_url,row.price,row.updated_at,row.title,row.brand,row.model,row.variant] as const;
    // Reserve the attempt before making a network request. Overlapping ticks
    // cannot check the same link twice, and a terminated worker cannot cause a
    // retry storm. Only a verified response advances price_checked_at.
    const claim=await db.prepare(`UPDATE comparison_offers SET price_refresh_attempted_at=?
      WHERE ${SAME_OFFER} AND coalesce(price_refresh_attempted_at,0)<=?`)
      .bind(now,...sameOffer,cutoff).run();
    if(!claim.meta.changes)continue;
    const identity=refreshIdentity(row);
    const check:Check=identity?await checkSellerLink(row.product_url,identity,fetcher,robots):{status:"UNSUPPORTED"};
    const verified=check.status==="VERIFIED"&&check.price!==undefined, price=verified?check.price!:row.price;
    const changed=verified&&price!==row.price;
    const result=await db.prepare(`UPDATE comparison_offers SET
      price=?,
      original_price=CASE WHEN ? THEN NULL ELSE original_price END,
      original_price_checked_on=CASE WHEN ? THEN NULL ELSE original_price_checked_on END,
      price_checked_at=CASE WHEN ? THEN ? ELSE price_checked_at END,
      price_refresh_status=CASE WHEN price_refresh_status='OUT_OF_STOCK' AND ? NOT IN ('VERIFIED','OUT_OF_STOCK') THEN price_refresh_status ELSE ? END,
      updated_at=CASE WHEN ? THEN ? ELSE updated_at END
      WHERE ${SAME_OFFER} AND price_refresh_attempted_at=?`)
      .bind(price,Number(changed),Number(changed),Number(verified),now,check.status,check.status,Number(changed),now,...sameOffer,now).run();
    if(result.meta.changes)totals[check.status]=(totals[check.status]||0)+1;
    if(changed&&result.meta.changes)totals.changed=(totals.changed||0)+1;
  }
  console.log("Store254 seller price refresh",JSON.stringify({processed:results.length,...totals}));
  return totals;
}
