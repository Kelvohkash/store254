import { Hono, type Context } from "hono";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { AppEnv } from "../../types/context";
import { createDb } from "../../db";
import { comparisonCategories, comparisonOffers, comparisonProducts, comparisonSubmissions } from "../../db/schema/price-comparisons";
import { kenyaLocations, kenyaConstituencies } from "../../db/schema/kenya-locations";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { generateUUID } from "../../security/crypto";
import { getStaticCountyById, getStaticLocationById, getStaticLocationStats, findStaticNeighborsForLocation } from "./kenya-static-data";
import { resolveOriginContext, classifyLocationIntoRing, RIPPLE_RING_DEFINITIONS } from "./search.service";
import { comparisonOfferSchema } from "./comparison-offer.schema";
import { getWardByLocationId, getMappedWard } from "./location-search";
import { getStaticConstituencies } from "./kenya-static-data";
import { AppError } from "../../security/error-handler";
import { comparisonReviewsRouter } from "./comparison-reviews.routes";
import { comparisonProductRequestsRouter } from "./comparison-product-requests.routes";

import { activeImageSources, storedImageUrls } from "./comparison-agent-media";
import { isSafeMediaSegment } from "../tenant/tenant.routes";
import { DEFAULT_PRIMARY_DOMAIN } from "../../config/constants";
import { icecatFairUse, icecatImagePattern, icecatLicense, icecatPublicImagePattern, icecatPublicImagePath, icecatImageBasename, readIcecatPreviewImage } from "./comparison-icecat-preview";

type ComparisonMediaRow = Pick<typeof comparisonProducts.$inferSelect,
  "id" | "imageUrl" | "imageUrls" | "agentImageSources" | "brand" | "model">;

function licensedGallerySources(product: ComparisonMediaRow) {
  const existing = storedImageUrls(product.imageUrls, product.imageUrl);
  return activeImageSources(product.agentImageSources, existing).filter(source =>
    icecatImagePattern.exec(source.imageUrl)?.[1] === product.id &&
    source.source === "Open Icecat" && source.license === icecatLicense &&
    source.brand === product.brand && source.mpn === product.model &&
    /^Database Right data-sheet 20\d{2} Icecat\. All rights reserved\.$/.test(source.attribution));
}

export const comparisonsRouter = new Hono<AppEnv>();
comparisonsRouter.route("/product-requests", comparisonProductRequestsRouter);
comparisonsRouter.route("/reviews", comparisonReviewsRouter);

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
    const ward = mappedArea ? getWardByLocationId(offer.locationId) : undefined;
    const matchedWard = ward && ward.countyId === offer.countyId && ward.constituencyId === constituencyId;
    let isJiji = false;
    try { const host = new URL(offer.productUrl || "").hostname.toLowerCase(); isJiji = host === "jiji.co.ke" || host.endsWith(".jiji.co.ke"); } catch { /* offline offer */ }
    return { ...offer, matchStatus: isJiji ? "UNVERIFIED_JIJI" : "LISTED", wardId: matchedWard ? ward.id : null, wardName: matchedWard ? ward.name : null, constituencyName: matchedPlace ? constituencyName : null,
      constituencyId: matchedPlace ? constituencyId : null, locationId: matchedPlace ? offer.locationId : null,
      locationName: matchedPlace ? placeName : offer.locationName,
      areaLatitude: mappedArea ? areaLatitude : null, areaLongitude: mappedArea ? areaLongitude : null };
  });
}

