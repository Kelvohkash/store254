import { z } from "zod";
import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "../db/schema";
import { categories } from "../db/schema/categories";
import { attributeDefinitions } from "../db/schema/attributes";
import { generateUUID } from "../security/crypto";

export const REAL_ESTATE_PROPERTY_TYPES = [
  "houses",
  "apartments",
  "land",
  "commercial",
  "off-plan",
] as const;

export const REAL_ESTATE_TRANSACTION_TYPES = [
  "sale",
  "rent",
  "installment",
] as const;

export type RealEstatePropertyType = (typeof REAL_ESTATE_PROPERTY_TYPES)[number];
export type RealEstateTransactionType = (typeof REAL_ESTATE_TRANSACTION_TYPES)[number];

export const realEstateTemplateConfigSchema = z.object({
  propertyTypes: z
    .array(z.enum(REAL_ESTATE_PROPERTY_TYPES))
    .min(1, "Select at least one property type you offer.")
    .default(["houses", "apartments", "land"]),
  transactionTypes: z
    .array(z.enum(REAL_ESTATE_TRANSACTION_TYPES))
    .min(1, "Select at least one transaction type.")
    .default(["sale", "rent", "installment"]),
  trustSignals: z
    .object({
      readyTitleDeeds: z.boolean().default(true),
      verifiedProperties: z.boolean().default(true),
      freeSiteVisits: z.boolean().default(true),
      flexibleInstallments: z.boolean().default(true),
      ardhisasaVerified: z.boolean().default(true),
    })
    .default({}),
  agencyStats: z
    .object({
      yearsExperience: z.number().int().min(0).max(150).default(5),
      propertiesSold: z.number().int().min(0).max(100000).default(120),
      happyClients: z.number().int().min(0).max(100000).default(350),
    })
    .default({}),
  enableMpesaBookingFee: z.boolean().default(false),
  mpesaBookingFeeAmount: z.number().int().min(0).max(500000).default(0),
  featuredCounties: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
});

export type RealEstateTemplateConfig = z.infer<typeof realEstateTemplateConfigSchema>;

export const DEFAULT_REAL_ESTATE_CONFIG: RealEstateTemplateConfig =
  realEstateTemplateConfigSchema.parse({});

export function normalizeRealEstateTemplateConfig(raw: unknown): RealEstateTemplateConfig {
  const parsed = realEstateTemplateConfigSchema.safeParse(raw ?? {});
  if (parsed.success) {
    return {
      ...parsed.data,
      propertyTypes: Array.from(new Set(parsed.data.propertyTypes)),
      transactionTypes: Array.from(new Set(parsed.data.transactionTypes)),
    };
  }
  return DEFAULT_REAL_ESTATE_CONFIG;
}

interface CategoryBlueprint {
  slug: string;
  name: string;
  description: string;
  icon: string;
  displayOrder: number;
  children: Array<{
    slug: string;
    name: string;
    description: string;
    icon: string;
    displayOrder: number;
  }>;
}

const PROPERTY_TYPE_CATEGORIES: Record<RealEstatePropertyType, CategoryBlueprint> = {
  houses: {
    slug: "houses-villas",
    name: "Houses & Villas",
    description: "Family maisonettes, bungalows, gated townhouses, and luxury villas.",
    icon: "home",
    displayOrder: 1,
    children: [
      {
        slug: "maisonettes",
        name: "Maisonettes",
        description: "Multi-storey standalone and gated family homes.",
        icon: "home",
        displayOrder: 1,
      },
      {
        slug: "bungalows",
        name: "Bungalows",
        description: "Single-level residential homes on private compounds.",
        icon: "home",
        displayOrder: 2,
      },
      {
        slug: "townhouses-villas",
        name: "Gated Townhouses & Villas",
        description: "Executive homes inside controlled gated communities.",
        icon: "building-2",
        displayOrder: 3,
      },
    ],
  },
  apartments: {
    slug: "apartments-rentals",
    name: "Apartments & Bedsitters",
    description: "Modern 1, 2, 3-bedroom apartments, studios, and bedsitters.",
    icon: "building",
    displayOrder: 2,
    children: [
      {
        slug: "apartments-1-3br",
        name: "1-3 Bedroom Apartments",
        description: "Contemporary apartments for sale and monthly rent.",
        icon: "building",
        displayOrder: 1,
      },
      {
        slug: "bedsitters-studios",
        name: "Bedsitters & Studios",
        description: "Affordable studio units and bedsitters near transit corridors.",
        icon: "door-open",
        displayOrder: 2,
      },
    ],
  },
  land: {
    slug: "land-plots",
    name: "Land & Plots",
    description: "Titled 50x100 residential plots, commercial land, and acreage.",
    icon: "map-pinned",
    displayOrder: 3,
    children: [
      {
        slug: "50x100-plots",
        name: "50x100 Residential Plots",
        description: "Eighth-acre plots with ready freehold title deeds and beacons.",
        icon: "map",
        displayOrder: 1,
      },
      {
        slug: "commercial-plots",
        name: "Commercial Plots",
        description: "Highway frontage and urban commercial development parcels.",
        icon: "landmark",
        displayOrder: 2,
      },
      {
        slug: "acreage-farmland",
        name: "Acreage & Agricultural Land",
        description: "1-acre to multi-acre parcels for farming, ranches, or estates.",
        icon: "trees",
        displayOrder: 3,
      },
    ],
  },
  commercial: {
    slug: "commercial-spaces",
    name: "Commercial Spaces",
    description: "Office suites, retail shops, stalls, and industrial godowns.",
    icon: "briefcase",
    displayOrder: 4,
    children: [
      {
        slug: "office-suites",
        name: "Office Suites",
        description: "Fitted and open-plan commercial office floors.",
        icon: "building-2",
        displayOrder: 1,
      },
      {
        slug: "retail-shops-godowns",
        name: "Shops & Godowns",
        description: "High-footfall retail shops and logistics warehouses.",
        icon: "warehouse",
        displayOrder: 2,
      },
    ],
  },
  "off-plan": {
    slug: "off-plan-projects",
    name: "Off-Plan Projects",
    description: "Milestone-backed ongoing developments with flexible stage payments.",
    icon: "hard-hat",
    displayOrder: 5,
    children: [
      {
        slug: "ongoing-developments",
        name: "Ongoing Developments",
        description: "Reserve early with flexible developer installment plans.",
        icon: "compass",
        displayOrder: 1,
      },
    ],
  },
};

