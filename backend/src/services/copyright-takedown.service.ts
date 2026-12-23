import { and, eq, like, or } from "drizzle-orm";
import { ailyonsRevocationKey } from "../modules/platform/comparison-ailyons-gallery";
import { comparisonProducts } from "../db/schema/price-comparisons";
import { activeImageSources, storedImageUrls } from "../modules/platform/comparison-agent-media";
import { icecatImagePattern, icecatPublicImagePattern, icecatPublicImagePath, icecatRevocationKey } from "../modules/platform/comparison-icecat-preview";
import { AppError } from "../security/error-handler";
import type { Database } from "../db";
import { tenants } from "../db/schema/tenants";
import { items } from "../db/schema/items";
import { auditLogs } from "../db/schema/audit";
import { generateUUID } from "../security/crypto";

export interface MediaReference {
  normalizedMediaPath: string | null;
  r2Key: string | null;
  tenantIdFromUrl: string | null;
}

/**
 * Extracts canonical `/api/media/<tenantId>/<fileName>` metadata from either a
 * relative path or an absolute URL so takedowns match regardless of host.
 */
export function extractMediaReference(rawUrl: string): MediaReference {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return { normalizedMediaPath: null, r2Key: null, tenantIdFromUrl: null };
  }

  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      pathname = trimmed;
    }
  } else {
    pathname = trimmed.split(/[?#]/)[0] || trimmed;
  }

  if ((icecatImagePattern.test(pathname) || icecatPublicImagePattern.test(pathname)) && (!/^https?:\/\//i.test(trimmed) || trimmed.startsWith("https://store254.co.ke/"))) {
    return { normalizedMediaPath: pathname, r2Key: null, tenantIdFromUrl: null };
  }
  const match = pathname.match(/^\/api\/media\/([^/]+)\/([^/?#]+)$/);
  if (!match) {
    return { normalizedMediaPath: null, r2Key: null, tenantIdFromUrl: null };
  }

  const tenantIdFromUrl = decodeURIComponent(match[1]);
  const fileName = decodeURIComponent(match[2]);
  if (!tenantIdFromUrl || !fileName || tenantIdFromUrl.includes("..") || fileName.includes("..")) {
    return { normalizedMediaPath: null, r2Key: null, tenantIdFromUrl: null };
  }

  return {
    normalizedMediaPath: `/api/media/${match[1]}/${match[2]}`,
    r2Key: `${tenantIdFromUrl}/${fileName}`,
    tenantIdFromUrl,
  };
}

export function matchesReportedImage(
  candidateUrl: unknown,
  targetRawUrl: string,
  mediaRef: MediaReference
): boolean {
  if (typeof candidateUrl !== "string") return false;
  const candidateTrimmed = candidateUrl.trim();
  if (!candidateTrimmed) return false;

  const targetTrimmed = targetRawUrl.trim();
  if (candidateTrimmed === targetTrimmed) return true;

  if (mediaRef.normalizedMediaPath) {
    const candidateRef = extractMediaReference(candidateTrimmed);
    if (
      candidateRef.normalizedMediaPath &&
      candidateRef.normalizedMediaPath === mediaRef.normalizedMediaPath
    ) {
      return true;
    }
  }

  return false;
}

export interface TakedownResult {
  tenantId: string | null;
  itemsUpdated: number;
  settingsCleared: number;
  r2Deleted: boolean;
  r2Key: string | null;
  storeSuspended: boolean;
}

/**
 * Removes a copyrighted image from matching items and tenant branding settings,
 * purges the object from R2 storage when hosted on `/api/media/...`, optionally
 * suspends the offending storefront, and logs an audit entry.
 */
export async function executeImageTakedown(
  db: Database,
  mediaBucket: R2Bucket | undefined,
  options: {
    reportedImageUrl: string;
    tenantIdHint?: string | null;
    itemIdHint?: string | null;
    suspendStore?: boolean;
    reasonNote?: string | null;
    reportId?: string | null;
  }
): Promise<TakedownResult> {
  const reference = options.reportedImageUrl.trim();
  let path = reference.split(/[?#]/)[0];
  if (/^https?:\/\//i.test(reference)) {
    try {
      const url = new URL(reference);
      if (url.origin === "https://store254.co.ke") path = url.pathname;
    } catch { /* Not a local comparison image reference. */ }
  }
  const old = icecatImagePattern.exec(path), friendly = icecatPublicImagePattern.exec(path);
  if (old || friendly) {
    if (!mediaBucket) throw new AppError("Licensed image revocation storage is unavailable.", 503);
    const [product] = await db.select().from(comparisonProducts).where(old ? eq(comparisonProducts.id, old[1]) : eq(comparisonProducts.slug, friendly![1])).limit(1);
    const current = product ? storedImageUrls(product.imageUrls, product.imageUrl) : [];
    const sources = product ? activeImageSources(product.agentImageSources, current) : [];
    const matched = product ? sources.filter(src => src.source === "Open Icecat" && (old ? src.imageUrl === path : icecatPublicImagePath(product, src.imageUrl) === path))
      .map(src => icecatImagePattern.exec(src.imageUrl)).filter((match): match is RegExpExecArray => Boolean(match && match[1] === product.id)) : [];
    if (!product || !matched.length)
      throw new AppError("This licensed reference is not attached to the product.", 404);
    const revokedPaths = new Set(matched.map(match => match[0]));
    // Revoke every approved revision represented by this public alias.
    for (const match of matched)
      await mediaBucket.put(icecatRevocationKey(match[3]), "revoked", { httpMetadata: { cacheControl: "private, no-store" } });
    const remaining = current.filter(url => !revokedPaths.has(url));
    const changed = await db.update(comparisonProducts).set({imageUrl: remaining[0] ?? null,
      imageUrls: JSON.stringify(remaining), agentImageSources: JSON.stringify(sources.filter(src => !revokedPaths.has(src.imageUrl))),
      updatedAt: new Date()}).where(and(eq(comparisonProducts.id, product.id), eq(comparisonProducts.imageUrls, product.imageUrls),
        eq(comparisonProducts.agentImageSources, product.agentImageSources))).returning({id: comparisonProducts.id});
    return {tenantId:null, itemsUpdated:changed.length, settingsCleared:0, r2Deleted:false, r2Key:null, storeSuspended:false};
  }
  const mediaRef = extractMediaReference(options.reportedImageUrl);
  if (mediaRef.tenantIdFromUrl === "platform" && mediaRef.r2Key && mediaRef.normalizedMediaPath === path &&
      /^platform\/comparison-[a-zA-Z0-9-]+\.(?:jpg|png|webp)$/.test(mediaRef.r2Key)) {
    if (!mediaBucket) throw new AppError("Media storage is unavailable.", 503);
    const meta = await mediaBucket.head(mediaRef.r2Key);
    const hash = meta?.customMetadata?.sourceHash;
    if (meta?.customMetadata?.source === "AILYONS" && hash && /^[a-f0-9]{64}$/.test(hash))
      await mediaBucket.put(ailyonsRevocationKey(hash), "revoked", { httpMetadata: { cacheControl: "private, no-store" } });
    const matches = await db.select().from(comparisonProducts).where(or(eq(comparisonProducts.imageUrl, path),
      like(comparisonProducts.imageUrls, "%" + path + "%")));
    let itemsUpdated = 0;
    for (const product of matches) {
      const urls = storedImageUrls(product.imageUrls, product.imageUrl);
      if (!urls.includes(path)) continue;
      const sources = activeImageSources(product.agentImageSources, urls);
      for (const src of sources) {
        if (src.imageUrl === path && src.source === "AILYONS" && /^[a-f0-9]{64}$/.test(String(src.sourceHash)))
          await mediaBucket.put(ailyonsRevocationKey(src.sourceHash), "revoked", { httpMetadata: {cacheControl:"private, no-store"} });
      }
      const remaining = urls.filter(url => url !== path);
      const changed = await db.update(comparisonProducts).set({ imageUrl: remaining[0] ?? null,
        imageUrls: JSON.stringify(remaining), agentImageSources: JSON.stringify(sources.filter(src => src.imageUrl !== path)),
        updatedAt: new Date() }).where(and(eq(comparisonProducts.id, product.id),
          eq(comparisonProducts.imageUrls, product.imageUrls), eq(comparisonProducts.agentImageSources, product.agentImageSources)))
        .returning({id: comparisonProducts.id});
      itemsUpdated += changed.length;
    }
    await mediaBucket.delete(mediaRef.r2Key);
    return {tenantId:null, itemsUpdated, settingsCleared:0, r2Deleted:true, r2Key:mediaRef.r2Key, storeSuspended:false};
  }
  let targetTenantId = options.tenantIdHint || mediaRef.tenantIdFromUrl || null;

  if (!targetTenantId && options.itemIdHint) {
    const [hintedItem] = await db
      .select({ tenantId: items.tenantId })
      .from(items)
      .where(eq(items.id, options.itemIdHint))
      .limit(1);
    if (hintedItem?.tenantId) {
      targetTenantId = hintedItem.tenantId;
    }
  }

  let itemsUpdated = 0;
  let settingsCleared = 0;
  let storeSuspended = false;

  if (targetTenantId) {
    const tenantItems = await db
      .select({ id: items.id, images: items.images })
      .from(items)
      .where(eq(items.tenantId, targetTenantId));

    for (const row of tenantItems) {
      const currentImages = Array.isArray(row.images) ? row.images : [];
      const nextImages = currentImages.filter(
        (img) => !matchesReportedImage(img, options.reportedImageUrl, mediaRef)
      );
      if (nextImages.length !== currentImages.length) {
        await db
          .update(items)
          .set({ images: nextImages, updatedAt: new Date() })
          .where(eq(items.id, row.id));
        itemsUpdated += 1;
      }
    }

    const [tenantRow] = await db
      .select({ id: tenants.id, settings: tenants.settings })
      .from(tenants)
      .where(eq(tenants.id, targetTenantId))
      .limit(1);

    if (tenantRow) {
      const rawSettings =
        tenantRow.settings && typeof tenantRow.settings === "object"
          ? { ...tenantRow.settings }
          : {};
      const mediaKeys = ["logoUrl", "bannerUrl", "heroBannerUrl"] as const;
      for (const key of mediaKeys) {
        if (matchesReportedImage(rawSettings[key], options.reportedImageUrl, mediaRef)) {
          delete rawSettings[key];
          settingsCleared += 1;
        }
      }

      if (settingsCleared > 0 || options.suspendStore) {
        await db
          .update(tenants)
          .set({
            ...(settingsCleared > 0 ? { settings: rawSettings } : {}),
            ...(options.suspendStore ? { status: "SUSPENDED" as const } : {}),
            updatedAt: new Date(),
          })
          .where(eq(tenants.id, targetTenantId));
        if (options.suspendStore) {
          storeSuspended = true;
        }
      }
    }
  } else if (options.itemIdHint) {
    const [singleItem] = await db
      .select({ id: items.id, tenantId: items.tenantId, images: items.images })
      .from(items)
      .where(eq(items.id, options.itemIdHint))
      .limit(1);
    if (singleItem) {
      const currentImages = Array.isArray(singleItem.images) ? singleItem.images : [];
      const nextImages = currentImages.filter(
        (img) => !matchesReportedImage(img, options.reportedImageUrl, mediaRef)
      );
      if (nextImages.length !== currentImages.length) {
        await db
          .update(items)
          .set({ images: nextImages, updatedAt: new Date() })
          .where(eq(items.id, singleItem.id));
        itemsUpdated += 1;
      }
      targetTenantId = singleItem.tenantId;
    }
  }

  let r2Deleted = false;
  if (mediaBucket && mediaRef.r2Key) {
    try {
      await mediaBucket.delete(mediaRef.r2Key);
      r2Deleted = true;
    } catch {
      r2Deleted = false;
    }
  }

  if (targetTenantId) {
    await db.insert(auditLogs).values({
      id: generateUUID(),
      tenantId: targetTenantId,
      userId: null,
      action: "COPYRIGHT_TAKEDOWN",
      details: {
        reportId: options.reportId || null,
        reportedImageUrl: options.reportedImageUrl,
        r2Key: mediaRef.r2Key,
        r2Deleted,
        itemsUpdated,
        settingsCleared,
        storeSuspended,
        reasonNote: options.reasonNote || null,
      },
    });
  }

  return {
    tenantId: targetTenantId,
    itemsUpdated,
    settingsCleared,
    r2Deleted,
    r2Key: mediaRef.r2Key,
    storeSuspended,
  };
}
