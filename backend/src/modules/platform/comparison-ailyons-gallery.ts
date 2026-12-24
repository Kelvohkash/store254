import { z } from "zod";
import { detectImageMimeFromBytes } from "../../lib/media-validation";
import { comparisonUploadName } from "../../lib/comparison-media-name";

export const ailyonsGallerySchema = z.object({
  model: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9-]{1,40}$/),
  manufacturerPage: z.string().url().max(512),
  imageUrls: z.array(z.string().url().max(2048)).min(1).max(5),
  confirmWrittenDisplayRights: z.literal(true),
  stagedArchiveKey: z.string().regex(/^manufacturer-staging\/v1\/ailyons\/batch-[a-f0-9]{64}\.json$/).optional(),
}).strict();

export const ailyonsRevocationKey = (sourceHash: string) => "manufacturer-revoked/v1/ailyons/" + sourceHash;

async function sha256(value: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(value).buffer)), x => x.toString(16).padStart(2, "0")).join("");
}
function officialPage(value: string, _model: string) {
  const url = new URL(value);
  if (url.origin !== "https://ailyons.com" || url.username || url.password || url.search || url.hash ||
      !/^\/products\/ailyons-[a-z0-9-]+$/.test(url.pathname))
    throw Error("Official Ailyons product page must match the exact model.");
  return url;
}
function officialAsset(value: string) {
  const url = new URL(value);
  if (url.origin !== "https://ueeshop.ly200-cdn.com" || url.username || url.password || url.hash ||
      !/^\/u_file\/UPAZ\/UPAZ343\/\d{4}\/\d{2}\/products\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/.test(url.pathname))
    throw Error("Only exact photos from the official Ailyons CDN are accepted.");
  url.search = "";
  return url;
}
// A source refusal must be visible to callers so a batch never keeps
// requesting other products after the manufacturer has asked us to stop.
export class AilyonsSourceRefusal extends Error {
  constructor(public readonly status: number, public readonly retryAfter: string | null) {
    super("Official Ailyons source refused the request (HTTP " + status + "). Stop the batch and respect the cooldown.");
    this.name = "AilyonsSourceRefusal";
  }
}
async function boundedBody(response: Response, maximum: number) {
  if (response.status === 403 || response.status === 429) {
    const retry = response.headers.get("Retry-After");
    throw new AilyonsSourceRefusal(response.status, retry && (/^\d+$/.test(retry) || Number.isFinite(Date.parse(retry))) ? retry.slice(0, 128) : null);
  }
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > maximum)
    throw Error("Official Ailyons content could not be retrieved.");
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximum) throw Error("Official Ailyons content exceeds the size limit.");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}
// Read the exact displayed manufacturer title and model, not an SEO slug.
export function parseAilyonsIdentity(html: string) {
  const title = /<h1[^>]*class=["'][^"']*\bg_name\b[^"']*["'][^>]*>([^<]+)<\/h1>/i.exec(html)?.[1]?.replace(/\s+/g," ").trim();
  const raw = /<div[^>]*class=["'][^"']*\bg_number\b[^"']*["'][^>]*>\s*No\.\s*([^<]+)<\/div>/i.exec(html)?.[1]?.trim();
  const model = raw?.replace(/\s+/g,"").toUpperCase();
  if (!title || !/^ailyons\b/i.test(title) || !model || !/^[A-Z0-9][A-Z0-9-]{1,40}$/.test(model) ||
      !title.replace(/\s+/g,"").toUpperCase().includes(model)) return null;
  return {title,model};
}
// Read an owner-controlled private R2 bundle from previously verified official
// product galleries. This path performs no manufacturer network requests.
const stagedBundleSchema = z.object({
  version: z.literal(1), source: z.literal("AILYONS"),
  state: z.literal("PRIVATE_STAGING_NOT_APPROVED_FOR_PUBLICATION"),
  assets: z.array(z.object({
    model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{1,40}$/),
    manufacturerTitle: z.string().min(3).max(160), manufacturerPage: z.string().url().max(512),
    sourceUrl: z.string().url().max(2048), position: z.number().int().min(1).max(5),
    fileName: z.string().max(100), bytes: z.number().int().min(12).max(150 * 1024),
    sha256: z.string().regex(/^[a-f0-9]{64}$/), contentType: z.literal("image/webp"),
    licenseBasis: z.literal("WRITTEN_PERMISSION"), rightsConfirmedByOwner: z.literal(true),
    dataBase64: z.string().min(16).max(204800).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  })).min(1).max(150),
});

async function stagedAilyonsBytes(bucket: R2Bucket, input: z.output<typeof ailyonsGallerySchema>,
    page: URL, assets: URL[], expectedManufacturerTitle?: string) {
  const stagingKey = input.stagedArchiveKey!;
  const object = await bucket.get(stagingKey);
  if (!object || object.size < 1 || object.size > 6_000_000)
    throw Error("Private Ailyons photo bundle was not found or exceeds the size limit.");
  const raw = new Uint8Array(await object.arrayBuffer());
  if (await sha256(raw) !== stagingKey.slice(-69,-5))
    throw Error("Private Ailyons photo bundle hash mismatch.");
  const bundle = stagedBundleSchema.parse(JSON.parse(new TextDecoder().decode(raw)));
  const model = input.model.toUpperCase(), normTitle = (s: string) => s.replace(/\s+/g," ").trim().toLowerCase();
  const rows = bundle.assets.filter(row => row.model.toUpperCase() === model &&
    officialPage(row.manufacturerPage, model).href === page.href);
  if (!rows.length || rows.some(row => !/^ailyons\b/i.test(row.manufacturerTitle) ||
      !row.manufacturerTitle.replace(/\s+/g,"").toUpperCase().includes(model) ||
      (expectedManufacturerTitle && normTitle(row.manufacturerTitle) !== normTitle(expectedManufacturerTitle))))
    throw Error("Private Ailyons bundle does not match the exact reviewed title and model.");
  return Promise.all(assets.map(async asset => {
    const matches = rows.filter(row => officialAsset(row.sourceUrl).href === asset.href);
    if (matches.length !== 1) throw Error("Exact Ailyons source image is missing or duplicated in the private bundle.");
    const row = matches[0];
    if (row.fileName !== "ailyons-" + model.toLowerCase() + "-photo-" + row.position + ".webp")
      throw Error("Private Ailyons photo filename does not agree with its reviewed model.");
    const bytes = Uint8Array.from(atob(row.dataBase64), c => c.charCodeAt(0));
    if (bytes.byteLength !== row.bytes || bytes.byteLength > 150 * 1024 ||
        detectImageMimeFromBytes(bytes) !== "image/webp" || await sha256(bytes) !== row.sha256)
      throw Error("Private Ailyons image integrity or optimization check failed.");
    return bytes;
  }));
}

// Match the existing product-upload preset (720px, WebP, 150KiB,
// quality 82/74/66). The manufacturer's CDN performs the same transformation.
export async function prepareAilyonsGallery(bucket: R2Bucket, productId: string,
    input: z.output<typeof ailyonsGallerySchema>, fetcher: typeof fetch = fetch, expectedManufacturerTitle?: string) {
  const page = officialPage(input.manufacturerPage, input.model);
  const assets = [...new Map(input.imageUrls.map(value => { const url = officialAsset(value); return [url.pathname, url]; })).values()];
  const staged = input.stagedArchiveKey ? await stagedAilyonsBytes(bucket, input, page, assets, expectedManufacturerTitle) : undefined;
  if (!staged) {
  const fetchOptions = { redirect: "error" as const, signal: AbortSignal.timeout(15000) };
  const html = new TextDecoder().decode(await boundedBody(await fetcher(page, fetchOptions), 1_000_000));
  const identity = parseAilyonsIdentity(html);
  const start = html.search(/<div[^>]*class=["'][^"']*\bgoods_img\b[^"']*["']/i);
  const end = html.search(/<h1[^>]*class=["'][^"']*\bg_name\b[^"']*["']/i);
  const galleryHtml = start >= 0 && end > start ? html.slice(start,end) : "";
  if (!identity || identity.model !== input.model.toUpperCase() ||
      (expectedManufacturerTitle && identity.title.toLowerCase() !== expectedManufacturerTitle.replace(/\s+/g," ").trim().toLowerCase()) ||
      assets.some(url => !galleryHtml.includes(url.pathname)))
    throw Error("Ailyons title, model or source images do not match the exact official product page.");
  }
  const output = [];
  for (const [i, asset] of assets.entries()) {
    const sourceHash = await sha256(new TextEncoder().encode(asset.href));
    if (await bucket.head(ailyonsRevocationKey(sourceHash))) throw Error("A reported Ailyons image was revoked.");
    let bytes: Uint8Array | undefined = staged?.[i];
    if (!bytes) for (const quality of [82, 74, 66]) {
      const url = new URL(asset);
      url.searchParams.set("x-oss-process", "image/resize,m_lfit,h_720,w_720,limit_1/format,webp/quality,q_" + quality);
      const response = await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
      const current = await boundedBody(response, 500_000);
      if (detectImageMimeFromBytes(current) !== "image/webp" ||
          response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "image/webp")
        throw Error("Official Ailyons CDN did not return a supported WebP image.");
      bytes = current; if (current.byteLength <= 150 * 1024) break;
    }
    if (!bytes || bytes.byteLength > 150 * 1024) throw Error("Ailyons image exceeds the product optimization target.");
    const hash = await sha256(bytes), originalName = "ailyons-" + input.model.toLowerCase() + "-photo-" + (i + 1) + ".webp";
    const id = (await sha256(new TextEncoder().encode(productId + ":" + hash))).slice(0,32);
    const key = "platform/" + comparisonUploadName(originalName, id, "webp");
    output.push({ key, bytes, originalName, source: { imageUrl: "/api/media/" + key,
      source: "AILYONS", manufacturerPage: page.href, sourceUrl: asset.href, sourceHash,
      licenseBasis: "WRITTEN_PERMISSION", rightsConfirmedByOwner: true,
      rightsConfirmedAt: new Date().toISOString(), brand: "Ailyons", mpn: input.model.toUpperCase(), sha256: hash } });
  }
  return output;
}
