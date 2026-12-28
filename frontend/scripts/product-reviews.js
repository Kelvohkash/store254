(() => {
  const section = document.getElementById("product-reviews");
  if (!section) return;
  const summary = document.getElementById("product-review-summary");
  const list = document.getElementById("product-review-list");
  const previous = document.getElementById("product-review-prev");
  const next = document.getElementById("product-review-next");
  const form = document.getElementById("product-review-form");
  const result = document.getElementById("product-review-result");
  const endpoint = "/api/platform/comparisons/reviews/" + encodeURIComponent(section.dataset.productId);
  let page = 1;
  function element(tag, text, className) {
    const el = document.createElement(tag);
    el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  async function load(target = page) {
    previous.disabled = next.disabled = true;
    try {
      const response = await fetch(endpoint + "?page=" + target, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error();
      const { average, count, reviews, hasMore } = payload.data;
      page = target;
      summary.textContent = count ? Number(average).toFixed(1) + " / 5 · " + count + (count === 1 ? " review" : " reviews") + " (purchase not verified)" : "No customer reviews yet.";
      list.replaceChildren(...reviews.map(review => {
        const article = document.createElement("article");
        article.className = "review-entry";
        article.append(element("strong", String(review.name)), element("span", review.rating + " / 5 stars", "review-rating"), element("p", String(review.body)));
        return article;
      }));
      previous.hidden = page === 1;
      next.hidden = !hasMore;
    } catch {
      summary.textContent = "Reviews are temporarily unavailable. Please refresh to try again.";
    } finally {
      previous.disabled = next.disabled = false;
    }
  }
  previous.addEventListener("click", () => { if (page > 1) void load(page - 1); });
  next.addEventListener("click", () => { void load(page + 1); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    result.textContent = "Submitting…";
    const data = new FormData(form);
    try {
      const response = await fetch(endpoint, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({name:data.get("name"),email:data.get("email"),rating:Number(data.get("rating")),body:data.get("body")})
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(response.status === 429 ? "Too many attempts. Try again later." : "Review could not be submitted. Check the fields and try again.");
      form.reset();
      result.textContent = "Review received. It may appear after moderation.";
    } catch (error) {
      result.textContent = error.message || "Review could not be submitted.";
    } finally { button.disabled = false; }
  });
  void load();
})();
