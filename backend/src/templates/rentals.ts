import { z } from "zod";
import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "../db/schema";
import { categories } from "../db/schema/categories";
import { attributeDefinitions } from "../db/schema/attributes";
import { generateUUID } from "../security/crypto";

export const RENTAL_PRIMARY_TYPES = [
  "residential",
  "commercial",
  "mixed-use",
] as const;

export const RESIDENTIAL_RENTAL_UNIT_TYPES = [
  "single-room-shared",
  "single-room-ensuite",
  "double-room",
  "bedsitter",
  "1br",
  "2br",
  "3br",
  "4br-plus",
  "maisonette",
  "bungalow",
  "townhouse",
  "sq",
] as const;

export const COMMERCIAL_RENTAL_UNIT_TYPES = [
  "shop-stall-kiosk",
  "office-suite",
  "warehouse-godown",
  "workshop-industrial",
  "eatery-hall-showroom",
] as const;

export const RENTAL_UNIT_TYPES = [
  ...RESIDENTIAL_RENTAL_UNIT_TYPES,
  ...COMMERCIAL_RENTAL_UNIT_TYPES,
] as const;

export const RENTAL_PRICING_MODES = [
  "monthly-ksh",
  "per-sqft-ksh",
  "negotiable",
] as const;

export const RENTAL_DEPOSIT_STRUCTURES = [
  "1-month",
  "2-months",
  "no-deposit",
  "water-electricity-deposit",
  "custom",
] as const;

export const RENTAL_AVAILABILITY_STATUSES = [
  "vacant-now",
  "next-month",
  "units-remaining",
  "occupied",
] as const;

export type RentalPrimaryType = (typeof RENTAL_PRIMARY_TYPES)[number];
export type RentalUnitType = (typeof RENTAL_UNIT_TYPES)[number];

export const rentalsTemplateConfigSchema = z.object({
  primaryRentalTypes: z
    .array(z.enum(RENTAL_PRIMARY_TYPES))
    .min(1, "Select at least one rental focus (Residential, Commercial, or Mixed-Use).")
    .default(["residential", "commercial"]),
  residentialUnitTypes: z
    .array(z.enum(RESIDENTIAL_RENTAL_UNIT_TYPES))
    .default([...RESIDENTIAL_RENTAL_UNIT_TYPES]),
  commercialUnitTypes: z
    .array(z.enum(COMMERCIAL_RENTAL_UNIT_TYPES))
    .default([...COMMERCIAL_RENTAL_UNIT_TYPES]),
  showAvailabilityBadges: z.boolean().default(true),
  allowNegotiablePricing: z.boolean().default(true),
});

export type RentalsTemplateConfig = z.infer<typeof rentalsTemplateConfigSchema>;

export const DEFAULT_RENTALS_CONFIG: RentalsTemplateConfig =
  rentalsTemplateConfigSchema.parse({});

export function normalizeRentalsTemplateConfig(raw: unknown): RentalsTemplateConfig {
  const parsed = rentalsTemplateConfigSchema.safeParse(raw ?? {});
  if (parsed.success) {
    return {
      ...parsed.data,
      primaryRentalTypes: Array.from(new Set(parsed.data.primaryRentalTypes)),
      residentialUnitTypes: Array.from(new Set(parsed.data.residentialUnitTypes)),
      commercialUnitTypes: Array.from(new Set(parsed.data.commercialUnitTypes)),
    };
  }
  return DEFAULT_RENTALS_CONFIG;
}

