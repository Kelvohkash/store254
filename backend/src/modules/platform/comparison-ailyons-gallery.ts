import { z } from "zod";
import { detectImageMimeFromBytes } from "../../lib/media-validation";
import { comparisonUploadName } from "../../lib/comparison-media-name";

export const ailyonsGallerySchema = z.object({
  model: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9-]{2,40}$/),
  manufacturerPage: z.string().url().max(512),
  imageUrls: z.array(z.string().url().max(2048)).min(1).max(5),
  confirmWrittenDisplayRights: z.literal(true),
}).strict();

export const ailyonsRevocationKey = (sourceHash: string) => "manufacturer-revoked/v1/ailyons/" + sourceHash;

async function sha256(value: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(value).buffer)), x => x.toString(16).padStart(2, "0")).join("");
}
function officialPage(value: string, model: string) {
  const url = new URL(value);
  if (url.origin !== "https://ailyons.com" || url.username || url.password || url.search || url.hash ||
      !/^\/products\/ailyons-[a-z0-9-]+$/.test(url.pathname) ||
      (!url.pathname.includes("-" + model.toLowerCase() + "-") && !url.pathname.endsWith("-" + model.toLowerCase())))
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
async function boundedBody(response: Response, maximum: number) {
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
// Match the existing product-upload preset (720px, WebP, 150KiB,
// quality 82/74/66). The manufacturer's CDN performs the same transformation.
export async function prepareAilyonsGallery(bucket: R2Bucket, productId: string,
    input: z.output<typeof ailyonsGallerySchema>, fetcher: typeof fetch = fetch) {
  const page = officialPage(input.manufacturerPage, input.model);
  const assets = [...new Map(input.imageUrls.map(value => { const url = officialAsset(value); return [url.pathname, url]; })).values()];
  const fetchOptions = { redirect: "error" as const, signal: AbortSignal.timeout(15000) };
  const html = new TextDecoder().decode(await boundedBody(await fetcher(page, fetchOptions), 1_000_000));
  if (!html.toLowerCase().includes(input.model.toLowerCase()) ||
      assets.some(url => !html.includes(url.pathname)))
    throw Error("One or more Ailyons images are not linked by the exact official product page.");
  const output = [];
  for (const [i, asset] of assets.entries()) {
    const sourceHash = await sha256(new TextEncoder().encode(asset.href));
    if (await bucket.head(ailyonsRevocationKey(sourceHash))) throw Error("A reported Ailyons image was revoked.");
    let bytes: Uint8Array | undefined;
    for (const quality of [82, 74, 66]) {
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