// The same ripple graph as the original marketplace, now evaluated only over
// public comparison-offer centres. One query for all distinct published places.
comparisonsRouter.get("/ripple", async c => {
  const locationId = c.req.query("locationId")?.trim();
  if (!locationId || locationId.length > 64) return c.json({ success:false, error:{message:"Choose a mapped centre."} },400);
  if (!c.env?.DB) throw new AppError("Database binding not initialized.",500);
  const db = createDb(c.env.DB);
  const ctx = await resolveOriginContext(db,{ locationId });
  if (!ctx.origin || ctx.origin.id !== locationId) return c.json({ success:false,error:{message:"Centre not found."} },404);
  const staticOrigin = getStaticLocationById(locationId);
  let originMapped = Boolean(staticOrigin && staticOrigin.source !== "MERCHANT_CUSTOM");
  if (!staticOrigin) {
    const [entry] = await db.select({source:kenyaLocations.source}).from(kenyaLocations).where(eq(kenyaLocations.id,locationId)).limit(1);
    originMapped = Boolean(entry && (entry.source === "GEONAMES" || entry.source === "GOOGLE_MAPS"));
  }
  const centres = await db.selectDistinct({ id:kenyaLocations.id, name:kenyaLocations.name, latitude:kenyaLocations.latitude,
    longitude:kenyaLocations.longitude, kind:kenyaLocations.kind, population:kenyaLocations.population, source:kenyaLocations.source })
    .from(comparisonOffers)
    .innerJoin(comparisonProducts,eq(comparisonOffers.productId,comparisonProducts.id))
    .innerJoin(kenyaLocations,and(eq(comparisonOffers.locationId,kenyaLocations.id),eq(comparisonOffers.countyId,kenyaLocations.countyId)))
    .where(and(eq(comparisonProducts.status,"PUBLISHED"),eq(comparisonOffers.coverage,"LOCAL")));
  const locations = centres.map(place => {
    const mapped = place.source === "GEONAMES" || place.source === "GOOGLE_MAPS";
    if (place.id === locationId) return { id:place.id, name:place.name, ring:0, distanceKm:0, distanceKind:"same_centre" };
    // Custom merchant locations may contain constituency centroids. Don't
    // invent a distance or classify them as a nearby shop.
    if (!originMapped || !mapped) return { id:place.id,name:place.name,ring:6,distanceKm:null,distanceKind:null };
    const info = classifyLocationIntoRing(ctx,place.id,place.latitude,place.longitude,place.kind,place.population);
    return { id:place.id,name:place.name,ring:info.ring,distanceKm:info.distanceKm,
      distanceKind:ctx.ring1Dist.has(place.id)||ctx.ring2Dist.has(place.id)?"linked_centre":"straight_line" };
  });
  const {id,name,countyId,countyName,constituencyId,constituencyName}=ctx.origin;
  const directLinks=staticOrigin && originMapped ? findStaticNeighborsForLocation(locationId,8).map(n=>({id:n.id,name:n.name,distanceKm:n.distanceKm})) : [];
  c.header("Cache-Control","no-store");
  return c.json({success:true,data:{origin:{id,name,countyId,countyName,constituencyId,constituencyName,mapped:originMapped},
    rings:RIPPLE_RING_DEFINITIONS, locations, directLinks, coverage:getStaticLocationStats()}});
});

async function readProduct(c: Context<AppEnv>, slug: string) {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const db = createDb(c.env.DB);
  const [product] = await db.select().from(comparisonProducts)
    .where(and(eq(comparisonProducts.status, "PUBLISHED"), eq(comparisonProducts.slug, slug))).limit(1);
  if (!product) return null;
  const offers = await readLocatedOffers(db, [product.id]);
  const { agentImageSources: _provenance, canonicalKey: _canonical, ...publicProduct } = product;
  const licensed = licensedGallerySources(product);
  const images = storedImageUrls(product.imageUrls, product.imageUrl)
    .filter(url => !icecatImagePattern.test(url) || licensed.some(source => source.imageUrl === url))
    .map(url => icecatPublicImagePath(product, url));
  return { ...publicProduct, imageUrl: images[0] ?? null, imageUrls: JSON.stringify(images), offers,
    icecatAttribution: [...new Set(licensed.map(source => String(source.attribution)))] };
}

// Every byte request rechecks publication and the exact approved stored reference.
comparisonsRouter.get("/icecat-image/:id/:asset", async (c) => {
  const denied = () => c.text("Image unavailable", 404, { "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow, noai, noimageai" });
  const path = new URL(c.req.url).pathname;
  const old = icecatImagePattern.exec(path), friendly = icecatPublicImagePattern.exec(path);
  if ((!old && !friendly) || !c.env?.DB || !c.env.MEDIA_BUCKET) return denied();
  const [product] = await createDb(c.env.DB).select().from(comparisonProducts)
    .where(and(old ? eq(comparisonProducts.id, old[1]) : eq(comparisonProducts.slug, friendly![1]), eq(comparisonProducts.status, "PUBLISHED"))).limit(1);
  if (!product) return denied();
  const sources = licensedGallerySources(product).filter(source =>
    old ? source.imageUrl === path : icecatPublicImagePath(product, source.imageUrl) === path);
  for (const source of sources) {
    const match = icecatImagePattern.exec(source.imageUrl);
    if (!match) continue;
    const [, , assetId, hash] = match;
    const media = await readIcecatPreviewImage(c.env.MEDIA_BUCKET, product, assetId, hash);
    if (!media) continue;
  return new Response(media.bytes, { headers: {
    "Content-Type": media.type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin", "X-Robots-Tag": "noindex, nofollow, noai, noimageai",
    "Link": "<" + icecatLicense + '>; rel="license", <' + icecatFairUse + '>; rel="terms-of-service"',
    "X-Image-Attribution": media.attribution,
    "Content-Disposition": 'inline; filename="' + icecatImageBasename(product.slug, assetId) + "." + (media.type === "image/jpeg" ? "jpg" : media.type === "image/png" ? "png" : "webp") + '"',
  } });
  }
  return denied();
});