interface RentalCategorySeed {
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

const RENTAL_CATEGORY_BLUEPRINTS: Record<RentalPrimaryType, RentalCategorySeed> = {
  residential: {
    slug: "residential-rentals",
    name: "Residential Rentals",
    description: "Single rooms, double rooms, bedsitters, 1BR-4BR+ apartments, and family homes for rent.",
    icon: "home",
    displayOrder: 1,
    children: [
      {
        slug: "single-double-rooms",
        name: "Single & Double Rooms",
        description: "Shared or ensuite single rooms and spacious double rooms.",
        icon: "door-open",
        displayOrder: 1,
      },
      {
        slug: "bedsitters-studios",
        name: "Bedsitters & Studios",
        description: "Self-contained studio rooms with kitchenette and bathroom.",
        icon: "bed",
        displayOrder: 2,
      },
      {
        slug: "1br-2br-rentals",
        name: "1BR & 2BR Apartments",
        description: "One and two bedroom residential rental units.",
        icon: "building",
        displayOrder: 3,
      },
      {
        slug: "3br-4br-homes-rent",
        name: "3BR, 4BR+ & Family Homes",
        description: "Multi-bedroom apartments, maisonettes, bungalows, townhouses, and SQs.",
        icon: "home",
        displayOrder: 4,
      },
    ],
  },
  commercial: {
    slug: "commercial-rentals",
    name: "Commercial Rentals",
    description: "Shops, stalls, offices, warehouses, godowns, workshops, and showrooms for lease.",
    icon: "briefcase",
    displayOrder: 2,
    children: [
      {
        slug: "shops-stalls-kiosks",
        name: "Retail Shops, Stalls & Kiosks",
        description: "High-footfall retail shops, market stalls, and commercial kiosks.",
        icon: "store",
        displayOrder: 1,
      },
      {
        slug: "offices-suites-rent",
        name: "Office Spaces & Suites",
        description: "Serviced and open-plan commercial offices.",
        icon: "building-2",
        displayOrder: 2,
      },
      {
        slug: "warehouses-godowns-rent",
        name: "Warehouses, Godowns & Workshops",
        description: "Godowns, storage units, workshops, and light industrial spaces.",
        icon: "warehouse",
        displayOrder: 3,
      },
      {
        slug: "eateries-showrooms-rent",
        name: "Eateries, Retail Halls & Showrooms",
        description: "Hospitality spaces, restaurants, retail halls, and showrooms.",
        icon: "utensils",
        displayOrder: 4,
      },
    ],
  },
  "mixed-use": {
    slug: "mixed-use-rentals",
    name: "Mixed-Use Rentals",
    description: "Combined commercial ground-floor and residential upper-floor units.",
    icon: "layers",
    displayOrder: 3,
    children: [],
  },
};

export async function tuneRentalsBackend(
  db: DrizzleD1Database<typeof schema>,
  tenantId: string,
  rawConfig: unknown
): Promise<{
  categoriesProvisioned: number;
  attributesProvisioned: number;
  config: RentalsTemplateConfig;
}> {
  const config = normalizeRentalsTemplateConfig(rawConfig);
  const existingCategories = await db
    .select()
    .from(categories)
    .where(eq(categories.tenantId, tenantId));
  const catBySlug = new Map(existingCategories.map((c) => [c.slug, c]));
  let categoriesProvisioned = 0;

  for (const primaryType of config.primaryRentalTypes) {
    const bp = RENTAL_CATEGORY_BLUEPRINTS[primaryType];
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
    }

    for (const childBp of bp.children) {
      if (!catBySlug.has(childBp.slug)) {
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
      }
    }
  }

  const existingAttrs = await db
    .select()
    .from(attributeDefinitions)
    .where(eq(attributeDefinitions.tenantId, tenantId));
  const attrByCode = new Map(existingAttrs.map((a) => [a.code, a]));
  let attributesProvisioned = 0;

  const rentalAttrs = [
    {
      code: "rental_primary_type",
      name: "Rental Category",
      type: "SELECT" as const,
      options: ["Residential", "Commercial", "Mixed-Use"],
      unit: null,
      isFilterable: true,
      displayOrder: 1,
    },
    {
      code: "rental_unit_type",
      name: "Unit / Space Type",
      type: "SELECT" as const,
      options: [
        "Single Room (Shared)",
        "Single Room (Ensuite)",
        "Double Room",
        "Bedsitter",
        "1 Bedroom (1BR)",
        "2 Bedroom (2BR)",
        "3 Bedroom (3BR)",
        "4 Bedroom+ (4BR+)",
        "Maisonette / Bungalow / Townhouse / SQ",
        "Retail Shop / Stall / Kiosk",
        "Office Space / Suite",
        "Warehouse / Godown / Storage",
        "Workshop / Light Industrial",
        "Eatery / Retail Hall / Showroom",
      ],
      unit: null,
      isFilterable: true,
      displayOrder: 2,
    },
    {
      code: "availability_status",
      name: "Availability",
      type: "SELECT" as const,
      options: ["Vacant Now", "Available Next Month", "Units Remaining"],
      unit: null,
      isFilterable: true,
      displayOrder: 3,
    },
    {
      code: "deposit_structure",
      name: "Deposit Terms",
      type: "SELECT" as const,
      options: [
        "1 Month Deposit",
        "2 Months Deposit",
        "No Deposit",
        "Water & Electricity Deposit",
        "Custom",
      ],
      unit: null,
      isFilterable: true,
      displayOrder: 4,
    },
    {
      code: "location",
      name: "Estate / Town / Road",
      type: "TEXT" as const,
      options: [],
      unit: null,
      isFilterable: true,
      displayOrder: 5,
    },
  ];

