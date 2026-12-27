import { z } from "zod";

const manufacturerDomains = [
  "samsung.com", "lg.com", "sony.com", "sony.net", "hisense.com", "hisense-usa.com", "tcl.com",
  "skyworth.com", "mi.com", "xiaomi.com", "philips.com", "panasonic.com", "sharp-world.com",
  "sharpconsumer.com", "toshiba-tv.com", "haier.com", "bruhm.com", "itel-life.com",
  // Official manufacturer sites only; inclusion does not itself grant image rights.
  "armcokenya.com", "ramtons.com", "von.co.ke", "mikaappliances.com",
  "vitron.ke", "vitronappliances.co.ke", "bosch-home.co.ke", "bosch-home.com",
  "beko.com", "kenwoodworld.com", "philips.co.ke",
];

function publicHttps(raw: string): URL | undefined {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return;
    const host = url.hostname.toLowerCase();
    if (!host.includes(".") || !/[a-z]$/.test(host) || /\.(local|localhost|internal|test|invalid|example)$/.test(host)) return;
    return url;
  } catch { return; }
}

function recognizedManufacturer(raw: string) {
  const host = publicHttps(raw)?.hostname;
  const domain = host && manufacturerDomains.find((domain) => host === domain || host.endsWith("." + domain));
  // The official Kenya Philips catalogue references its own global image CDN.
  // Canonicalize only this verified manufacturer alias; unrelated hosts remain rejected.
  return domain === "philips.co.ke" ? "philips.com" : domain;
}

const mediaSchema = z.object({
  imageUrl: z.string().trim().max(2048),
  manufacturerPage: z.string().trim().max(2048),
  rightsUrl: z.string().trim().max(2048),
  licenseBasis: z.enum(["MANUFACTURER_REUSE_TERMS", "WRITTEN_PERMISSION", "OPEN_LICENSE"]),
}).strict().superRefine((row, ctx) => {
  const domain = recognizedManufacturer(row.manufacturerPage);
  if (!domain || recognizedManufacturer(row.imageUrl) !== domain)
    ctx.addIssue({ code: "custom", path: ["imageUrl"], message: "Use an HTTPS manufacturer asset from the same recognized manufacturer as the product page." });
  if (!publicHttps(row.rightsUrl))
    ctx.addIssue({ code: "custom", path: ["rightsUrl"], message: "Provide a valid HTTPS link documenting permission to reuse this image." });
  if (row.licenseBasis === "MANUFACTURER_REUSE_TERMS" && recognizedManufacturer(row.rightsUrl) !== domain)
    ctx.addIssue({ code: "custom", path: ["rightsUrl"], message: "Reuse terms must come from the same manufacturer." });
}).transform((row) => {
  const image = new URL(row.imageUrl);
  image.hash = "";
  return { ...row, imageUrl: image.href };
});

export const draftImageSchema = z.object({
  productId: z.string().min(1).max(64),
  images: z.array(mediaSchema).min(1).max(5),
}).strict();

export function storedImageUrls(raw: string, primary: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value)) {
      const valid = value.filter((item): item is string => typeof item === "string" && Boolean(item));
      if (valid.length) return [...new Set(valid)];
    }
  } catch { /* Fall back to the existing primary image. */ }
  return primary ? [primary] : [];
}

export function activeImageSources(raw: string, imageUrls: string[]) {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((item) => item && typeof item.imageUrl === "string" && imageUrls.includes(item.imageUrl));
  } catch { /* Ignore malformed metadata. */ }
  return [];
}
