import { Hono } from "hono";
import { z } from "zod";
import { bodyLimit } from "hono/body-limit";
import { zValidator } from "@hono/zod-validator";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { AppEnv } from "../../types/context";
import { createDb } from "../../db";
import { comparisonProductRequests, comparisonProducts } from "../../db/schema/price-comparisons";
import { generateUUID } from "../../security/crypto";
import { AppError } from "../../security/error-handler";
import { rateLimiter } from "../../security/rate-limiter";

const textField = (max: number) => z.string().trim().min(1).max(max)
  .refine(v => !/[\u0000-\u001f\u007f]/u.test(v), "Enter a single line of text.");
const href = z.string().trim().min(1).max(2048).transform((value, ctx) => {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("not a public link");
    }
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || /^(?:gclid|fbclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid public product URL." });
    return z.NEVER;
  }
});

const productRequestSchema = z.object({
  title: textField(160), brand: textField(80), model: textField(100), variant: textField(120).optional(),
  category: textField(100), sellerName: textField(120), price: z.number().int().min(1).max(100_000_000),
  condition: z.enum(["NEW", "REFURBISHED", "USED", "UNSPECIFIED"]).default("UNSPECIFIED"),
  delivery: z.enum(["YES", "NO", "UNSPECIFIED"]).default("UNSPECIFIED"),
  productUrl: href.optional(), phone: textField(32).optional(), location: textField(240).optional(),
  contactEmail: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
}).strict().refine(request => Boolean(request.productUrl || request.phone), {
  message: "Provide a public product link or a phone number.", path: ["productUrl"],
});

const maxBody = bodyLimit({
  maxSize: 8192,
  onError: c => c.json({ success: false, error: { code: "REQUEST_TOO_LARGE", message: "Request is too large." } }, 413),
});

async function requestKey(input: z.infer<typeof productRequestSchema>): Promise<string> {
  const keyText = (s: string | undefined) => (s ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
  const url = input.productUrl ? new URL(input.productUrl) : null;
  url?.searchParams.sort();
  // Stable exact-offer retry key; seller contact changes are not collapsed across people.
  const data = JSON.stringify([
    keyText(input.brand), keyText(input.model), keyText(input.variant), keyText(input.sellerName),
    input.price, input.condition, input.delivery, url?.href ?? "", keyText(input.phone),
    keyText(input.location), input.contactEmail,
  ]);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

export const comparisonProductRequestsRouter = new Hono<AppEnv>();

comparisonProductRequestsRouter.post("/", maxBody,
  rateLimiter({ max: 5, windowMs: 15 * 60_000, accountKeyFields: ["contactEmail"] }),
  zValidator("json", productRequestSchema, (result, c) => {
    if (!result.success) return c.json({
      success: false, error: { code: "INVALID_PRODUCT_REQUEST", message: "Check the product, price, and seller contact details." },
    }, 400);
  }), async c => {
    if (!c.env?.DB) throw new AppError("Database not ready", 500);
    const db = createDb(c.env.DB);
    const input = c.req.valid("json");
    const dedupeKey = await requestKey(input);
    const [created] = await db.insert(comparisonProductRequests)
      .values({ ...input, id: generateUUID(), dedupeKey })
      .onConflictDoNothing({ target: comparisonProductRequests.dedupeKey })
      .returning({ id: comparisonProductRequests.id });
    c.header("Cache-Control", "no-store");
    if (created) return c.json({ success: true, data: { id: created.id, status: "PENDING" as const } }, 201);
    const [existing] = await db.select({ id: comparisonProductRequests.id }).from(comparisonProductRequests)
      .where(eq(comparisonProductRequests.dedupeKey, dedupeKey)).limit(1);
    if (!existing) throw new AppError("The request could not be confirmed. Please retry.", 503);
    return c.json({ success: true, data: { id: existing.id, status: "RECEIVED" as const, duplicate: true } }, 200);
  });

export const adminComparisonProductRequestsRouter = new Hono<AppEnv>();

// Mount only behind the authenticated Super Admin router.
adminComparisonProductRequestsRouter.get("/", async c => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const rows = await createDb(c.env.DB).select({
    id: comparisonProductRequests.id, title: comparisonProductRequests.title, brand: comparisonProductRequests.brand,
    model: comparisonProductRequests.model, variant: comparisonProductRequests.variant, category: comparisonProductRequests.category,
    sellerName: comparisonProductRequests.sellerName, price: comparisonProductRequests.price, condition: comparisonProductRequests.condition,
    delivery: comparisonProductRequests.delivery, productUrl: comparisonProductRequests.productUrl, phone: comparisonProductRequests.phone,
    location: comparisonProductRequests.location, contactEmail: comparisonProductRequests.contactEmail,
    status: comparisonProductRequests.status, createdAt: comparisonProductRequests.createdAt,
  }).from(comparisonProductRequests).where(eq(comparisonProductRequests.status, "PENDING"))
    .orderBy(desc(comparisonProductRequests.createdAt), asc(comparisonProductRequests.id)).limit(100);
  c.header("Cache-Control", "no-store");
  return c.json({ success: true, data: rows });
});

const review = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("REJECT") }).strict(),
  z.object({ decision: z.literal("APPROVE"), productId: z.string().trim().min(1).max(64) }).strict(),
]);

adminComparisonProductRequestsRouter.post("/:id/review", maxBody, zValidator("json", review), async c => {
  if (!c.env?.DB) throw new AppError("Database not ready", 500);
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  const decision = c.req.valid("json");
  const status = decision.decision === "APPROVE" ? "APPROVED" as const : "REJECTED" as const;
  const productId = decision.decision === "APPROVE" ? decision.productId : null;

  // The admin verifies the exact match; the DB must still see that product as a draft or published.
  // This only resolves the request. It never mutates the product or publishes seller details.
  const match = productId ? sql`exists (select 1 from ${comparisonProducts}
      where ${comparisonProducts.id} = ${productId}
        and ${comparisonProducts.status} in ('DRAFT','PUBLISHED'))` : undefined;
  const [updated] = await db.update(comparisonProductRequests).set({ status, productId, reviewedAt: new Date() })
    .where(and(eq(comparisonProductRequests.id, id), eq(comparisonProductRequests.status, "PENDING"), match))
    .returning({ id: comparisonProductRequests.id, status: comparisonProductRequests.status, productId: comparisonProductRequests.productId });
  c.header("Cache-Control", "no-store");
  if (updated) return c.json({ success: true, data: updated });
  const [stored] = await db.select({
    id: comparisonProductRequests.id, status: comparisonProductRequests.status, productId: comparisonProductRequests.productId,
  }).from(comparisonProductRequests).where(eq(comparisonProductRequests.id, id)).limit(1);
  if (!stored) return c.json({ success: false, error: { message: "Product request not found." } }, 404);
  if (stored.status === status && stored.productId === productId) return c.json({ success: true, data: stored });
  if (stored.status !== "PENDING") {
    return c.json({ success: false, error: { message: "Product request was already reviewed." } }, 409);
  }
  return c.json({ success: false, error: { message: "Select an existing draft or published product first." } }, 409);
});
