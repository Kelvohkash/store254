import { and, asc, eq, isNull, ne, or, sql, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import type { createDb } from "../../db";
import { comparisonProducts } from "../../db/schema/price-comparisons";

type Db = ReturnType<typeof createDb>;
const identityField = (max: number) => z.string().trim().max(max)
  .refine(v => !/[\u0000-\u001f\u007f]/u.test(v), "Use a single line of text.").nullable().optional();

export const comparisonIdentityShape = {
  brand: identityField(80),
  model: identityField(100),
  variant: identityField(120),
};

type Identity = { brand?: string | null; model?: string | null; variant?: string | null };

export function validateComparisonIdentity(input: Identity, ctx: z.RefinementCtx): void {
  if (Boolean(input.brand) !== Boolean(input.model) || (input.variant && (!input.brand || !input.model))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["model"], message: "Provide both the brand and exact manufacturer model before adding a variant." });
  }
}

export function hasComparisonIdentityInput(input: Identity): boolean {
  return input.brand !== undefined || input.model !== undefined || input.variant !== undefined;
}

export function comparisonIdentityValues(input: Identity) {
  const brand = input.brand?.trim() || null;
  const model = input.model?.trim() || null;
  const variant = input.variant?.trim() || null;
  const normalize = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
  const canonicalKey = brand && model
    ? JSON.stringify([normalize(brand), normalize(model), variant ? normalize(variant) : ""])
    : null;
  return { brand, model, variant, canonicalKey };
}

export function normalizedComparisonTitle(value: string): string {
  // Mirrors SQLite's ASCII lower(), and the migration's whitespace normalization.
  return value.replace(/[\t\n\r ]+/g, " ").replace(/^ | $/g, "").replace(/[A-Z]/g, char => char.toLowerCase());
}

function normalizedTitleSql(value: SQLWrapper) {
  // Identical to the indexed expression and guards in migration 0026.
  return sql`lower(replace(replace(replace(replace(replace(replace(replace(replace(trim(replace(replace(replace(${value}, char(9), ' '), char(10), ' '), char(13), ' ')), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '))`;
}

export async function findComparisonDuplicate(db: Db, title: string, canonicalKey: string | null,
  excludedId?: string, checkTitle = true) {
  const exactIdentity = canonicalKey === null ? undefined : eq(comparisonProducts.canonicalKey, canonicalKey);
  const normalizedTitle = sql`${normalizedTitleSql(comparisonProducts.title)} = ${normalizedComparisonTitle(title)}`;
  const fallback = checkTitle
    ? canonicalKey === null ? normalizedTitle : and(normalizedTitle, isNull(comparisonProducts.canonicalKey))
    : undefined;
  if (!exactIdentity && !fallback) return undefined;
  const [found] = await db.select({
    id: comparisonProducts.id, title: comparisonProducts.title, status: comparisonProducts.status, slug: comparisonProducts.slug,
    brand: comparisonProducts.brand, model: comparisonProducts.model, variant: comparisonProducts.variant,
  }).from(comparisonProducts)
    .where(and(excludedId ? ne(comparisonProducts.id, excludedId) : undefined, or(exactIdentity, fallback)))
    .orderBy(asc(comparisonProducts.id)).limit(1);
  return found;
}
