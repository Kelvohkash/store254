import { z } from "zod";
import { and, asc, desc, eq, like, or, sql } from "drizzle-orm";
import { createDb } from "../../db";
import { comparisonOffers, comparisonProducts, comparisonSubmissions } from "../../db/schema/price-comparisons";
import { generateUUID } from "../../security/crypto";
import { comparisonOfferSchema } from "./comparison-offer.schema";
import { comparisonIdentityShape, comparisonIdentityValues, findComparisonDuplicate, validateComparisonIdentity } from "./comparison-identity";
import { getStaticCounties } from "./kenya-static-data";
import { activeImageSources, draftImageSchema, storedImageUrls } from "./comparison-agent-media";
import { AilyonsSourceRefusal, ailyonsGallerySchema, prepareAilyonsGallery } from "./comparison-ailyons-gallery";

import { icecatImagePath, icecatImagePattern, icecatLicense, readIcecatPreview } from "./comparison-icecat-preview";

type Db = ReturnType<typeof createDb>;

const agentOfferSchema = z.object({
  sellerName: z.string().trim().min(1).max(120),
  price: z.number().int().min(1).max(100_000_000),
  originalPrice: z.number().int().min(1).max(100_000_000).optional(),
  originalPriceCheckedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  offerType: z.enum(["ONLINE", "PHYSICAL", "BOTH"]),
  coverage: z.enum(["GLOBAL", "LOCAL"]),
  countyName: z.string().trim().max(80).optional(),
  locationName: z.string().trim().max(100).optional(),
  productUrl: z.string().trim().min(1).max(2048),
  address: z.string().trim().max(240).optional(),
  contactPhone: z.string().trim().max(32).optional(),
  delivery: z.enum(["YES", "NO", "UNSPECIFIED"]).default("UNSPECIFIED"),
  condition: z.enum(["NEW", "REFURBISHED", "USED", "UNSPECIFIED"]).default("UNSPECIFIED"),
}).strict().transform((offer, ctx) => {
  const county = offer.countyName
    ? getStaticCounties().find(item => item.name.toLowerCase() === offer.countyName!.toLowerCase())
    : undefined;
  if (offer.coverage === "LOCAL" && !county) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Local offers need a recognized Kenyan countyName." });
    return z.NEVER;
  }
  return { ...offer, countyId: offer.coverage === "LOCAL" ? county?.id : undefined,
    countyName: offer.coverage === "LOCAL" ? county?.name : undefined };
}).pipe(comparisonOfferSchema);

export const agentDraftSchema = z.object({
  title: z.string().trim().min(2).max(160),
  ...comparisonIdentityShape,
  description: z.string().trim().min(1).max(3000),
  offers: z.array(agentOfferSchema).min(1).max(30),
}).strict().superRefine(validateComparisonIdentity);

