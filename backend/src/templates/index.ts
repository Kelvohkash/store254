import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "../db/schema";
import type { BusinessTypeValue } from "../config/business-types";
import {
  DEFAULT_REAL_ESTATE_CONFIG,
  normalizeRealEstateTemplateConfig,
  realEstateTemplateConfigSchema,
  tuneRealEstateBackend,
  type RealEstateTemplateConfig,
  type RealEstateTuneSummary,
} from "./real-estate";
import {
  DEFAULT_RENTALS_CONFIG,
  normalizeRentalsTemplateConfig,
  rentalsTemplateConfigSchema,
  tuneRentalsBackend,
  resolveAutoCategoryForListing,
  type RentalsTemplateConfig,
} from "./rentals";

export const SUPPORTED_TEMPLATE_IDS = ["real-estate", "rentals"] as const;
export type TemplateId = (typeof SUPPORTED_TEMPLATE_IDS)[number];

export {
  DEFAULT_REAL_ESTATE_CONFIG,
  normalizeRealEstateTemplateConfig,
  realEstateTemplateConfigSchema,
  tuneRealEstateBackend,
  type RealEstateTemplateConfig,
  type RealEstateTuneSummary,
  DEFAULT_RENTALS_CONFIG,
  normalizeRentalsTemplateConfig,
  rentalsTemplateConfigSchema,
  tuneRentalsBackend,
  resolveAutoCategoryForListing,
  type RentalsTemplateConfig,
};

export function resolveTemplateIdForBusinessType(
  businessType: BusinessTypeValue | string,
  explicitTemplateId?: string | null
): TemplateId | null {
  if (explicitTemplateId === "rentals") return "rentals";
  if (explicitTemplateId === "real-estate" || businessType === "REAL_ESTATE") {
    return "real-estate";
  }
  return null;
}

export async function tuneTemplateBackendForTenant(
  db: DrizzleD1Database<typeof schema>,
  tenantId: string,
  templateId: TemplateId,
  rawConfig: unknown
): Promise<{ categoriesProvisioned: number; attributesProvisioned: number } | null> {
  if (templateId === "real-estate") {
    return tuneRealEstateBackend(db, tenantId, rawConfig);
  }
  if (templateId === "rentals") {
    return tuneRentalsBackend(db, tenantId, rawConfig);
  }
  return null;
}
