import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../scripts/product-reviews.js",import.meta.url),"utf8");
test("review widget shows empty state, handles submission, and displays review text safely", async()=>{
  const elements=new Map();
  function element(tag){
    return {tag,children:[],handlers:{},textContent:"",dataset:{},addEventListener(event,fn){this.handlers[event]=fn;},append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;}};
  }
  const document={getElementById(id){if(!elements.has(id)) elements.set(id,element(id));return elements.get(id);},createElement:element};
  const section=document.getElementById("product-reviews");
  section.dataset.productId="product1";
  const form=document.getElementById("product-review-form"), submit=element("button");
  form.querySelector=()=>submit;form.reset=()=>{form.resetCalled=true;};
  let data={count:0,average:null,reviews:[],hasMore:false}; const requests=[];
  const context={document,encodeURIComponent,FormData:class{get(key){return {name:"Customer",email:"private@example.test",rating:"4",body:"Useful TV experience"}[key];}},fetch:async(path,options)=>{
    requests.push([path,options]);
    return {ok:true,json:async()=>({success:true,data})};
  }};
  vm.runInNewContext(source,context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(document.getElementById("product-review-summary").textContent,"No customer reviews yet.");
  await form.handlers.submit({preventDefault(){}});
  assert.equal(form.resetCalled,true);
  assert.deepEqual(JSON.parse(requests[1][1].body),{name:"Customer",email:"private@example.test",rating:4,body:"Useful TV experience"});
  assert.match(document.getElementById("product-review-result").textContent,/after moderation/);
  data={count:21,average:4,reviews:[{name:"<script>alert(1)</script>",rating:4,body:"<img onerror=alert(1)>"}],hasMore:true};
  await document.getElementById("product-review-next").handlers.click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(document.getElementById("product-review-summary").textContent,/4.0 \/ 5 · 21 reviews/);
  assert.equal(document.getElementById("product-review-list").children[0].children[2].textContent,"<img onerror=alert(1)>");
  assert.equal(requests[2][0],"/api/platform/comparisons/reviews/product1?page=2");
});
