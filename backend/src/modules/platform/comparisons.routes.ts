import { Hono, type Context } from "hono";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { AppEnv } from "../../types/context";
import { createDb } from "../../db";
import { comparisonCategories, comparisonOffers, comparisonProducts } from "../../db/schema/price-comparisons";
import { AppError } from "../../security/error-handler";

export const comparisonsRouter = new Hono<AppEnv>();

async function readProduct(c: Context<AppEnv>, slug: string) {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const db = createDb(c.env.DB);
  const [product] = await db.select().from(comparisonProducts)
    .where(and(eq(comparisonProducts.status, "PUBLISHED"), eq(comparisonProducts.slug, slug))).limit(1);
  if (!product) return null;
  const offers = await db.select().from(comparisonOffers).where(eq(comparisonOffers.productId, product.id))
    .orderBy(asc(comparisonOffers.sortOrder), asc(comparisonOffers.price));
  return { ...product, offers };
}

comparisonsRouter.get("/slug/:slug", async (c) => {
  const product = await readProduct(c, c.req.param("slug"));
  if (!product) return c.json({ success: false, error: { message: "Comparison product not found." } }, 404);
  return c.json({ success: true, data: product });
});

comparisonsRouter.get("/sitemap", async (c) => {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const data = await createDb(c.env.DB).select({ slug: comparisonProducts.slug, updatedAt: comparisonProducts.updatedAt })
    .from(comparisonProducts).where(eq(comparisonProducts.status, "PUBLISHED"));
  return c.json({ success: true, data: data.filter((item) => item.slug) });
});

comparisonsRouter.get("/", async (c) => {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const db = createDb(c.env.DB);
  const products = await db.select().from(comparisonProducts)
    .where(eq(comparisonProducts.status, "PUBLISHED"))
    .orderBy(desc(comparisonProducts.isFeatured), desc(comparisonProducts.updatedAt)).limit(100);
  const categories = await db.select().from(comparisonCategories)
    .orderBy(asc(comparisonCategories.sortOrder), asc(comparisonCategories.name));
  if (!products.length) return c.json({ success: true, data: [], categories });
  const offers = await db.select().from(comparisonOffers)
    .where(inArray(comparisonOffers.productId, products.map((row) => row.id)))
    .orderBy(asc(comparisonOffers.sortOrder), asc(comparisonOffers.price));
  const offersByProduct = new Map<string, typeof offers>();
  for (const offer of offers) {
    const list = offersByProduct.get(offer.productId) || [];
    list.push(offer);
    offersByProduct.set(offer.productId, list);
  }
  return c.json({
    success: true,
    data: products.map((product) => ({ ...product, offers: offersByProduct.get(product.id) || [] })),
    categories,
  });
});
