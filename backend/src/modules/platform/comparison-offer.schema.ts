import { z } from "zod";

export const comparisonOfferSchema = z.object({
  sellerName: z.string().trim().min(1).max(120),
  price: z.number().int().min(1).max(100_000_000),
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