export const agentTools = [
  { name: "search_products", description: "Find existing comparison products before creating a draft.",
    schema: z.object({ query: z.string().trim().min(1).max(160), limit: z.number().int().min(1).max(50).default(20) }).strict() },
  { name: "get_product", description: "Get a comparison product and its seller offers by ID.",
    schema: z.object({ productId: z.string().min(1).max(64) }).strict() },
  { name: "create_product_drafts", description: "Create one or more unpublished product drafts from verified seller listings. Images are never accepted.",
    schema: z.object({ products: z.array(agentDraftSchema).min(1).max(20) }).strict() },
  { name: "update_product_draft", description: "Update the title or description of an existing draft. Published products cannot be edited.",
    schema: z.object({ productId: z.string().min(1).max(64), title: z.string().trim().min(2).max(160).optional(),
      description: z.string().trim().min(1).max(3000).optional() }).strict().refine(v => Boolean(v.title || v.description), "Provide a title or description.") },
  { name: "submit_seller_prices", description: "Submit researched offers for an existing published product to the admin review queue.",
    schema: z.object({ productId: z.string().min(1).max(64), contactEmail: z.string().email().max(254),
      offers: z.array(agentOfferSchema).min(1).max(30) }).strict() },
  { name: "get_review_status", description: "Check the review status of a submitted seller price.",
    schema: z.object({ submissionId: z.string().min(1).max(64) }).strict() },
  { name: "add_draft_seller_offers", description: "Append verified exact-model seller offers to an existing draft without changing its current offers.",
    schema: z.object({ productId: z.string().min(1).max(64), offers: z.array(agentOfferSchema).min(1).max(30) }).strict() },
  { name: "add_draft_images", description: "Append explicitly reusable official manufacturer images to a draft. Requires publishing scope. Never uploads images or replaces existing photos.",
    schema: draftImageSchema },
  { name: "publish_comparison_product", description: "Make one exact comparison draft public. Only use after the user explicitly authorizes publishing that item. Requires publishing scope.",
    schema: z.object({ productId: z.string().min(1).max(64), confirmPublish: z.literal(true) }).strict() },
  { name: "attach_icecat_gallery", description: "Attach privately staged Open Icecat images for the exact existing brand and full manufacturer MPN, without replacing any original photos. Use only with documented public display rights and permission to attach these images. Does not publish a draft. Never use Icecat assets as AI input.",
    schema: z.object({ productId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), brand: z.string().trim().min(1).max(80),
      mpn: z.string().trim().min(2).max(100), confirmDisplayRights: z.literal(true) }).strict() },
  { name: "import_ailyons_catalog_drafts", description: "Create up to five new exact Ailyons manufacturer product drafts with the owner-authorized official photos. Verify the official title/model and images, skip duplicates and ambiguous legacy aliases. No seller price is invented and no product is published.",
    schema: z.object({products:z.array(ailyonsGallerySchema.extend({manufacturerTitle: z.string().trim().min(3).max(160)})).min(1).max(5),
      confirmCreateDrafts:z.literal(true)}).strict() },
  { name: "apply_verified_catalog_batch", description: "Apply up to ten explicitly authorized exact existing product updates in one call. Add verified seller offers only to drafts, attach approved staged Icecat or owner-authorized official Ailyons photographs, and publish only when an exact product has an image and seller offer. Never creates products or bypasses seller review.",
    schema: z.object({ products: z.array(z.object({
      productId: z.string().min(1).max(64), expectedTitle: z.string().trim().min(2).max(160),
      offers: z.array(agentOfferSchema).min(1).max(10).optional(),
      icecat: z.object({ brand: z.string().trim().min(1).max(80), mpn: z.string().trim().min(2).max(100), confirmDisplayRights: z.literal(true) }).strict().optional(),
      ailyons: ailyonsGallerySchema.optional(), manufacturerImages: draftImageSchema.shape.images.optional(),
      confirmPublish: z.literal(true).optional(),
    }).strict().refine(v => Boolean(v.offers || v.icecat || v.ailyons || v.manufacturerImages || v.confirmPublish), "Provide at least one operation.")).min(1).max(10) }).strict() },
] as const;

function offerValues(productId: string, offer: z.output<typeof agentOfferSchema>, sortOrder: number) {
  const now = new Date();
  return { id: generateUUID(), productId, sellerName: offer.sellerName, price: offer.price,
    originalPrice: offer.originalPrice ?? null, originalPriceCheckedOn: offer.originalPriceCheckedOn ?? null,
    offerType: offer.offerType, coverage: offer.coverage || "GLOBAL", countyId: offer.countyId || null,
    countyName: offer.countyName || null, locationName: offer.locationName || null,
    productUrl: offer.productUrl || null, address: offer.address || null, contactPhone: offer.contactPhone || null,
    delivery: offer.delivery, condition: offer.condition, sortOrder, createdAt: now, updatedAt: now };
}

type AgentOffer = z.output<typeof agentOfferSchema>;

