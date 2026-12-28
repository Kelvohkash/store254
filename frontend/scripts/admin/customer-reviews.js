(() => {
  const list = document.getElementById("customer-review-list");
  if (!list) return;
  const status = document.getElementById("customer-review-status");
  const refresh = document.getElementById("customer-review-refresh");
  const prev = document.getElementById("customer-review-prev");
  const next = document.getElementById("customer-review-next");
  let page = 1, busy = false;
  function make(tag, text) { const el=document.createElement(tag); el.textContent=text; return el; }
  async function load(target=page) {
    if (busy) return;
    busy=true;
    refresh.disabled=status.disabled=prev.disabled=next.disabled=true;
    list.textContent="Loading reviews…";
    try {
      const result=await platformApiFetch("/comparison-reviews?status="+encodeURIComponent(status.value)+"&page="+target);
      if(!result.ok||!result.data.success) throw new Error("Could not load reviews.");
      const {reviews,hasMore}=result.data.data;
      page=target;
      list.replaceChildren(...reviews.map(render));
      if(!reviews.length) list.textContent="No reviews in this list.";
      prev.hidden=page===1;
      next.hidden=!hasMore;
    } catch { list.textContent="Could not load reviews. Try again."; }
    finally {busy=false;refresh.disabled=status.disabled=prev.disabled=next.disabled=false;}
  }
  function render(review) {
    const row=document.createElement("article");
    row.className="comparison-section-card";
    row.append(make("strong",review.productTitle),make("p",review.name+" · "+review.rating+"/5 stars · "+review.status));
    const text=make("p",review.body);text.style.whiteSpace="pre-wrap";text.style.overflowWrap="anywhere";row.append(text);
    const actions=document.createElement("div");
    const buttons=[];
    function add(label,decision) {
      const button=make("button",label);button.type="button";button.className="modal-btn secondary";buttons.push(button);actions.append(button);
      button.addEventListener("click",async ()=>{
        buttons.forEach(b=>b.disabled=true);
        try {
          const result=await platformApiFetch("/comparison-reviews/"+encodeURIComponent(review.id)+"/review",{method:"POST",body:JSON.stringify({decision})});
          if(!result.ok||!result.data.success) throw new Error();
          row.remove();showAdminToast(decision==="APPROVE"?"Review approved.":"Review removed.");
          if(!list.children.length) await load(Math.max(1,page-1));
        } catch {showAdminToast("Could not update review. Refresh and try again.",true);buttons.forEach(b=>b.disabled=false);}
      });
    }
    if(review.status==="PENDING"&&review.productStatus==="PUBLISHED") add("Approve","APPROVE");
    if(review.status==="PENDING") add("Reject","REJECT");
    if(review.status==="APPROVED") add("Remove","REJECT");
    row.append(actions);return row;
  }
  refresh.addEventListener("click",()=>void load(1));
  status.addEventListener("change",()=>void load(1));
  prev.addEventListener("click",()=>void load(page-1));
  next.addEventListener("click",()=>void load(page+1));
})();
