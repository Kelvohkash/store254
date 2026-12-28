/** Public reviews are loaded independently of seller offers and crawler metadata. */
export function comparisonReviewSection(productId: string) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(productId)) return "";
  return `<section id="product-reviews" class="cmp-card comparison-reviews" data-product-id="${productId}" aria-labelledby="product-reviews-heading">
  <h2 id="product-reviews-heading">Customer reviews</h2>
  <p id="product-review-summary" role="status" aria-live="polite">Loading reviews…</p>
  <div id="product-review-list"></div>
  <div class="review-pagination"><button type="button" class="cmp-btn cmp-btn-secondary" id="product-review-prev" hidden>Previous</button><button type="button" class="cmp-btn cmp-btn-secondary" id="product-review-next" hidden>Next</button></div>
  <details class="cmp-submission">
    <summary>Write a review</summary>
    <p>Share your experience with this product. Reviews are moderated; purchases are not verified by Store254.</p>
    <form id="product-review-form">
      <label>Rating <select name="rating" required><option value="">Choose a rating</option><option value="5">5 stars – Excellent</option><option value="4">4 stars – Good</option><option value="3">3 stars – Average</option><option value="2">2 stars – Fair</option><option value="1">1 star – Poor</option></select></label>
      <label>Display name <input name="name" minlength="2" maxlength="60" required autocomplete="nickname"></label>
      <label>Email (private) <input name="email" type="email" maxlength="254" required autocomplete="email"></label>
      <p>Email is used only to prevent duplicate reviews. Only your display name, rating and review will appear publicly if approved.</p>
      <label>Review <textarea name="body" minlength="10" maxlength="1000" rows="4" required placeholder="What did you like or dislike? Do not include private information."></textarea></label>
      <button type="submit" class="cmp-btn cmp-btn-primary">Submit review</button>
      <p id="product-review-result" role="status" aria-live="polite"></p>
    </form>
  </details>
</section>`;
}
