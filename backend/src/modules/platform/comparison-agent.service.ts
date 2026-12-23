import { z } from "zod";
import { and, asc, desc, eq, like, sql } from "drizzle-orm";
import { createDb } from "../../db";
import { comparisonOffers, comparisonProducts, comparisonSubmissions } from "../../db/schema/price-comparisons";
import { generateUUID } from "../../security/crypto";
import { comparisonOfferSchema } from "./comparison-offer.schema";
import { getStaticCounties } from "./kenya-static-data";

type Db = ReturnType<typeof createDb>;

const agentOfferSchema = z.object({
  sellerName: z.string().trim().min(1).max(120),
  price: z.number().int().min(1).max(100_000_000),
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
  description: z.string().trim().min(1).max(3000),
  offers: z.array(agentOfferSchema).min(1).max(30),
}).strict();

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
] as const;

function offerValues(productId: string, offer: z.output<typeof agentOfferSchema>, sortOrder: number) {
  const now = new Date();
  return { id: generateUUID(), productId, sellerName: offer.sellerName, price: offer.price,
    offerType: offer.offerType, coverage: offer.coverage || "GLOBAL", countyId: offer.countyId || null,
    countyName: offer.countyName || null, locationName: offer.locationName || null,
    productUrl: offer.productUrl || null, address: offer.address || null, contactPhone: offer.contactPhone || null,
    delivery: offer.delivery, condition: offer.condition, sortOrder, createdAt: now, updatedAt: now };
}

export async function callAgentTool(db: Db, name: string, raw: unknown): Promise<unknown> {
  switch (name) {
    case "search_products": {
      const { query, limit } = agentTools[0].schema.parse(raw);
      const rows = await db.select({ id: comparisonProducts.id, title: comparisonProducts.title,
        status: comparisonProducts.status, slug: comparisonProducts.slug }).from(comparisonProducts)
        .where(like(comparisonProducts.title, "%" + query + "%"))
        .orderBy(desc(comparisonProducts.updatedAt)).limit(limit);
      return { products: rows };
    }
    case "get_product": {
      const { productId } = agentTools[1].schema.parse(raw);
      const [product] = await db.select().from(comparisonProducts).where(eq(comparisonProducts.id, productId)).limit(1);
      if (!product) throw new Error("Product not found.");
      const offers = await db.select().from(comparisonOffers).where(eq(comparisonOffers.productId, productId))
        .orderBy(asc(comparisonOffers.sortOrder));
      const { imageUrl, imageUrls, ...details } = product;
      return { product: { ...details, offers } };
    }
    case "create_product_drafts": {
      const { products } = agentTools[2].schema.parse(raw);
      const results = [];
      for (const product of products) {
        try {
        const [existing] = await db.select({ id: comparisonProducts.id, title: comparisonProducts.title, status: comparisonProducts.status })
          .from(comparisonProducts).where(sql`lower(${comparisonProducts.title}) = ${product.title.toLowerCase()}`).limit(1);
        if (existing) { results.push({ title: product.title, outcome: "EXISTS", product: existing }); continue; }
        const id = generateUUID();
        const slug = product.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) + "-" + id.slice(0, 8);
        const now = new Date();
        await db.batch([
          db.insert(comparisonProducts).values({ id, title: product.title, description: product.description, slug,
            status: "DRAFT", isFeatured: false, createdAt: now, updatedAt: now }),
          db.insert(comparisonOffers).values(product.offers.map((offer, index) => offerValues(id, offer, index))),
        ]);
        results.push({ title: product.title, outcome: "DRAFT_CREATED", productId: id });
        } catch {
          results.push({ title: product.title, outcome: "FAILED", message: "Could not save this draft. Search for it before retrying." });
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
      const ids = offers.map(() => generateUUID());
      await db.insert(comparisonSubmissions).values(offers.map((offer, index) => ({
        id: ids[index], productId, offerData: JSON.stringify(offer), contactEmail, status: "PENDING" as const,
      })));
      return { status: "PENDING", submissionIds: ids };
    }
    case "get_review_status": {
      const { submissionId } = agentTools[5].schema.parse(raw);
      const [submission] = await db.select({ id: comparisonSubmissions.id, productId: comparisonSubmissions.productId,
        status: comparisonSubmissions.status, createdAt: comparisonSubmissions.createdAt, reviewedAt: comparisonSubmissions.reviewedAt })
        .from(comparisonSubmissions).where(eq(comparisonSubmissions.id, submissionId)).limit(1);
      if (!submission) throw new Error("Submission not found.");
      return { submission };
    }
    default: throw new Error("Unknown tool.");
  }
}
