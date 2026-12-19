import { Hono } from "hono";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { AppEnv } from "../../types/context";
import { createDb } from "../../db";
import { comparisonOffers, comparisonProducts } from "../../db/schema/price-comparisons";
import { AppError } from "../../security/error-handler";

export const comparisonsRouter = new Hono<AppEnv>();

comparisonsRouter.get("/", async (c) => {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const db = createDb(c.env.DB);
  const rows = await db
    .select()
    .from(comparisonProducts)
    .where(and(eq(comparisonProducts.status, "PUBLISHED"), eq(comparisonProducts.isFeatured, true)))
    .orderBy(desc(comparisonProducts.updatedAt))
    .limit(12);

  const featured = rows;
  if (featured.length === 0) return c.json({ success: true, data: [] });

  const offers = await db
    .select()
    .from(comparisonOffers)
    .where(inArray(comparisonOffers.productId, featured.map((row) => row.id)))
    .orderBy(asc(comparisonOffers.sortOrder), asc(comparisonOffers.price));
  const offersByProduct = new Map<string, typeof offers>();
  for (const offer of offers) {
    const list = offersByProduct.get(offer.productId) || [];
    list.push(offer);
    offersByProduct.set(offer.productId, list);
  }

  return c.json({
    success: true,
    data: featured.map((product) => ({ ...product, offers: offersByProduct.get(product.id) || [] })),
  });
});
