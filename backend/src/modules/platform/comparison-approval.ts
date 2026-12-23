import type { z } from "zod";
import type { comparisonOfferSchema } from "./comparison-offer.schema";

export async function approveComparisonOffer(
  db: D1Database,
  submissionId: string,
  productId: string,
  offer: z.infer<typeof comparisonOfferSchema>,
  now: Date
): Promise<boolean> {
  const offerId = "submission-" + submissionId;
  const timestamp = Math.floor(now.getTime() / 1000);
  const results = await db.batch([
    db.prepare(`INSERT INTO comparison_offers
      (id, product_id, seller_name, price, original_price, original_price_checked_on, offer_type, coverage, county_id, county_name,
       delivery, condition, location_id, location_name, product_url, address, contact_phone, sort_order, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?
      WHERE EXISTS (SELECT 1 FROM comparison_submissions WHERE id = ? AND status = 'PENDING')
        AND EXISTS (SELECT 1 FROM comparison_products WHERE id = ? AND status = 'PUBLISHED')`).bind(
      offerId, productId, offer.sellerName, offer.price, offer.originalPrice ?? null, offer.originalPriceCheckedOn ?? null, offer.offerType,
      offer.coverage || "GLOBAL", offer.countyId || null, offer.countyName || null,
      offer.delivery, offer.condition, offer.locationId || null, offer.locationName || null, offer.productUrl || null,
      offer.address || null, offer.contactPhone || null, timestamp, timestamp, submissionId, productId
    ),
    db.prepare(`UPDATE comparison_submissions SET status = 'APPROVED', reviewed_at = ?
      WHERE id = ? AND status = 'PENDING' AND EXISTS (SELECT 1 FROM comparison_offers WHERE id = ?)`)
      .bind(timestamp, submissionId, offerId),
  ]);
  return results[0].meta.changes > 0;
}