function sellerListingKey(offer: { sellerName: string; productUrl: string | null }, price?: number): string {
  let link = offer.productUrl || "";
  try {
    const url = new URL(link);
    url.hash = "";
    for (const key of [...url.searchParams.keys()])
      if (/^utm_/i.test(key) || /^(?:fbclid|gclid|srsltid)$/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    link = url.href.replace(/\/(?=\?|$)/, "");
  } catch { /* Legacy offline listings may have no URL. */ }
  const seller = offer.sellerName.trim().replace(/\s+/g, " ").toLowerCase();
  return JSON.stringify(price === undefined ? [seller, link] : [seller, link, price]);
}

async function newOfferId(prefix: string, productId: string, key: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([productId, key])));
  return prefix + [...new Uint8Array(hash)].map((value) => value.toString(16).padStart(2, "0")).join("").slice(0, 48);
}

export async function callAgentTool(db: Db, name: string, raw: unknown, canPublish = false, mediaBucket?: R2Bucket): Promise<unknown> {
  switch (name) {
    case "search_products": {
      const { query, limit } = agentTools[0].schema.parse(raw);
      const rows = await db.select({ id: comparisonProducts.id, title: comparisonProducts.title,
        status: comparisonProducts.status, slug: comparisonProducts.slug, brand: comparisonProducts.brand,
        model: comparisonProducts.model, variant: comparisonProducts.variant }).from(comparisonProducts)
        .where(or(like(comparisonProducts.title, "%" + query + "%"), like(comparisonProducts.model, "%" + query + "%")))
        .orderBy(desc(comparisonProducts.updatedAt)).limit(limit);
      return { products: rows };
    }
    case "get_product": {
      const { productId } = agentTools[1].schema.parse(raw);
      const [product] = await db.select().from(comparisonProducts).where(eq(comparisonProducts.id, productId)).limit(1);
      if (!product) throw new Error("Product not found.");
      const offers = await db.select().from(comparisonOffers).where(eq(comparisonOffers.productId, productId))
        .orderBy(asc(comparisonOffers.sortOrder));
      const { imageUrl, imageUrls, agentImageSources, canonicalKey: _canonical, ...details } = product;
      const images = storedImageUrls(imageUrls, imageUrl);
      const nonIcecatImages = images.filter(url => !icecatImagePattern.test(url));
      return { product: { ...details, imageCount: images.length, licensedGalleryImageCount: images.length - nonIcecatImages.length,
        ...(canPublish ? { imageUrls: nonIcecatImages, imageSources: activeImageSources(agentImageSources, nonIcecatImages) } : {}), offers } };
    }
    case "create_product_drafts": {
      const { products } = agentTools[2].schema.parse(raw);
      const results = [];
      for (const product of products) {
        const identity = comparisonIdentityValues(product);
        try {
        const existing = await findComparisonDuplicate(db, product.title, identity.canonicalKey);
        if (existing) { results.push({ title: product.title, outcome: "EXISTS", product: existing }); continue; }
        const id = generateUUID();
        const slug = product.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) + "-" + id.slice(0, 8);
        const now = new Date();
        await db.batch([
          db.insert(comparisonProducts).values({ id, title: product.title, description: product.description, slug, ...identity,
            status: "DRAFT", isFeatured: false, createdAt: now, updatedAt: now }),
          ...product.offers.map((offer, index) => db.insert(comparisonOffers).values(offerValues(id, offer, index))),
        ]);
        results.push({ title: product.title, outcome: "DRAFT_CREATED", productId: id });
        } catch {
          const raced = await findComparisonDuplicate(db, product.title, identity.canonicalKey).catch(() => undefined);
          if (raced) results.push({ title: product.title, outcome: "EXISTS", product: raced });
          else results.push({ title: product.title, outcome: "FAILED", message: "Could not save this draft. Search for it before retrying." });
        }
      }
      return { results };
    }
    case "update_product_draft": {
      const input = agentTools[3].schema.parse(raw);
      const [updated] = await db.update(comparisonProducts).set({
        ...(input.title ? { title: input.title } : {}), ...(input.description ? { description: input.description } : {}),
        updatedAt: new Date(),
      }).where(and(eq(comparisonProducts.id, input.productId), eq(comparisonProducts.status, "DRAFT")))
        .returning({ id: comparisonProducts.id });
      if (!updated) throw new Error("Draft not found or product is no longer a draft.");
      return { productId: updated.id, status: "DRAFT" };
    }
    case "submit_seller_prices": {
      const { productId, contactEmail, offers } = agentTools[4].schema.parse(raw);
      const [product] = await db.select({ status: comparisonProducts.status }).from(comparisonProducts)
        .where(eq(comparisonProducts.id, productId)).limit(1);
      if (product?.status !== "PUBLISHED") throw new Error("A published product is required for price review.");
      const existing = await db.select().from(comparisonOffers).where(eq(comparisonOffers.productId, productId));
      const pending = await db.select({ offerData: comparisonSubmissions.offerData }).from(comparisonSubmissions)
        .where(and(eq(comparisonSubmissions.productId, productId), eq(comparisonSubmissions.status, "PENDING")));
      const seen = new Set(existing.map((offer) => sellerListingKey(offer, offer.price)));
      for (const row of pending) {
        try {
          const offer = JSON.parse(row.offerData) as AgentOffer;
          seen.add(sellerListingKey({ sellerName: offer.sellerName, productUrl: offer.productUrl || null }, offer.price));
        } catch { /* Ignore unreadable older submission metadata. */ }
      }
      const ids = [];
      let skipped = 0;
      const timestamp = Math.floor(Date.now() / 1000);
      for (const offer of offers) {
        const key = sellerListingKey({ sellerName: offer.sellerName, productUrl: offer.productUrl || null }, offer.price);
        if (seen.has(key)) { skipped++; continue; }
        seen.add(key);
        const id = await newOfferId("agent-price-", productId, key);
        const result = await db.run(sql`INSERT INTO comparison_submissions
          (id, product_id, offer_data, contact_email, status, created_at)
          SELECT ${id}, ${productId}, ${JSON.stringify(offer)}, ${contactEmail}, 'PENDING', ${timestamp}
          WHERE EXISTS (SELECT 1 FROM comparison_products WHERE id = ${productId} AND status = 'PUBLISHED')
          ON CONFLICT(id) DO NOTHING`);
        if (result.meta.changes) ids.push(id);
        else skipped++;
      }
      return { status: ids.length ? "PENDING" : "NO_NEW_OFFERS", submissionIds: ids, skipped };
    }
    case "get_review_status": {
      const { submissionId } = agentTools[5].schema.parse(raw);
      const [submission] = await db.select({ id: comparisonSubmissions.id, productId: comparisonSubmissions.productId,
        status: comparisonSubmissions.status, createdAt: comparisonSubmissions.createdAt, reviewedAt: comparisonSubmissions.reviewedAt })
        .from(comparisonSubmissions).where(eq(comparisonSubmissions.id, submissionId)).limit(1);
      if (!submission) throw new Error("Submission not found.");
      return { submission };
    }
    case "add_draft_seller_offers": {
      const { productId, offers } = agentTools[6].schema.parse(raw);
      const [product] = await db.select({ status: comparisonProducts.status }).from(comparisonProducts)
        .where(eq(comparisonProducts.id, productId)).limit(1);
      if (product?.status !== "DRAFT") throw new Error("Draft not found or product is no longer a draft.");
      const existing = await db.select().from(comparisonOffers).where(eq(comparisonOffers.productId, productId));
      const seen = new Set(existing.map((offer) => sellerListingKey(offer)));
      const added = [];
      let skipped = 0;
      const timestamp = Math.floor(Date.now() / 1000);
      for (const offer of offers) {
        const key = sellerListingKey({ sellerName: offer.sellerName, productUrl: offer.productUrl || null });
        if (seen.has(key)) { skipped++; continue; }
        seen.add(key);
        const id = await newOfferId("agent-offer-", productId, key);
        const v = offerValues(productId, offer, 0);
        const result = await db.run(sql`INSERT INTO comparison_offers
          (id, product_id, seller_name, price, original_price, original_price_checked_on, offer_type, coverage, county_id, county_name,
           location_name, product_url, address, contact_phone, delivery, condition, sort_order, created_at, updated_at)
          SELECT ${id}, ${productId}, ${v.sellerName}, ${v.price}, ${v.originalPrice}, ${v.originalPriceCheckedOn}, ${v.offerType}, ${v.coverage}, ${v.countyId}, ${v.countyName},
            ${v.locationName}, ${v.productUrl}, ${v.address}, ${v.contactPhone}, ${v.delivery}, ${v.condition},
            (SELECT coalesce(max(sort_order), -1) + 1 FROM comparison_offers WHERE product_id = ${productId}),
            ${timestamp}, ${timestamp}
          WHERE EXISTS (SELECT 1 FROM comparison_products WHERE id = ${productId} AND status = 'DRAFT')
           AND (SELECT count(*) FROM comparison_offers WHERE product_id = ${productId}) < 30
          ON CONFLICT(id) DO NOTHING`);
        if (result.meta.changes) added.push(id);
        else skipped++;
      }
      return { productId, addedOfferIds: added, skipped };
    }
    case "add_draft_images": {
      if (!canPublish) throw new Error("Publishing access is required for images.");
      const { productId, images } = agentTools[7].schema.parse(raw);
      const [product] = await db.select().from(comparisonProducts).where(eq(comparisonProducts.id, productId)).limit(1);
      if (product?.status !== "DRAFT") throw new Error("Draft not found or product is no longer a draft.");
      const existing = storedImageUrls(product.imageUrls, product.imageUrl);
      const seen = new Set(existing);
      const additions = images.filter((item) => {
        if (seen.has(item.imageUrl)) return false;
        seen.add(item.imageUrl);
        return true;
      });
      const combined = [...existing, ...additions.map((item) => item.imageUrl)];
      if (combined.length > 5) throw new Error("A product can contain at most five images.");
      if (additions.length) {
        const [updated] = await db.update(comparisonProducts).set({ imageUrl: combined[0], imageUrls: JSON.stringify(combined),
          agentImageSources: JSON.stringify([...activeImageSources(product.agentImageSources, existing), ...additions]), updatedAt: new Date(),
        }).where(and(eq(comparisonProducts.id, productId), eq(comparisonProducts.status, "DRAFT"),
          eq(comparisonProducts.imageUrls, product.imageUrls), sql`${comparisonProducts.imageUrl} IS ${product.imageUrl}`,
          eq(comparisonProducts.agentImageSources, product.agentImageSources))).returning({ id: comparisonProducts.id });
        if (!updated) throw new Error("The product images changed. Read the draft and retry.");
      }
      return { productId, status: "DRAFT", imagesAdded: additions.length, imageCount: combined.length };
    }
    case "attach_icecat_gallery": {
      if (!canPublish) throw new Error("Publishing access is required for images.");
      const { productId, brand, mpn } = agentTools[9].schema.parse(raw);
      const [product] = await db.select().from(comparisonProducts).where(eq(comparisonProducts.id, productId)).limit(1);
      if (!product || product.status === "ARCHIVED" || !product.brand || !product.model ||
          brand.toLowerCase() !== product.brand.toLowerCase() || mpn.toUpperCase() !== product.model.toUpperCase())
        throw new Error("The exact stored brand and manufacturer part number are required.");
      if (!mediaBucket) throw new Error("Staged image storage is unavailable.");
      const assets = await readIcecatPreview(mediaBucket, product);
      if (!assets.length) throw new Error("No eligible Open Icecat gallery is staged for this exact model.");
      const existing = storedImageUrls(product.imageUrls, product.imageUrl);
      const additions = assets.map(asset => ({ imageUrl: icecatImagePath(productId, asset), source: "Open Icecat",
        license: icecatLicense, attribution: asset.attribution, brand: product.brand, mpn: product.model }))
        .filter(asset => !existing.includes(asset.imageUrl)).slice(0, Math.max(0, 5 - existing.length));
      const combined = [...existing, ...additions.map(asset => asset.imageUrl)];
      if (additions.length) {
        const [updated] = await db.update(comparisonProducts).set({ imageUrl: combined[0], imageUrls: JSON.stringify(combined),
          agentImageSources: JSON.stringify([...activeImageSources(product.agentImageSources, existing), ...additions]), updatedAt: new Date(),
        }).where(and(eq(comparisonProducts.id, productId), eq(comparisonProducts.status, product.status),
          eq(comparisonProducts.brand, product.brand), eq(comparisonProducts.model, product.model),
          eq(comparisonProducts.imageUrls, product.imageUrls), sql`${comparisonProducts.imageUrl} IS ${product.imageUrl}`,
          eq(comparisonProducts.agentImageSources, product.agentImageSources))).returning({ id: comparisonProducts.id });
        if (!updated) throw new Error("The product images changed. Read the draft and retry.");
      }
      return { productId, status: product.status, imagesAdded: additions.length, imageCount: combined.length };
    }
    case "publish_comparison_product": {
      if (!canPublish) throw new Error("Publishing access is required.");
      const { productId } = agentTools[8].schema.parse(raw);
      const [updated] = await db.update(comparisonProducts).set({ status: "PUBLISHED", updatedAt: new Date() })
        .where(and(eq(comparisonProducts.id, productId), eq(comparisonProducts.status, "DRAFT"),
          sql`coalesce(${comparisonProducts.slug}, '') <> ''`,
          sql`exists (select 1 from comparison_offers where product_id = ${productId})`))
        .returning({ slug: comparisonProducts.slug });
      if (updated?.slug) return { productId, status: "PUBLISHED", publicUrl: "https://store254.co.ke/compare/" + encodeURIComponent(updated.slug) };
      const [existing] = await db.select({ status: comparisonProducts.status, slug: comparisonProducts.slug })
        .from(comparisonProducts).where(eq(comparisonProducts.id, productId)).limit(1);
      if (existing?.status === "PUBLISHED" && existing.slug)
        return { productId, status: "PUBLISHED", alreadyPublished: true, publicUrl: "https://store254.co.ke/compare/" + encodeURIComponent(existing.slug) };
      throw new Error("Only an unpublished draft with a public link and at least one seller offer can be published.");
    }
    case "import_ailyons_catalog_drafts": {
      if (!canPublish || !mediaBucket) throw Error("Publisher and media storage are required.");
      const {products} = agentTools[10].schema.parse(raw);
      const results = [];
      let refusal: AilyonsSourceRefusal | undefined;
      for (const entry of products) {
        const result: Record<string, unknown> = { model:entry.model };
        if (refusal) {
          results.push({...result,outcome:"DEFERRED",sourceStatus:refusal.status,retryAfter:refusal.retryAfter,
            message:"Deferred after Ailyons source refusal; no request was made."});
          continue;
        }
        try {
          const title = entry.manufacturerTitle.replace(/^ailyons\b/i,"Ailyons").replace(/\s+/g," ").trim();
          const model = entry.model.toUpperCase();
          const identity = comparisonIdentityValues({brand:"Ailyons",model});
          const duplicate = await findComparisonDuplicate(db,title,identity.canonicalKey);
          if (duplicate) { results.push({...result,outcome:"EXISTS",productId:duplicate.id}); continue; }
          const legacy = await db.select({id:comparisonProducts.id,title:comparisonProducts.title,model:comparisonProducts.model})
            .from(comparisonProducts).where(like(comparisonProducts.title,"Ailyons%"));
          const numericAlias = /^ELP(\d{4})K(?:-\d+)?$/.exec(model)?.[1];
          const existing = legacy.find(p => p.model?.toUpperCase()===model ||
            p.title.toUpperCase().split(/[^A-Z0-9-]+/).includes(model) ||
            (numericAlias && p.title.toUpperCase().split(/[^A-Z0-9-]+/).includes(numericAlias)));
          if (existing) { results.push({...result,outcome:"EXISTING_OR_POSSIBLE_ALIAS",productId:existing.id,title:existing.title}); continue; }
          const id = generateUUID();
          const input = {model:entry.model,manufacturerPage:entry.manufacturerPage,imageUrls:entry.imageUrls,confirmWrittenDisplayRights:entry.confirmWrittenDisplayRights, stagedArchiveKey:entry.stagedArchiveKey};
          const photos = await prepareAilyonsGallery(mediaBucket,id,input,fetch,entry.manufacturerTitle);
          if (!photos.length) throw Error("No eligible photos.");
          for (const photo of photos) await mediaBucket.put(photo.key,photo.bytes,{httpMetadata:{contentType:"image/webp",cacheControl:"public, max-age=31536000, immutable"},
            customMetadata:{originalName:photo.originalName,source:"AILYONS",sourceHash:photo.source.sourceHash}});
          const urls = photos.map(p=>p.source.imageUrl),now = new Date();
          const slug = title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,100)+"-"+id.slice(0,8);
          await db.insert(comparisonProducts).values({id,title,slug,...identity,
            description:"Ailyons manufacturer model "+model+". Official Kenya product reference: "+entry.manufacturerPage,
            imageUrl:urls[0],imageUrls:JSON.stringify(urls),agentImageSources:JSON.stringify(photos.map(p=>p.source)),
            status:"DRAFT",isFeatured:false,createdAt:now,updatedAt:now});
          results.push({...result,outcome:"DRAFT_CREATED",productId:id,imageCount:urls.length});
        } catch (error) {
          if (error instanceof AilyonsSourceRefusal) {
            refusal = error;
            result.sourceStatus = error.status;
            result.retryAfter = error.retryAfter;
          }
          results.push({...result,outcome:"BLOCKED",message:error instanceof Error?error.message.slice(0,240):"Could not import."});
        }
      }
      return {results};
    }
    case "apply_verified_catalog_batch": {
      if (!canPublish) throw new Error("Publishing access is required.");
      const { products } = agentTools[11].schema.parse(raw);
      if (new Set(products.map(p => p.productId)).size !== products.length) throw Error("Duplicate product ID in batch.");
      const results = [];
      let refusal: AilyonsSourceRefusal | undefined;
      for (const entry of products) {
        const result: Record<string, unknown> = { productId: entry.productId };
        if (refusal) {
          results.push({...result,outcome:"DEFERRED",sourceStatus:refusal.status,retryAfter:refusal.retryAfter,
            message:"Deferred after Ailyons source refusal; no request was made."});
          continue;
        }
        try {
          const [product] = await db.select().from(comparisonProducts).where(eq(comparisonProducts.id, entry.productId)).limit(1);
          if (!product || product.title !== entry.expectedTitle || product.status === "ARCHIVED") throw Error("Exact product identity mismatch.");
          if (entry.offers && product.status !== "DRAFT") throw Error("Published seller offers must go through review.");
          if ([entry.icecat, entry.ailyons, entry.manufacturerImages].filter(Boolean).length > 1) throw Error("Choose one photo source per product per batch.");
          if (entry.manufacturerImages && product.status !== "DRAFT") throw Error("Manufacturer link updates require a draft.");
          if (entry.ailyons) {
            const photo = entry.ailyons, code = photo.model.toUpperCase();
            // Legacy records must contain the full, standalone model code and brand.
            const exact = product.brand && product.model
              ? product.brand.toLowerCase() === "ailyons" && product.model.toUpperCase() === code
              : /^ailyons\b/i.test(product.title) && product.title.toUpperCase().split(/[^A-Z0-9-]+/).includes(code);
            if (!exact || !mediaBucket) throw Error("Exact stored Ailyons brand/model and media storage are required.");
            const current = storedImageUrls(product.imageUrls, product.imageUrl);
            const existingSources = activeImageSources(product.agentImageSources, current);
            if (current.length && !existingSources.some(s => s.source === "AILYONS")) {
              result.images = { imageCount: current.length, imagesAdded: 0, note: "Existing owner photos preserved; not adding a possibly duplicate gallery." };
            } else {
              const assets = await prepareAilyonsGallery(mediaBucket, product.id, photo);
              const additions = assets.filter(a => !existingSources.some(s => s.sourceUrl === a.source.sourceUrl) &&
                !current.includes(a.source.imageUrl)).slice(0, Math.max(0, 5-current.length));
              for (const a of additions) {
                await mediaBucket.put(a.key, a.bytes, { httpMetadata: { contentType: "image/webp", cacheControl: "public, max-age=31536000, immutable" },
                  customMetadata: { originalName: a.originalName, source: "AILYONS", sourceHash: a.source.sourceHash } });
              }
              const combined = [...current, ...additions.map(a => a.source.imageUrl)];
              if (additions.length) {
                const [updated] = await db.update(comparisonProducts).set({ imageUrl: combined[0], imageUrls: JSON.stringify(combined),
                  agentImageSources: JSON.stringify([...existingSources, ...additions.map(a => a.source)]), updatedAt: new Date(),
                }).where(and(eq(comparisonProducts.id, product.id), eq(comparisonProducts.title, product.title),
                  eq(comparisonProducts.status, product.status), eq(comparisonProducts.imageUrls, product.imageUrls),
                  sql`${comparisonProducts.imageUrl} IS ${product.imageUrl}`,
                  eq(comparisonProducts.agentImageSources, product.agentImageSources))).returning({ id: comparisonProducts.id });
                if (!updated) throw Error("Product images changed; re-read before retrying.");
              }
              result.images = { imageCount: combined.length, imagesAdded: additions.length };
            }
          }
          if (entry.manufacturerImages) result.images = await callAgentTool(db, "add_draft_images", {productId:product.id, images:entry.manufacturerImages},true,mediaBucket);
          if (entry.icecat) result.images = await callAgentTool(db, "attach_icecat_gallery", { productId: product.id, ...entry.icecat }, true, mediaBucket);
          if (entry.offers) {
            const offers = entry.offers.map(({ countyId: _countyId, locationId: _locationId, ...offer }) =>
              Object.fromEntries(Object.entries(offer).filter(([, value]) => value != null)));
            result.offers = await callAgentTool(db, "add_draft_seller_offers", { productId: product.id, offers }, true, mediaBucket);
          }
          if (entry.confirmPublish) {
            const [fresh] = await db.select().from(comparisonProducts).where(eq(comparisonProducts.id, product.id)).limit(1);
            if (!fresh || !storedImageUrls(fresh.imageUrls, fresh.imageUrl).length) throw Error("An approved product image is required before batch publication.");
            result.publication = await callAgentTool(db, "publish_comparison_product", { productId: product.id, confirmPublish: true }, true, mediaBucket);
          }
          result.outcome = "COMPLETE";
        } catch (error) {
          result.outcome = "BLOCKED";
          result.message = error instanceof Error ? error.message.slice(0,240) : "Unable to apply this product.";
          if (error instanceof AilyonsSourceRefusal) {
            refusal = error;
            result.sourceStatus = error.status;
            result.retryAfter = error.retryAfter;
          }
        }
        results.push(result);
      }
      return { results };
    }
    default: throw new Error("Unknown tool.");
  }
}
