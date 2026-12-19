import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";

export const comparisonCategories = sqliteTable("comparison_categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  filters: text("filters").notNull().default("[]"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
}, (table) => ({ slugUnique: uniqueIndex("comparison_categories_slug_unique").on(table.slug) }));

export const comparisonProducts = sqliteTable(
  "comparison_products",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    slug: text("slug"),
    categoryId: text("category_id"),
    attributes: text("attributes").notNull().default("{}"),
    imageUrl: text("image_url"),
    marketPrice: integer("market_price"),
    status: text("status", { enum: ["DRAFT", "PUBLISHED", "ARCHIVED"] })
      .notNull()
      .default("DRAFT"),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  },
  (table) => ({
    statusFeaturedIdx: index("comparison_products_status_featured_idx").on(table.status, table.isFeatured),
    slugUnique: uniqueIndex("comparison_products_slug_unique").on(table.slug),
  })
);

export const comparisonOffers = sqliteTable(
  "comparison_offers",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => comparisonProducts.id, { onDelete: "cascade" }),
    sellerName: text("seller_name").notNull(),
    price: integer("price").notNull(),
    offerType: text("offer_type", { enum: ["ONLINE", "PHYSICAL", "BOTH"] }).notNull(),
    productUrl: text("product_url"),
    address: text("address"),
    contactPhone: text("contact_phone"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  },
  (table) => ({
    productIdx: index("comparison_offers_product_idx").on(table.productId, table.sortOrder),
  })
);

export type ComparisonProduct = typeof comparisonProducts.$inferSelect;
export type ComparisonOffer = typeof comparisonOffers.$inferSelect;
