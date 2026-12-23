export type IcecatIdentity = { brand: string | null; model: string | null };
export type Asset = { assetId: string; key: string; sha256: string; bytes: number; type: string; main: boolean; position: number; attribution: string };
export const icecatLicense = "https://iceclog.com/open-content-license/";
export const icecatFairUse = "https://iceclog.com/open-icecat-fair-use-policy/";
export const icecatImagePrefix = "/api/platform/comparisons/icecat-image/";
export const icecatImagePattern = /^\/api\/platform\/comparisons\/icecat-image\/([A-Za-z0-9_-]{1,64})\/(\d{1,20})-([a-f0-9]{64})$/;
export const icecatRevocationKey = (sha256: string) => "icecat-revoked/v1/" + sha256;
// Display names resolve back to the stored, hash-pinned approval. The opaque
// reference remains the internal integrity key, and old published URLs still work.
export const icecatPublicImagePattern = /^\/api\/platform\/comparisons\/icecat-image\/([a-z0-9-]{1,110})\/([a-z0-9-]{1,110})-photo-(\d{1,20})$/;
export function icecatImageBasename(slug: string | null, assetId: string): string {
  const name = slug && /^[a-z0-9-]{1,110}$/.test(slug) ? slug.replace(/-[a-f0-9]{8}$/, "") : "product";
  return (name || "product") + "-photo-" + assetId;
}
export function icecatPublicImagePath(product: { slug: string | null; id: string }, raw: string): string {
  const match = icecatImagePattern.exec(raw);
  if (!match || match[1] !== product.id || !product.slug || !/^[a-z0-9-]{1,110}$/.test(product.slug)) return raw;
  return icecatImagePrefix + product.slug + "/" + icecatImageBasename(product.slug, match[2]);
}

export function icecatImagePath(productId: string, asset: Asset): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(productId)) throw new Error("Invalid comparison identifier.");
  return icecatImagePrefix + productId + "/" + asset.assetId + "-" + asset.sha256;
}

const allowed = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
const prefixFor = ({ brand, model }: IcecatIdentity) => {
  if (!brand || !model || !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,79}$/.test(brand) || !/^[A-Za-z0-9][A-Za-z0-9._-]{1,99}$/.test(model)) return null;
  const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9._-]/g, "-");
  return "icecat-staging/v1/" + slug(brand) + "/" + slug(model) + "/";
};

// Owner-only preview of privately staged Icecat content. Never expose storage keys
// or signed source URLs to the frontend, and never make these images public here.
export async function readIcecatPreview(bucket: R2Bucket, identity: IcecatIdentity): Promise<Asset[]> {
  const prefix = prefixFor(identity);
  if (!prefix) return [];
  const objects = await bucket.list({ prefix: prefix + "manifest-", limit: 100 });
  const manifests = objects.objects.filter(o => /^manifest-\d{13}\.json$/.test(o.key.slice(prefix.length))).sort((a,b) => b.key.localeCompare(a.key));
  if (!manifests.length || manifests[0].size > 32000) return [];
  const manifest = await bucket.get(manifests[0].key);
  if (!manifest) return [];
  const data = await manifest.json<Record<string, unknown>>().catch(() => null);
  if (!data || data.state !== "PRIVATE_STAGING_NOT_APPROVED_FOR_PUBLICATION" ||
      data.source !== "Open Icecat" || data.license !== "https://iceclog.com/open-content-license/" ||
      String(data.brand).toLowerCase() !== identity.brand?.toLowerCase() || String(data.mpn).toUpperCase() !== identity.model?.toUpperCase() ||
      data.fairUse !== icecatFairUse || data.disclaimer !== "Content supplied as is without warranty." ||
      typeof data.attribution !== "string" || !/^Database Right data-sheet 20\d{2} Icecat\. All rights reserved\.$/.test(data.attribution) ||
      !Array.isArray(data.assets)) return [];
  const result: Asset[] = [];
  for (const raw of data.assets.slice(0, 5)) {
    if (!raw || typeof raw !== "object") continue;
    const id = String(raw.assetId), hash = String(raw.sha256), bytes = Number(raw.bytes), type = String(raw.type);
    const extension = allowed[type as keyof typeof allowed];
    let source: URL;
    try { source = new URL(String(raw.sourcePath)); } catch { continue; }
    if (source.origin !== "https://images.icecat.biz" || source.username || source.password || source.search || source.hash) continue;
    if (raw.private !== false || !extension || !/^\d{1,20}$/.test(id) || !/^[a-f0-9]{64}$/.test(hash) ||
        !Number.isSafeInteger(bytes) || bytes < 1 || bytes > 2_000_000 || raw.key !== prefix + id + "-" + hash.slice(0,16) + "." + extension ||
        result.some(a => a.assetId === id)) continue;
    if (await bucket.head(icecatRevocationKey(hash))) continue;
    const media = await bucket.head(raw.key);
    if (!media || media.size !== bytes || media.httpMetadata?.contentType !== type) continue;
    result.push({ assetId: id, key: raw.key, sha256: hash, bytes, type, main: raw.main === true, position: Number(raw.position) || 0, attribution: data.attribution });
  }
  return result.sort((a,b) => Number(b.main) - Number(a.main) || a.position - b.position);
}

export async function readIcecatPreviewImage(bucket: R2Bucket, identity: IcecatIdentity, assetId: string, expectedHash?: string) {
  if (assetId !== "cover" && !/^\d{1,20}$/.test(assetId)) return null;
  const assets = await readIcecatPreview(bucket, identity);
  const asset = assetId === "cover" ? assets[0] : assets.find(a => a.assetId === assetId);
  if (!asset || (expectedHash && expectedHash !== asset.sha256)) return null;
  const object = await bucket.get(asset.key);
  if (!object || object.size !== asset.bytes || object.httpMetadata?.contentType !== asset.type) return null;
  const bytes = await object.arrayBuffer();
  const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(x => x.toString(16).padStart(2,"0")).join("");
  if (sha !== asset.sha256) return null;
  return { bytes, type: asset.type, attribution: asset.attribution };
}