  for (const bp of rentalAttrs) {
    if (!attrByCode.has(bp.code)) {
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
        isRequired: false,
        displayOrder: bp.displayOrder,
      });
      attributesProvisioned += 1;
    }
  }

  return {
    categoriesProvisioned,
    attributesProvisioned,
    config,
  };
}

/**
 * Automatically resolves (and creates if missing) the best-matching category ID
 * for a real estate / rental listing so merchants never have to create categories manually.
 */
export async function resolveAutoCategoryForListing(
  db: DrizzleD1Database<typeof schema>,
  tenantId: string,
  input: {
    title: string;
    description?: string;
    metadata?: Record<string, unknown>;
    attributes?: Record<string, unknown>;
  }
): Promise<string | null> {
  const meta = (input.metadata || {}) as Record<string, unknown>;
  const rental = (meta.rental || {}) as Record<string, unknown>;
  const realEstate = (meta.realEstate || {}) as Record<string, unknown>;
  const text = `${input.title || ""} ${input.description || ""}`.toLowerCase();

  let targetParent: { slug: string; name: string; icon: string; desc: string } | null = null;
  let targetChild: { slug: string; name: string; icon: string; desc: string } | null = null;

  const isRental =
    Object.keys(rental).length > 0 ||
    realEstate.transactionType === "rent" ||
    realEstate.transactionType === "lease" ||
    /\b(for rent|to let|bedsitter|single room|double room|vacant|\/mo)\b/.test(text);

  if (isRental) {
    const primary = String(rental.primaryType || "").toLowerCase();
    const unitType = String(rental.unitType || "").toLowerCase();
    const isCommercialRental =
      primary === "commercial" ||
      [
        "shop-stall-kiosk",
        "office-suite",
        "warehouse-godown",
        "workshop-industrial",
        "eatery-hall-showroom",
      ].includes(unitType) ||
      /\b(shop|stall|kiosk|office|godown|warehouse|workshop|showroom|eatery|retail hall)\b/.test(text);

    if (primary === "mixed-use") {
      targetParent = {
        slug: "mixed-use-rentals",
        name: "Mixed-Use Rentals",
        icon: "layers",
        desc: "Combined residential and commercial rental spaces.",
      };
    } else if (isCommercialRental) {
      targetParent = {
        slug: "commercial-rentals",
        name: "Commercial Rentals",
        icon: "briefcase",
        desc: "Retail shops, offices, warehouses, workshops, and showrooms for rent.",
      };
      if (unitType === "office-suite" || /\boffice\b/.test(text)) {
        targetChild = {
          slug: "offices-suites-rent",
          name: "Office Spaces & Suites",
          icon: "building-2",
          desc: "Commercial office spaces and suites.",
        };
      } else if (
        unitType === "warehouse-godown" ||
        unitType === "workshop-industrial" ||
        /\b(godown|warehouse|storage|workshop|industrial)\b/.test(text)
      ) {
        targetChild = {
          slug: "warehouses-godowns-rent",
          name: "Warehouses, Godowns & Workshops",
          icon: "warehouse",
          desc: "Storage units, godowns, workshops, and light industrial spaces.",
        };
      } else if (
        unitType === "eatery-hall-showroom" ||
        /\b(eatery|restaurant|showroom|retail hall)\b/.test(text)
      ) {
        targetChild = {
          slug: "eateries-showrooms-rent",
          name: "Eateries, Retail Halls & Showrooms",
          icon: "utensils",
          desc: "Eateries, retail halls, and showrooms.",
        };
      } else {
        targetChild = {
          slug: "shops-stalls-kiosks",
          name: "Retail Shops, Stalls & Kiosks",
          icon: "store",
          desc: "Retail shops, stalls, and kiosks.",
        };
      }
    } else {
      targetParent = {
        slug: "residential-rentals",
        name: "Residential Rentals",
        icon: "home",
        desc: "Single rooms, bedsitters, apartments, and family homes for rent.",
      };
      if (
        ["single-room-shared", "single-room-ensuite", "double-room"].includes(unitType) ||
        /\b(single room|double room)\b/.test(text)
      ) {
        targetChild = {
          slug: "single-double-rooms",
          name: "Single & Double Rooms",
          icon: "door-open",
          desc: "Shared or ensuite single rooms and double rooms.",
        };
      } else if (unitType === "bedsitter" || /\b(bedsitter|studio)\b/.test(text)) {
        targetChild = {
          slug: "bedsitters-studios",
          name: "Bedsitters & Studios",
          icon: "bed",
          desc: "Bedsitters and studio rentals.",
        };
      } else if (["1br", "2br"].includes(unitType) || /\b(1\s*br|2\s*br|one bedroom|two bedroom|1-bedroom|2-bedroom)\b/.test(text)) {
        targetChild = {
          slug: "1br-2br-rentals",
          name: "1BR & 2BR Apartments",
          icon: "building",
          desc: "One and two bedroom rental apartments.",
        };
      } else {
        targetChild = {
          slug: "3br-4br-homes-rent",
          name: "3BR, 4BR+ & Family Homes",
          icon: "home",
          desc: "3BR+, maisonettes, bungalows, townhouses, and SQs for rent.",
        };
      }
    }
  } else if (
    realEstate.category === "land" ||
    /\b(plot|land|acre|50x100|1\/8|1\/4|title deed|shamba)\b/.test(text)
  ) {
    targetParent = {
      slug: "land-plots",
      name: "Land & Plots",
      icon: "map-pinned",
      desc: "Titled residential plots, commercial land, and acreage.",
    };
    targetChild = /\b(acre|farmland|agricultural|ranch)\b/.test(text)
      ? {
          slug: "acreage-farmland",
          name: "Acreage & Agricultural Land",
          icon: "trees",
          desc: "Acreage and farmland parcels.",
        }
      : /\b(commercial)\b/.test(text)
        ? {
            slug: "commercial-plots",
            name: "Commercial Plots",
            icon: "landmark",
            desc: "Commercial development plots.",
          }
        : {
            slug: "50x100-plots",
            name: "50x100 Residential Plots",
            icon: "map",
            desc: "Eighth-acre residential plots with ready title deeds.",
          };
  } else if (realEstate.category === "commercial") {
    targetParent = {
      slug: "commercial-spaces",
      name: "Commercial Spaces",
      icon: "briefcase",
      desc: "Commercial spaces and buildings for sale.",
    };
  } else if (realEstate.category === "off-plan") {
    targetParent = {
      slug: "off-plan-projects",
      name: "Off-Plan Projects",
      icon: "hard-hat",
      desc: "Ongoing developments and milestone projects.",
    };
  } else if (realEstate.category === "apartment") {
    targetParent = {
      slug: "apartments-for-sale",
      name: "Apartments For Sale",
      icon: "building",
      desc: "Modern 1, 2, 3, and 4-bedroom apartments and penthouses for sale.",
    };
  } else {
    targetParent = {
      slug: "houses-villas",
      name: "Houses & Villas",
      icon: "home",
      desc: "Houses, maisonettes, bungalows, and villas for sale.",
    };
  }

  if (!targetParent) return null;

  const existingCats = await db
    .select()
    .from(categories)
    .where(eq(categories.tenantId, tenantId));
  const bySlug = new Map(existingCats.map((c) => [c.slug, c]));

  let parentRow = bySlug.get(targetParent.slug);
  if (!parentRow) {
    const id = generateUUID();
    await db.insert(categories).values({
      id,
      tenantId,
      parentId: null,
      name: targetParent.name,
      slug: targetParent.slug,
      description: targetParent.desc,
      icon: targetParent.icon,
      displayOrder: 1,
      isActive: true,
    });
    parentRow = {
      id,
      tenantId,
      parentId: null,
      name: targetParent.name,
      slug: targetParent.slug,
      description: targetParent.desc,
      icon: targetParent.icon,
      displayOrder: 1,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    bySlug.set(targetParent.slug, parentRow);
  }

  if (!targetChild) return parentRow.id;

  let childRow = bySlug.get(targetChild.slug);
  if (!childRow) {
    const id = generateUUID();
    await db.insert(categories).values({
      id,
      tenantId,
      parentId: parentRow.id,
      name: targetChild.name,
      slug: targetChild.slug,
      description: targetChild.desc,
      icon: targetChild.icon,
      displayOrder: 1,
      isActive: true,
    });
    return id;
  }

  if (!childRow.isActive) {
    await db
      .update(categories)
      .set({ isActive: true, updatedAt: new Date() })
      .where(and(eq(categories.id, childRow.id), eq(categories.tenantId, tenantId)));
  }

  return childRow.id;
}
