import { z } from "zod";

export const comparisonOfferSchema = z.object({
  sellerName: z.string().trim().min(1).max(120),
  price: z.number().int().min(1).max(100_000_000),
  originalPrice: z.number().int().min(1).max(100_000_000).optional().nullable(),
  originalPriceCheckedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  offerType: z.enum(["ONLINE", "PHYSICAL", "BOTH"]),
  delivery: z.enum(["YES", "NO", "UNSPECIFIED"]).default("UNSPECIFIED"),
  condition: z.enum(["NEW", "REFURBISHED", "USED", "UNSPECIFIED"]).default("UNSPECIFIED"),
  coverage: z.enum(["GLOBAL", "LOCAL"]).optional(),
  countyId: z.string().trim().max(64).optional().nullable(),
  countyName: z.string().trim().max(80).optional().nullable(),
  locationId: z.string().trim().max(64).optional().nullable(),
  locationName: z.string().trim().max(100).optional().nullable(),
  productUrl: z.string().trim().max(2048).optional().nullable(),
  address: z.string().trim().max(240).optional().nullable(),
  contactPhone: z.string().trim().max(32).optional().nullable(),
}).superRefine((offer, ctx) => {
  const hasUrl = Boolean(offer.productUrl?.trim());
  const hasPhysicalDetails = Boolean(offer.address?.trim() || offer.contactPhone?.trim());
  if (offer.originalPrice != null) {
    if (!hasUrl || offer.originalPrice <= offer.price)
      ctx.addIssue({ code: "custom", path: ["originalPrice"], message: "The original price must be higher than this seller's price and supported by the same product link." });
    const day = offer.originalPriceCheckedOn;
    const time = day ? Date.parse(day + "T00:00:00Z") : NaN;
    if (!day || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== day ||
        day > new Date().toISOString().slice(0, 10))
      ctx.addIssue({ code: "custom", path: ["originalPriceCheckedOn"], message: "Enter the actual date you confirmed both prices on that seller's page." });
  } else if (offer.originalPriceCheckedOn) {
    ctx.addIssue({ code: "custom", path: ["originalPrice"], message: "Enter the original seller price or remove its verification date." });
  }
  if (offer.offerType === "ONLINE" && !hasUrl) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["productUrl"], message: "Online offers need a product URL." });
  }
  if (offer.offerType === "PHYSICAL" && !hasPhysicalDetails) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["address"], message: "Physical shops need an address or phone number." });
  }
  if (offer.offerType === "BOTH" && (!hasUrl || !hasPhysicalDetails)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["productUrl"], message: "Offers available online and in person need a URL and shop address or phone number." });
  }
  if (hasUrl) {
    try {
      const url = new URL(offer.productUrl!);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("unsafe protocol");
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["productUrl"], message: "Enter a valid http or https product URL." });
    }
  }
  const coverage = offer.coverage || (offer.offerType === "PHYSICAL" ? "LOCAL" : "GLOBAL");
  if (coverage === "LOCAL" && (!offer.countyId?.trim() || !offer.countyName?.trim())) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["countyId"], message: "Choose a county for location-specific offers." });
  }
});