comparisonsRouter.get("/slug/:slug", async (c) => {
  const product = await readProduct(c, c.req.param("slug"));
  if (!product) return c.json({ success: false, error: { message: "Comparison product not found." } }, 404);
  return c.json({ success: true, data: product });
});

comparisonsRouter.get("/sitemap", async (c) => {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.", 500);
  const data = await createDb(c.env.DB).select({
    slug: comparisonProducts.slug, updatedAt: comparisonProducts.updatedAt,
    imageUrl: comparisonProducts.imageUrl, imageUrls: comparisonProducts.imageUrls,
  }).from(comparisonProducts).where(eq(comparisonProducts.status, "PUBLISHED"));
  const origin = `https://${DEFAULT_PRIMARY_DOMAIN}`;
  return c.json({ success: true, data: data.filter(item => item.slug).map(item => {
    // This endpoint is public: never expose raw image references, Icecat
    // paths or external source URLs. Only the approved, first-party public
    // media route belongs in a Google image sitemap.
    const photos = new Set<string>();
    for (const image of storedImageUrls(item.imageUrls, item.imageUrl)) {
      try {
        if (image.startsWith("//") || image.includes("..") || /[%\\\r\n]/.test(image.split(/[?#]/)[0])) continue;
        const url = new URL(image, origin);
        if (url.origin !== origin || url.username || url.password) continue;
        const path = /^\/api\/media\/([^/]+)\/([^/]+)$/.exec(url.pathname);
        if (!path || !isSafeMediaSegment(path[1]) || !isSafeMediaSegment(path[2])) continue;
        // R2 media is served by the pathname; omit query/fragment data.
        photos.add(url.pathname);
        if (photos.size === 5) break;
      } catch { /* Invalid URL: do not send it to the crawler. */ }
    }
    return { slug: item.slug, updatedAt: item.updatedAt, imageUrls: [...photos] };
  }) });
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
    // Keep the licensed image out of the ordinary image field. Only an
    // attribution-aware card can opt in to a bundled image-and-credit pair.
    data: products.map(({ agentImageSources, canonicalKey: _canonical, ...product }) => {
      const images = storedImageUrls(product.imageUrls, product.imageUrl).filter(url => !icecatImagePattern.test(url));
      const licensed = !images.length && c.req.query("licensedPhotos") === "1"
        ? licensedGallerySources({ ...product, agentImageSources })[0] : undefined;
      return { ...product, imageUrl: images[0] ?? null, imageUrls: JSON.stringify(images),
        ...(licensed ? { icecatCard: { imageUrl: icecatPublicImagePath(product, String(licensed.imageUrl)), attribution: String(licensed.attribution) } } : {}),
        offers: offersByProduct.get(product.id) || [] };
    }),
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
  wardId: z.string().trim().max(100).optional(),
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
  const constituency = local&&fields.constituencyId ? getStaticConstituencies(county!.id).find(x=>x.id===fields.constituencyId) : undefined;
  const ward = local&&fields.wardId ? getMappedWard(fields.wardId) : undefined;
  if(local&&fields.wardId&&(!ward||ward.countyId!==county!.id||(fields.constituencyId&&ward.constituencyId!==fields.constituencyId)))return c.json({success:false,error:{message:"Choose a mapped ward within the selected county and constituency."}},400);
  let mappedPlace: { id: string; name: string; constituencyId: string } | undefined;
  if (local && fields.locationId) {
    [mappedPlace] = await db.select({ id: kenyaLocations.id, name: kenyaLocations.name, constituencyId: kenyaLocations.constituencyId })
      .from(kenyaLocations).where(and(eq(kenyaLocations.id, fields.locationId), eq(kenyaLocations.countyId, county!.id))).limit(1);
    if (!mappedPlace || (fields.constituencyId && fields.constituencyId !== mappedPlace.constituencyId) || (ward && (getWardByLocationId(mappedPlace.id)?.id !== ward.id))) {
      return c.json({ success: false, error: { message: "Choose a town or centre within the selected area." } }, 400);
    }
  }
  const offer = comparisonOfferSchema.safeParse({ ...fields, coverage: local ? "LOCAL" : "GLOBAL", countyId: county?.id, countyName: county?.name,
    locationId: mappedPlace?.id, locationName: local ? mappedPlace?.name || (ward ? ward.name+" Ward" : constituency?.name || fields.locationName) : undefined,
    address: local ? fields.address : undefined, contactPhone: local ? fields.contactPhone : undefined });
  if (!offer.success) return c.json({ success: false, error: { message: "Check the product URL and shop contact details." } }, 400);
  await db.insert(comparisonSubmissions).values({
    id: generateUUID(), productId: product.id, offerData: JSON.stringify(offer.data), contactEmail,
  });
  return c.json({ success: true, data: { status: "PENDING" } }, 201);
});
