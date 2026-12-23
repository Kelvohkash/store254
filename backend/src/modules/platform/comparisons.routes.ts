import { Hono, type Context } from "hono";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { AppEnv } from "../../types/context";
import { createDb } from "../../db";
import { comparisonCategories, comparisonOffers, comparisonProducts, comparisonSubmissions } from "../../db/schema/price-comparisons";
import { kenyaLocations, kenyaConstituencies } from "../../db/schema/kenya-locations";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { generateUUID } from "../../security/crypto";
import { getStaticCountyById } from "./kenya-static-data";
import { comparisonOfferSchema } from "./comparison-offer.schema";
import { AppError } from "../../security/error-handler";
import { comparisonProductRequestsRouter } from "./comparison-product-requests.routes";

export const comparisonsRouter = new Hono<AppEnv>();
comparisonsRouter.route("/product-requests", comparisonProductRequestsRouter);

async function readLocatedOffers(db: ReturnType<typeof createDb>, productIds: string[]) {
  // D1 caps bound parameters at 100. Both paged and legacy reads stay below it.
  const chunks: string[][] = [];
  for (let offset = 0; offset < productIds.length; offset += 50) chunks.push(productIds.slice(offset, offset + 50));
  const result = await Promise.all(chunks.map(ids => db.select({ offer: comparisonOffers, constituencyName: kenyaConstituencies.name, constituencyId: kenyaLocations.constituencyId, placeCountyId: kenyaLocations.countyId, placeName: kenyaLocations.name, areaLatitude: kenyaLocations.latitude, areaLongitude: kenyaLocations.longitude, areaSource: kenyaLocations.source })
    .from(comparisonOffers)
    .leftJoin(kenyaLocations, eq(comparisonOffers.locationId, kenyaLocations.id))
    .leftJoin(kenyaConstituencies, eq(kenyaLocations.constituencyId, kenyaConstituencies.id))
    .where(inArray(comparisonOffers.productId, ids))
    .orderBy(asc(comparisonOffers.sortOrder), asc(comparisonOffers.price))));
  return result.flat().map(({ offer, constituencyName, constituencyId, placeCountyId, placeName, areaLatitude, areaLongitude, areaSource }) => {
    // Only mapped places inside the offer's county qualify. Their coordinates refer
    // to the town/centre, not to an independently verified shop pin. Merchant
    // locations can be seeded from constituency centroids, so omit their coordinates.
    const matchedPlace = Boolean(placeCountyId && placeCountyId === offer.countyId);
    const mappedArea = matchedPlace && (areaSource === "GEONAMES" || areaSource === "GOOGLE_MAPS");
    return { ...offer, constituencyName: matchedPlace ? constituencyName : null,
      constituencyId: matchedPlace ? constituencyId : null, locationId: matchedPlace ? offer.locationId : null,
      locationName: matchedPlace ? placeName : offer.locationName,
      areaLatitude: mappedArea ? areaLatitude : null, areaLongitude: mappedArea ? areaLongitude : null };
  });
}

async function readProduct(c: Context<AppEnv>, slug: string) {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const db = createDb(c.env.DB);
  const [product] = await db.select().from(comparisonProducts)
    .where(and(eq(comparisonProducts.status, "PUBLISHED"), eq(comparisonProducts.slug, slug))).limit(1);
  if (!product) return null;
  const offers = await readLocatedOffers(db, [product.id]);
  const { agentImageSources: _provenance, canonicalKey: _canonical, ...publicProduct } = product;
  return { ...publicProduct, offers };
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
  const rawPage = c.req.query("page");
  const rawLimit = c.req.query("limit");
  const paged = rawPage !== undefined || rawLimit !== undefined;
  const parsePositiveInt = (value: string | undefined, fallback: number, max: number) => {
    if (value === undefined) return fallback;
    if (!/^[1-9]\d*$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed <= max ? parsed : null;
  };
  const page = parsePositiveInt(rawPage, 1, 100_000);
  const limit = parsePositiveInt(rawLimit, paged ? 50 : 100, 50);
  if (page === null || limit === null) return c.json({
    success: false, error: { message: "Use a positive page number and a limit of 1 to 50." },
  }, 400);
  const rows = await db.select().from(comparisonProducts)
    .where(eq(comparisonProducts.status, "PUBLISHED"))
    .orderBy(desc(comparisonProducts.isFeatured), desc(comparisonProducts.updatedAt), asc(comparisonProducts.id))
    .limit(limit + (paged ? 1 : 0)).offset((page - 1) * limit);
  const products = rows.slice(0, limit);
  const pagination = paged ? { page, limit, hasMore: rows.length > limit } : undefined;
  const categories = await db.select().from(comparisonCategories)
    .orderBy(asc(comparisonCategories.sortOrder), asc(comparisonCategories.name));
  if (!products.length) return c.json({ success: true, data: [], categories, ...(pagination ? { pagination } : {}) });
  const offers = await readLocatedOffers(db, products.map((row) => row.id));
  const offersByProduct = new Map<string, typeof offers>();
  for (const offer of offers) {
    const list = offersByProduct.get(offer.productId) || [];
    list.push(offer);
    offersByProduct.set(offer.productId, list);
  }
  return c.json({
    success: true,
    data: products.map(({ agentImageSources: _provenance, canonicalKey: _canonical, ...product }) => ({
      ...product, offers: offersByProduct.get(product.id) || [],
    })),
    categories,
    ...(pagination ? { pagination } : {}),
  });
});

