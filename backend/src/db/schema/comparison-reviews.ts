import { desc, sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";
import { comparisonProducts } from "./price-comparisons";

export const comparisonReviews = sqliteTable("comparison_reviews", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull().references(() => comparisonProducts.id, { onDelete: "cascade" }),
  reviewerKey: text("reviewer_key").notNull(),
  displayName: text("display_name").notNull(),
  rating: integer("rating").notNull(),
  body: text("body").notNull(),
  status: text("status", { enum: ["PENDING", "APPROVED", "REJECTED"] }).notNull().default("PENDING"),
  createdAt: integer("created_at").notNull(),
  reviewedAt: integer("reviewed_at"),
}, table => ({
  reviewerUnique: unique().on(table.productId, table.reviewerKey),
  nameCheck: check("comparison_reviews_name_check",sql`length(${table.displayName}) BETWEEN 2 AND 60`),
  ratingCheck: check("comparison_reviews_rating_check",sql`typeof(${table.rating})='integer' AND ${table.rating} BETWEEN 1 AND 5`),
  bodyCheck: check("comparison_reviews_body_check",sql`length(${table.body}) BETWEEN 10 AND 1000`),
  statusCheck: check("comparison_reviews_status_check",sql`${table.status} IN ('PENDING','APPROVED','REJECTED')`),
  publicIdx: index("comparison_reviews_public_idx").on(table.productId,table.status,desc(table.createdAt),desc(table.id)),
  moderationIdx: index("comparison_reviews_moderation_idx").on(table.status,desc(table.createdAt),desc(table.id)),
}));