interface AttributeBlueprint {
  code: string;
  name: string;
  type: "TEXT" | "NUMBER" | "SELECT" | "MULTISELECT" | "BOOLEAN" | "RANGE";
  options: string[];
  unit: string | null;
  isFilterable: boolean;
  isRequired: boolean;
  displayOrder: number;
}

export interface RealEstateTuneSummary {
  categoriesProvisioned: number;
  attributesProvisioned: number;
  config: RealEstateTemplateConfig;
}

/**
 * Provisions or reconciles categories and filterable property attribute definitions
 * in D1 based strictly on the real estate agency's selected property & transaction types.
 */
export async function tuneRealEstateBackend(
  db: DrizzleD1Database<typeof schema>,
  tenantId: string,
  rawConfig: unknown
): Promise<RealEstateTuneSummary> {
  const config = normalizeRealEstateTemplateConfig(rawConfig);
  const selectedPropTypes = new Set<RealEstatePropertyType>(config.propertyTypes);
  const selectedTxTypes = new Set<RealEstateTransactionType>(config.transactionTypes);

  const existingCategories = await db
    .select()
    .from(categories)
    .where(eq(categories.tenantId, tenantId));

  const catBySlug = new Map(existingCategories.map((c) => [c.slug, c]));
  let categoriesProvisioned = 0;

  for (const propType of config.propertyTypes) {
    const bp = PROPERTY_TYPE_CATEGORIES[propType];
    if (!bp) continue;

    let parent = catBySlug.get(bp.slug);
    if (!parent) {
      const parentId = generateUUID();
      await db.insert(categories).values({
        id: parentId,
        tenantId,
        parentId: null,
        name: bp.name,
        slug: bp.slug,
        description: bp.description,
        icon: bp.icon,
        displayOrder: bp.displayOrder,
        isActive: true,
      });
      parent = {
        id: parentId,
        tenantId,
        parentId: null,
        name: bp.name,
        slug: bp.slug,
        description: bp.description,
        icon: bp.icon,
        displayOrder: bp.displayOrder,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      catBySlug.set(bp.slug, parent);
      categoriesProvisioned += 1;
    } else if (!parent.isActive) {
      await db
        .update(categories)
        .set({ isActive: true, updatedAt: new Date() })
        .where(and(eq(categories.id, parent.id), eq(categories.tenantId, tenantId)));
    }

    for (const childBp of bp.children) {
      const existingChild = catBySlug.get(childBp.slug);
      if (!existingChild) {
        const childId = generateUUID();
        await db.insert(categories).values({
          id: childId,
          tenantId,
          parentId: parent.id,
          name: childBp.name,
          slug: childBp.slug,
          description: childBp.description,
          icon: childBp.icon,
          displayOrder: childBp.displayOrder,
          isActive: true,
        });
        catBySlug.set(childBp.slug, {
          id: childId,
          tenantId,
          parentId: parent.id,
          name: childBp.name,
          slug: childBp.slug,
          description: childBp.description,
          icon: childBp.icon,
          displayOrder: childBp.displayOrder,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        categoriesProvisioned += 1;
      } else if (!existingChild.isActive) {
        await db
          .update(categories)
          .set({ isActive: true, updatedAt: new Date() })
          .where(and(eq(categories.id, existingChild.id), eq(categories.tenantId, tenantId)));
      }
    }
  }

  // Build attribute blueprints tailored strictly to the agency's selections
  const txOptions: string[] = [];
  if (selectedTxTypes.has("sale")) txOptions.push("For Sale");
  if (selectedTxTypes.has("rent")) txOptions.push("For Rent");
  if (selectedTxTypes.has("installment")) txOptions.push("Installment Plan");
  if (txOptions.length === 0) txOptions.push("For Sale");

  const attrBlueprints: AttributeBlueprint[] = [
    {
      code: "transaction_type",
      name: "Listing Type",
      type: "SELECT",
      options: txOptions,
      unit: null,
      isFilterable: true,
      isRequired: false,
      displayOrder: 1,
    },
    {
      code: "location",
      name: "County / Town / Estate",
      type: "TEXT",
      options: [],
      unit: null,
      isFilterable: true,
      isRequired: false,
      displayOrder: 2,
    },
    {
      code: "title_status",
      name: "Title / Verification",
      type: "SELECT",
      options: [
        "Ready Title Deed",
        "Controlled Development",
        "Freehold Title",
        "Leasehold Title",
        "Mother Title",
        "Verified Landlord",
      ],
      unit: null,
      isFilterable: true,
      isRequired: false,
      displayOrder: 3,
    },
  ];

  const hasResidentialUnits =
    selectedPropTypes.has("houses") ||
    selectedPropTypes.has("apartments") ||
    selectedPropTypes.has("off-plan");

  if (hasResidentialUnits) {
    attrBlueprints.push(
      {
        code: "bedrooms",
        name: "Bedrooms",
        type: "SELECT",
        options: ["Bedsitter", "1", "2", "3", "4", "5+"],
        unit: null,
        isFilterable: true,
        isRequired: false,
        displayOrder: 4,
      },
      {
        code: "bathrooms",
        name: "Bathrooms",
        type: "NUMBER",
        options: [],
        unit: null,
        isFilterable: true,
        isRequired: false,
        displayOrder: 5,
      },
      {
        code: "area_sqm",
        name: "Plinth Area",
        type: "NUMBER",
        options: [],
        unit: "sqm",
        isFilterable: false,
        isRequired: false,
        displayOrder: 6,
      },
      {
        code: "parking_spaces",
        name: "Parking Spaces",
        type: "NUMBER",
        options: [],
        unit: null,
        isFilterable: false,
        isRequired: false,
        displayOrder: 7,
      }
    );
  }

  if (selectedPropTypes.has("land")) {
    attrBlueprints.push(
      {
        code: "plot_size",
        name: "Plot Size",
        type: "SELECT",
        options: [
          "50x100 ft (1/8 Acre)",
          "1/4 Acre (100x100 ft)",
          "1/2 Acre",
          "1 Acre",
          "5 Acres",
          "10+ Acres",
        ],
        unit: null,
        isFilterable: true,
        isRequired: false,
        displayOrder: 8,
      },
      {
        code: "title_type",
        name: "Title Type",
        type: "SELECT",
        options: ["Freehold", "Leasehold", "Mother Title", "Share Certificate"],
        unit: null,
        isFilterable: true,
        isRequired: false,
        displayOrder: 9,
      },
      {
        code: "zoning",
        name: "Land Zoning",
        type: "SELECT",
        options: ["Residential", "Commercial", "Agricultural", "Mixed-Use", "Industrial"],
        unit: null,
        isFilterable: true,
        isRequired: false,
        displayOrder: 10,
      }
    );
  }

  if (selectedPropTypes.has("commercial")) {
    attrBlueprints.push(
      {
        code: "commercial_type",
        name: "Commercial Space Type",
        type: "SELECT",
        options: ["Office Suite", "Retail Shop", "Godown / Warehouse", "Commercial Complex"],
        unit: null,
        isFilterable: true,
        isRequired: false,
        displayOrder: 11,
      },
      {
        code: "floor_area_sqft",
        name: "Floor Area",
        type: "NUMBER",
        options: [],
        unit: "sq.ft",
        isFilterable: false,
        isRequired: false,
        displayOrder: 12,
      }
    );
  }

  if (selectedTxTypes.has("installment") || selectedPropTypes.has("land") || selectedPropTypes.has("off-plan")) {
    attrBlueprints.push({
      code: "payment_plan",
      name: "Payment Plan",
      type: "TEXT",
      options: [],
      unit: null,
      isFilterable: false,
      isRequired: false,
      displayOrder: 13,
    });
  }

  const existingAttrs = await db
    .select()
    .from(attributeDefinitions)
    .where(eq(attributeDefinitions.tenantId, tenantId));

  const attrByCode = new Map(existingAttrs.map((a) => [a.code, a]));
  let attributesProvisioned = 0;

  for (const bp of attrBlueprints) {
    const existing = attrByCode.get(bp.code);
    if (!existing) {
      await db.insert(attributeDefinitions).values({
        id: generateUUID(),
        tenantId,
        categoryId: null,
        code: bp.code,
        name: bp.name,
        type: bp.type,
        options: bp.options,
        unit: bp.unit,
        isFilterable: bp.isFilterable,
        isRequired: bp.isRequired,
        displayOrder: bp.displayOrder,
      });
      attributesProvisioned += 1;
    } else if (bp.code === "transaction_type") {
      await db
        .update(attributeDefinitions)
        .set({ options: bp.options, updatedAt: new Date() })
        .where(eq(attributeDefinitions.id, existing.id));
    }
  }

  return {
    categoriesProvisioned,
    attributesProvisioned,
    config,
  };
}