const submissionSchema = z.object({
  sellerName: z.string().trim().min(1).max(120),
  price: z.number().int().min(1).max(100_000_000),
  offerType: z.enum(["ONLINE", "PHYSICAL", "BOTH"]).default("ONLINE"),
  productUrl: z.string().trim().max(2048).optional(),
  countyId: z.string().trim().max(64).optional(),
  constituencyId: z.string().trim().max(64).optional(),
  locationId: z.string().trim().max(64).optional(),
  locationName: z.string().trim().max(100).optional(),
  address: z.string().trim().max(240).optional(),
  contactPhone: z.string().trim().max(32).optional(),
  delivery: z.enum(["YES", "NO", "UNSPECIFIED"]).default("UNSPECIFIED"),
  condition: z.enum(["NEW", "REFURBISHED", "USED", "UNSPECIFIED"]).default("UNSPECIFIED"),
  contactEmail: z.string().trim().email().max(254),
});

comparisonsRouter.post("/:productId/submissions", zValidator("json", submissionSchema), async (c) => {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const db = createDb(c.env.DB);
  const [product] = await db.select({ id: comparisonProducts.id }).from(comparisonProducts)
    .where(and(eq(comparisonProducts.id, c.req.param("productId")), eq(comparisonProducts.status, "PUBLISHED"))).limit(1);
  if (!product) return c.json({ success: false, error: { message: "Comparison product not found." } }, 404);
  const { contactEmail, ...fields } = c.req.valid("json");
  const local = fields.offerType !== "ONLINE";
  const county = local && fields.countyId ? getStaticCountyById(fields.countyId) : undefined;
  if (local && !county) return c.json({ success: false, error: { message: "Choose a county for the shop." } }, 400);
  let mappedPlace: { id: string; name: string; constituencyId: string } | undefined;
  if (local && fields.locationId) {
    [mappedPlace] = await db.select({ id: kenyaLocations.id, name: kenyaLocations.name, constituencyId: kenyaLocations.constituencyId })
      .from(kenyaLocations).where(and(eq(kenyaLocations.id, fields.locationId), eq(kenyaLocations.countyId, county!.id))).limit(1);
    if (!mappedPlace || (fields.constituencyId && fields.constituencyId !== mappedPlace.constituencyId)) {
      return c.json({ success: false, error: { message: "Choose a town or centre within the selected area." } }, 400);
    }
  }
  const offer = comparisonOfferSchema.safeParse({ ...fields, coverage: local ? "LOCAL" : "GLOBAL", countyId: county?.id, countyName: county?.name,
    locationId: mappedPlace?.id, locationName: local ? mappedPlace?.name || fields.locationName : undefined,
    address: local ? fields.address : undefined, contactPhone: local ? fields.contactPhone : undefined });
  if (!offer.success) return c.json({ success: false, error: { message: "Check the product URL and shop contact details." } }, 400);
  await db.insert(comparisonSubmissions).values({
    id: generateUUID(), productId: product.id, offerData: JSON.stringify(offer.data), contactEmail,
  });
  return c.json({ success: true, data: { status: "PENDING" } }, 201);
});
