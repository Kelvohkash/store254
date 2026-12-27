import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

const source = readFileSync(new URL("../scripts/admin/comparisons-admin.js", import.meta.url), "utf8");
const queueCode = source.slice(source.indexOf("  function updateSubmissionCount("), source.indexOf("  function loadComparisonAdmin("));
const offer = {sellerName:"Fixture retailer", price:1000, condition:"NEW", delivery:"YES", offerType:"ONLINE", productUrl:"https://example.test/product"};

function fixture() {
  let rows = Array.from({length:365}, (_,i)=>({id:`s${i}`, productId:`p${i}`, productTitle:`Fixture ${i}`,
    offerData: i === 364 ? "bad json" : JSON.stringify(offer), contactEmail:"fixture@example.test"}));
  const products = Array.from({length:1245}, (_,i)=>({id:`p${i}`,status:i===3?"DRAFT":"PUBLISHED",offers:[]}));
  const serverProducts = structuredClone(products);
  const calls = [], toasts = [];
  const staleReviewedProducts = new Set();
  const summary = {textContent:""};
  const cards = new Map();
  const refreshButton = {disabled:false};
  let handler, failTarget = false, renders = 0, html = "";
  const container = {
    addEventListener(name, fn) { assert.equal(name,"click"); handler=fn; },
    set textContent(value) { html=value; cards.clear(); },
    get textContent() {return html;},
    set innerHTML(value) {
      html=value; cards.clear();
      for (const match of value.matchAll(/data-submission-id="([^"]+)" data-submission-product="([^"]+)"/g)) {
        const [,id,productId]=match;
        const buttons=["APPROVE","REJECT"].map(decision=>({dataset:{reviewId:id,decision},disabled:false,closest:()=>card}));
        const card={dataset:{submissionId:id,submissionProduct:productId},querySelectorAll:()=>buttons,remove:()=>cards.delete(id)};
        cards.set(id,card);
      }
    },
    get innerHTML() {return html;},
    querySelectorAll:()=>[...cards.values()],
    querySelector:()=>summary
  };
  const context = vm.createContext({
    products, staleReviewedProducts, reviewingSubmission:false, loadingComparisonAdmin:null, editorKey:null,
    comparisonBase:"#product-comparisons", window:{location:{hash:"#product-comparisons/submissions"}},
    input:id=>id==="comparison-submissions-list"?container:refreshButton,
    escapeHtml:String, safeHttpUrl:value=>value, money:String, renderProducts:()=>{renders++;},applyComparisonRoute:()=>{},
    showAdminToast:(...args)=>toasts.push(args),
    platformApiFetch:async(path,options={})=>{
      calls.push([path,options.method||"GET"]);
      if(path==="/comparison-submissions") return {ok:true,data:{data:structuredClone(rows)}};
      if(path.startsWith("/comparisons?productId=")) {
        const id=decodeURIComponent(path.split("=")[1]);
        return failTarget?{ok:false,data:{}}:{ok:true,data:{data:structuredClone(serverProducts.filter(x=>x.id===id))}};
      }
      const id=path.split("/")[2];
      const row=rows.find(x=>x.id===id);
      const decision=JSON.parse(options.body).decision;
      if(id==="s2"){ rows=rows.filter(x=>x.id!==id); return {ok:false,status:409,data:{error:{message:"Already reviewed."}}};}
      if(id==="s3"){return {ok:false,status:409,data:{error:{message:"Draft."}}};}
      if(!row)return {ok:false,status:404,data:{}};
      rows=rows.filter(x=>x.id!==id);
      if(decision==="APPROVE") serverProducts.find(p=>p.id===row.productId).offers.push(offer);
      return {ok:true,data:{success:true}};
    }
  });
  vm.runInContext(queueCode,context);
  async function click(id,decision) {
    const button=cards.get(id).querySelectorAll().find(b=>b.dataset.decision===decision);
    return handler({target:{closest:()=>button},currentTarget:container});
  }
  return { context, products, cards, summary, calls, toasts, click, container, staleReviewedProducts,
    setFailTarget:()=>{failTarget=true;},getRenders:()=>renders, setRows:list=>{rows=list;},refreshButton};
}

test("reviewing 365 submissions only refreshes the affected product; rejection makes no catalogue read", async()=>{
  const f=fixture();
  await vm.runInContext("loadComparisonSubmissions()",f.context);
  assert.equal(f.summary.textContent,"365 prices awaiting review.");
  assert.match(f.container.innerHTML,/Submission data is incomplete/);
  f.calls.length=0;
  await f.click("s0","APPROVE");
  assert.deepEqual(f.calls,[["/comparison-submissions/s0/review","POST"],["/comparisons?productId=p0","GET"]]);
  assert.equal(f.products[0].offers.length,1);
  assert.equal(f.products.length,1245);
  assert.equal(f.summary.textContent,"364 prices awaiting review.");
  assert.equal(f.cards.has("s0"),false);
  f.calls.length=0;
  await f.click("s1","REJECT");
  assert.deepEqual(f.calls,[["/comparison-submissions/s1/review","POST"]]);
  assert.equal(f.summary.textContent,"363 prices awaiting review.");
  assert.equal(f.getRenders(),1);
  assert.equal(f.refreshButton.disabled,false);
});

test("conflict refreshes queue without claiming approval and leaves unpublished product pending", async()=>{
  const f=fixture();
  await vm.runInContext("loadComparisonSubmissions()",f.context);
  f.calls.length=0;
  await f.click("s2","APPROVE");
  assert.deepEqual(f.calls,[["/comparison-submissions/s2/review","POST"],["/comparisons?productId=p2","GET"],["/comparison-submissions","GET"]]);
  assert.equal(f.cards.has("s2"),false);
  assert.deepEqual(f.toasts.at(-1),["Already reviewed.",true]);
  await f.click("s3","APPROVE");
  assert.equal(f.cards.has("s3"),true);
  assert.deepEqual(f.toasts.at(-1),["Draft.",true]);
  assert.equal(f.products[3].status,"DRAFT");
  assert.equal(f.products[3].offers.length,0);
});

test("approved row removed even when product refresh fails; stale editor guarded and last rejection clears count", async()=>{
  const f=fixture();
  await vm.runInContext("loadComparisonSubmissions()",f.context);
  f.setFailTarget();
  await f.click("s4","APPROVE");
  assert.equal(f.cards.has("s4"),false);
  assert.equal(f.staleReviewedProducts.has("p4"),true);
  assert.match(f.toasts.at(-1)[0],/Refresh the catalog before editing/);
  assert.match(source,/staleReviewedProducts.has\(id\)/);
  assert.match(source,/staleReviewedProducts.clear\(\)/);
  f.setRows([{id:"last",productId:"p0",productTitle:"Final",offerData:JSON.stringify(offer)}]);
  await vm.runInContext("loadComparisonSubmissions()",f.context);
  assert.equal(f.summary.textContent,"1 price awaiting review.");
  await f.click("last","REJECT");
  assert.equal(f.cards.size,0);
  assert.equal(f.summary.textContent,"No prices awaiting review.");
});
