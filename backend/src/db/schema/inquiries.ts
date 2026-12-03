import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { tenants } from "./tenants";
import { items } from "./items";

export const tenantInquiries = sqliteTable(
  "tenant_inquiries",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    itemId: text("item_id").references(() => items.id, { onDelete: "set null" }),
    itemTitle: text("item_title"),
    inquiryType: text("inquiry_type", {
      enum: ["SITE_VISIT", "PROPERTY_INQUIRY", "LEAD_REQUEST"],
    })
      .notNull()
      .default("SITE_VISIT"),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerEmail: text("customer_email"),
    preferredDate: text("preferred_date"),
    preferredTime: text("preferred_time"),
    guestsCount: integer("guests_count"),
    pickupPoint: text("pickup_point"),
    budgetKes: integer("budget_kes"),
    preferredLocation: text("preferred_location"),
    propertyType: text("property_type"),
    message: text("message"),
    status: text("status", {
      enum: ["NEW", "CONTACTED", "SCHEDULED", "COMPLETED", "CLOSED"],
    })
      .notNull()
      .default("NEW"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    tenantCreatedIdx: index("tenant_inquiries_tenant_created_idx").on(
      table.tenantId,
      table.createdAt
    ),
    tenantStatusIdx: index("tenant_inquiries_tenant_status_idx").on(
      table.tenantId,
      table.status
    ),
  })
);

export type TenantInquiry = typeof tenantInquiries.$inferSelect;
export type NewTenantInquiry = typeof tenantInquiries.$inferInsert;
