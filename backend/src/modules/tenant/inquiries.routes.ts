import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq } from "drizzle-orm";
import type { AppEnv } from "../../types/context";
import { createDb } from "../../db";
import { tenantInquiries } from "../../db/schema/inquiries";
import { items } from "../../db/schema/items";
import { authMiddleware, requirePermission } from "../../middlewares/auth.middleware";
import { rateLimiter } from "../../security/rate-limiter";
import { generateUUID } from "../../security/crypto";
import { AppError } from "../../security/error-handler";

export const inquiriesRouter = new Hono<AppEnv>();

const ensuredInquiryDatabases = new WeakMap<object, Promise<void>>();

const INQUIRY_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS tenant_inquiries (
    id text PRIMARY KEY NOT NULL,
    tenant_id text NOT NULL,
    item_id text,
    item_title text,
    inquiry_type text DEFAULT 'SITE_VISIT' NOT NULL,
    customer_name text NOT NULL,
    customer_phone text NOT NULL,
    customer_email text,
    preferred_date text,
    preferred_time text,
    guests_count integer,
    pickup_point text,
    budget_kes integer,
    preferred_location text,
    property_type text,
    message text,
    status text DEFAULT 'NEW' NOT NULL,
    created_at integer DEFAULT (unixepoch()) NOT NULL,
    updated_at integer DEFAULT (unixepoch()) NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS tenant_inquiries_tenant_created_idx ON tenant_inquiries (tenant_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS tenant_inquiries_tenant_status_idx ON tenant_inquiries (tenant_id, status)`,
];

async function ensureInquiryTables(d1: D1Database): Promise<void> {
  const key = d1 as unknown as object;
  let pending = ensuredInquiryDatabases.get(key);
  if (!pending) {
    pending = (async () => {
      for (const sqlStmt of INQUIRY_SCHEMA_STATEMENTS) {
        await d1.prepare(sqlStmt).run();
      }
    })().catch((err) => {
      ensuredInquiryDatabases.delete(key);
      throw err;
    });
    ensuredInquiryDatabases.set(key, pending);
  }
  await pending;
}

const createInquirySchema = z.object({
  itemId: z.string().max(100).optional(),
  itemTitle: z.string().trim().max(200).optional(),
  inquiryType: z.enum(["SITE_VISIT", "PROPERTY_INQUIRY", "LEAD_REQUEST"]).default("SITE_VISIT"),
  customerName: z.string().trim().min(2, "Please enter your name.").max(100),
  customerPhone: z
    .string()
    .trim()
    .min(7, "Please enter a valid phone number.")
    .max(30)
    .refine((val) => /^\+?[0-9\s()-]{7,30}$/.test(val), {
      message: "Please enter a valid phone number.",
    }),
  customerEmail: z.union([z.string().trim().email(), z.literal("")]).optional(),
  preferredDate: z.string().trim().max(40).optional(),
  preferredTime: z.string().trim().max(40).optional(),
  guestsCount: z.number().int().min(1).max(20).optional(),
  pickupPoint: z.string().trim().max(160).optional(),
  budgetKes: z.number().int().min(0).max(2_000_000_000).optional(),
  preferredLocation: z.string().trim().max(160).optional(),
  propertyType: z.string().trim().max(100).optional(),
  message: z.string().trim().max(1000).optional(),
});

const updateInquiryStatusSchema = z.object({
  status: z.enum(["NEW", "CONTACTED", "SCHEDULED", "COMPLETED", "CLOSED"]),
});

// Public Storefront: Submit Site Visit Booking or Lead Request
inquiriesRouter.post(
  "/",
  rateLimiter({ max: 15, windowMs: 60 * 1000 }),
  zValidator("json", createInquirySchema),
  async (c) => {
    const tenant = c.get("tenant")!;
    const body = c.req.valid("json");
    if (!c.env?.DB) {
      throw new AppError("Database binding not initialized.", 500);
    }

    await ensureInquiryTables(c.env.DB);
    const db = createDb(c.env.DB);

    let resolvedItemId: string | null = null;
    let resolvedItemTitle: string | null = body.itemTitle || null;
    if (body.itemId) {
      const [foundItem] = await db
        .select({ id: items.id, title: items.title })
        .from(items)
        .where(and(eq(items.id, body.itemId), eq(items.tenantId, tenant.id)))
        .limit(1);
      if (foundItem) {
        resolvedItemId = foundItem.id;
        resolvedItemTitle = resolvedItemTitle || foundItem.title;
      }
    }

    const inquiryId = generateUUID();
    await db.insert(tenantInquiries).values({
      id: inquiryId,
      tenantId: tenant.id,
      itemId: resolvedItemId,
      itemTitle: resolvedItemTitle,
      inquiryType: body.inquiryType,
      customerName: body.customerName,
      customerPhone: body.customerPhone,
      customerEmail: body.customerEmail || null,
      preferredDate: body.preferredDate || null,
      preferredTime: body.preferredTime || null,
      guestsCount: body.guestsCount ?? null,
      pickupPoint: body.pickupPoint || null,
      budgetKes: body.budgetKes ?? null,
      preferredLocation: body.preferredLocation || null,
      propertyType: body.propertyType || null,
      message: body.message || null,
      status: "NEW",
    });

    return c.json(
      {
        success: true,
        message:
          body.inquiryType === "SITE_VISIT"
            ? "Site visit request received! Our team will confirm shortly."
            : "Inquiry submitted! An agent will reach out to you shortly.",
        data: {
          id: inquiryId,
          inquiryType: body.inquiryType,
          status: "NEW",
        },
      },
      201
    );
  }
);

// Merchant Admin: List Site Visits & Buyer Leads
inquiriesRouter.get(
  "/",
  authMiddleware(true),
  requirePermission("manage_orders", "manage_settings", "manage_products"),
  async (c) => {
    const tenant = c.get("tenant")!;
    if (!c.env?.DB) {
      throw new AppError("Database binding not initialized.", 500);
    }
    await ensureInquiryTables(c.env.DB);
    const db = createDb(c.env.DB);

    const rows = await db
      .select()
      .from(tenantInquiries)
      .where(eq(tenantInquiries.tenantId, tenant.id))
      .orderBy(desc(tenantInquiries.createdAt))
      .limit(100);

    return c.json({
      success: true,
      data: rows,
    });
  }
);

// Merchant Admin: Update Inquiry Status
inquiriesRouter.patch(
  "/:id",
  authMiddleware(true),
  requirePermission("manage_orders", "manage_settings", "manage_products"),
  zValidator("json", updateInquiryStatusSchema),
  async (c) => {
    const tenant = c.get("tenant")!;
    const inquiryId = c.req.param("id");
    const body = c.req.valid("json");
    if (!c.env?.DB) {
      throw new AppError("Database binding not initialized.", 500);
    }
    await ensureInquiryTables(c.env.DB);
    const db = createDb(c.env.DB);

    const [existing] = await db
      .select({ id: tenantInquiries.id })
      .from(tenantInquiries)
      .where(and(eq(tenantInquiries.id, inquiryId), eq(tenantInquiries.tenantId, tenant.id)))
      .limit(1);

    if (!existing) {
      throw new AppError("Inquiry not found.", 404, "INQUIRY_NOT_FOUND");
    }

    await db
      .update(tenantInquiries)
      .set({ status: body.status, updatedAt: new Date() })
      .where(and(eq(tenantInquiries.id, inquiryId), eq(tenantInquiries.tenantId, tenant.id)));

    return c.json({
      success: true,
      data: { id: inquiryId, status: body.status },
    });
  }
);
