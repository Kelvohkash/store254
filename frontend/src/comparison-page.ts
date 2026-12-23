import { PRIMARY_DOMAIN, escapeHtml } from "./seo";

export interface ComparisonOfferPayload {
  sellerName?: string;
  delivery?: string;
  condition?: string;
  price?: number | string;
  originalPrice?: number | string | null;
  originalPriceCheckedOn?: string | null;
  offerType?: string;
  coverage?: string;
  countyId?: string | null;
  constituencyId?: string | null;
  locationId?: string | null;
  areaLatitude?: number | null;
  areaLongitude?: number | null;
  countyName?: string | null;
  constituencyName?: string | null;
  locationName?: string | null;
  productUrl?: string | null;
  address?: string | null;
  contactPhone?: string | null;
}

export interface ComparisonProductPayload {
  id?: string;
  title?: string;
  brand?: string | null;
  model?: string | null;
  variant?: string | null;
  description?: string;
  slug?: string;
  imageUrl?: string | null;
  imageUrls?: string[] | string | null;
  marketPrice?: number | string | null;
  attributes?: string | Record<string, unknown> | null;
  isFeatured?: boolean;
  updatedAt?: string | number | Date | null;
  createdAt?: string | number | Date | null;
  offers?: ComparisonOfferPayload[];
}

function sanitizeHttpUrl(raw: unknown): string {
  const value = String(raw || "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

function sanitizeImageUrl(raw: unknown): string {
  const value = String(raw || "").trim();
  if (!value || value.startsWith("//")) return "";
  if (/^\/api\/media\/[^\s'"\\()\r\n]+$/i.test(value)) return value;
  return sanitizeHttpUrl(value);
}

function sanitizeTelHref(raw: unknown): string {
  const value = String(raw || "").trim();
  if (!value) return "";
  const hasPlus = value.startsWith("+");
  const digits = value.replace(/\D/g, "");
  return digits.length >= 6 ? `tel:${hasPlus ? "+" : ""}${digits}` : "";
}

function formatKes(amount: number): string {
  return `KES ${Math.round(amount).toLocaleString("en-KE")}`;
}

function formatUpdatedDate(raw: unknown): string {
  if (!raw) return "";
  const date = new Date(raw as string | number | Date);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function normalizeImages(product: ComparisonProductPayload): string[] {
  let rawList: unknown = product.imageUrls;
  if (typeof rawList === "string") {
    try {
      rawList = JSON.parse(rawList);
    } catch {
      rawList = [];
    }
  }
  const collected: string[] = [];
  if (Array.isArray(rawList)) {
    for (const entry of rawList) {
      const safe = sanitizeImageUrl(entry);
      if (safe && !collected.includes(safe)) collected.push(safe);
    }
  }
  if (collected.length === 0 && product.imageUrl) {
    const fallback = sanitizeImageUrl(product.imageUrl);
    if (fallback) collected.push(fallback);
  }
  return collected.slice(0, 5);
}

function formatAttrLabel(key: string): string {
  return String(key || "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

export function parseDescriptionAndSpecs(
  rawDescription: unknown,
  rawAttributes: unknown
): { intro: string; specs: Array<{ label: string; value: string }> } {
  const specs: Array<{ label: string; value: string }> = [];
  const seenLabels = new Set<string>();

  const pushSpec = (label: string, value: string) => {
    const cleanLabel = label.replace(/\s+/g, " ").trim().slice(0, 60);
    const cleanValue = value.replace(/\s+/g, " ").trim().slice(0, 320);
    if (!cleanLabel || !cleanValue) return;
    const dedupeKey = cleanLabel.toLowerCase();
    if (seenLabels.has(dedupeKey)) return;
    seenLabels.add(dedupeKey);
    specs.push({ label: cleanLabel, value: cleanValue });
  };

  // 1) Structured attributes stored on the comparison product
  let attrs: unknown = rawAttributes;
  if (typeof attrs === "string") {
    try {
      attrs = JSON.parse(attrs || "{}");
    } catch {
      attrs = {};
    }
  }
  if (attrs && typeof attrs === "object" && !Array.isArray(attrs)) {
    for (const [k, v] of Object.entries(attrs as Record<string, unknown>)) {
      if (v === null || v === undefined || v === "") continue;
      const formattedVal = typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);
      pushSpec(formatAttrLabel(k), formattedVal);
    }
  }

  // Preserve prose separately from legacy inline and multiline feature lists.
  const text = String(rawDescription || "").replace(/\r\n?/g, "\n").trim();
  if (!text) return { intro: "", specs };
  const label = /^(?:[-–—*•·]\s*)?([\p{L}][\p{L}\p{N} +&/()._-]{0,40}):\s*(\S.*)$/u;
  const segments = text.split(/\n+|[ \t]+[-–—*•·]\s*(?=[\p{L}][\p{L}\p{N} +&/()._-]{0,40}:)/u);
  const introParts: string[] = [];
  for (const part of segments) {
    const line = part.trim();
    if (!line) continue;
    const match = line.match(label);
    if (match && !/^https?$/i.test(match[1])) pushSpec(match[1], match[2]);
    else introParts.push(line.replace(/^[-–—*•·]\s+/, ""));
  }
  return { intro: introParts.join("\n"), specs };
}

function getOfferTypeMeta(offerType: unknown): { label: string; filterKey: string; badgeClass: string } {
  const normalized = String(offerType || "").toUpperCase();
  if (normalized === "ONLINE") return { label: "Online", filterKey: "ONLINE", badgeClass: "is-online" };
  if (normalized === "PHYSICAL") return { label: "Physical shop", filterKey: "PHYSICAL", badgeClass: "is-physical" };
  return { label: "Online & shop", filterKey: "BOTH", badgeClass: "is-both" };
}

function buildOfferLocationText(offer: ComparisonOfferPayload): string {
  if (offer.coverage === "LOCAL") {
    const area = [offer.countyName, offer.constituencyName, offer.locationName].filter((v, i, a) => v && a.indexOf(v) === i).join(", ");
    return area || offer.address || "Local store";
  }
  return "Country wide";
}

const COMPARISON_PAGE_STYLES = `
:root{
  --bg:#f4f7f5;
  --surface:#ffffff;
  --ink:#14261d;
  --muted:#566a5f;
  --subtle:#7c8f84;
  --line:#e1eae4;
  --line-soft:#ecf2ee;
  --green:#07834e;
  --green-dark:#05633b;
  --green-soft:#eaf7ef;
  --amber:#b45309;
  --amber-soft:#fef3c7;
  --blue:#1d4ed8;
  --blue-soft:#eff6ff;
  --shadow:0 2px 6px rgba(15,38,27,.04),0 14px 34px rgba(15,38,27,.055);
  --font:"DM Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
  --heading:"Manrope",var(--font);
}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 var(--font);-webkit-font-smoothing:antialiased}
a{color:var(--green)}
img{max-width:100%}

/* Header */
.cmp-header{position:sticky;top:0;z-index:30;background:rgba(255,255,255,.92);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.cmp-header-inner{max-width:1160px;margin:0 auto;padding:.72rem 1.25rem;display:flex;align-items:center;justify-content:space-between;gap:1rem}
.cmp-brand{display:inline-flex;align-items:center;gap:.65rem;text-decoration:none;color:var(--ink);font-family:var(--heading);font-weight:800;font-size:.98rem;flex-shrink:0}
.cmp-brand img{height:2rem;width:auto;display:block;object-fit:contain}
.cmp-brand-tag{padding:.18rem .55rem;border-radius:999px;background:var(--green-soft);border:1px solid #bbf7d0;color:#065f46;font-size:.66rem;font-weight:800;letter-spacing:.03em;text-transform:uppercase;white-space:nowrap}
.cmp-header-nav{display:flex;align-items:center;gap:.45rem}
.cmp-nav-link,.cmp-share-btn{display:inline-flex;align-items:center;gap:.38rem;height:2.2rem;padding:0 .82rem;border-radius:.68rem;font:700 .78rem var(--font);text-decoration:none;cursor:pointer;white-space:nowrap;transition:background-color .15s ease,border-color .15s ease,color .15s ease}
.cmp-nav-link{color:var(--muted);border:1px solid transparent;background:transparent}
.cmp-nav-link:hover{color:var(--ink);background:#eef3f0}
.cmp-share-btn{color:var(--ink);background:#fff;border:1px solid var(--line)}
.cmp-share-btn:hover{border-color:var(--green);color:var(--green);background:var(--green-soft)}
.cmp-share-btn svg,.cmp-nav-link svg{width:.92rem;height:.92rem;flex-shrink:0}

/* Shell */
.cmp-wrap{max-width:1160px;margin:0 auto;padding:1.15rem 1.25rem 3.5rem}
.cmp-breadcrumb{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem;margin:0 0 1.05rem;font-size:.76rem;color:var(--subtle)}
.cmp-breadcrumb a{color:var(--muted);text-decoration:none;font-weight:600}
.cmp-breadcrumb a:hover{color:var(--green);text-decoration:underline}
.cmp-breadcrumb .sep{color:#bcc9c1}
.cmp-breadcrumb .current{color:var(--ink);font-weight:700;max-width:34ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* Product header */
.cmp-hero{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:1.25rem;align-items:start}
.cmp-hero > *,.cmp-detail-grid > *{min-width:0}
.cmp-card{background:var(--surface);border:1px solid var(--line);border-radius:1.2rem;box-shadow:var(--shadow)}

/* Gallery */
.cmp-gallery-card{padding:.75rem;display:grid;gap:.55rem}
.cmp-stage{position:relative;display:grid;place-items:center;width:100%;height:clamp(13rem,25vw,19rem);border-radius:.85rem;background:#f4f7f5;border:1px solid var(--line-soft);overflow:hidden;cursor:zoom-in}
.cmp-stage img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain;padding:0;transition:transform .24s ease}
.cmp-stage:hover img{transform:scale(1.02)}
.cmp-photo-counter{position:absolute;right:.7rem;bottom:.7rem;padding:.26rem .6rem;border-radius:999px;background:rgba(15,35,25,.76);color:#fff;font-size:.68rem;font-weight:700;backdrop-filter:blur(6px)}
.cmp-zoom-hint{position:absolute;left:.7rem;bottom:.7rem;display:inline-flex;align-items:center;gap:.3rem;padding:.26rem .56rem;border-radius:999px;background:rgba(255,255,255,.92);border:1px solid var(--line);color:var(--muted);font-size:.65rem;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,.06)}
.cmp-zoom-hint svg{width:.75rem;height:.75rem}
.cmp-thumbs{display:grid;grid-template-columns:repeat(auto-fit,minmax(2.75rem,3.5rem));gap:.45rem}
.cmp-thumb{padding:0;border:2px solid var(--line);border-radius:.7rem;background:#fff;aspect-ratio:1;overflow:hidden;cursor:pointer;transition:border-color .15s ease,transform .15s ease}
.cmp-thumb:hover{border-color:#93c9ac}
.cmp-thumb.is-active{border-color:var(--green);box-shadow:0 0 0 3px rgba(7,131,78,.14)}
.cmp-thumb img{display:block;width:100%;height:100%;object-fit:contain;padding:.2rem}

/* Summary Panel */
.cmp-summary-card{padding:1.4rem 1.5rem;display:grid;gap:.85rem}
.cmp-hero.has-no-photo{grid-template-columns:minmax(0,1fr)}
.cmp-badges{display:flex;align-items:center;flex-wrap:wrap;gap:.45rem}
.cmp-badge{display:inline-flex;align-items:center;gap:.32rem;padding:.24rem .62rem;border-radius:999px;font-size:.67rem;font-weight:800;letter-spacing:.02em}
.cmp-badge-live{background:var(--green-soft);border:1px solid #bbf7d0;color:#065f46}
.cmp-badge-live i{width:.4rem;height:.4rem;border-radius:50%;background:#10b981}
.cmp-badge-featured{background:var(--amber-soft);border:1px solid #fcd34d;color:#92400e}
.cmp-badge-muted{background:#f2f6f3;border:1px solid var(--line);color:var(--muted);font-weight:700}
.cmp-title{margin:0;font-family:var(--heading);font-size:clamp(1.45rem,2.65vw,2.25rem);font-weight:800;line-height:1.18;letter-spacing:-.035em;color:var(--ink);overflow-wrap:anywhere}

/* Best Price Box */
.cmp-price-hero{padding:.85rem 1rem;border-radius:.85rem;background:#eaf7ef;border:1px solid #c6e5d2;color:#073d2b;display:grid;gap:.35rem}
.cmp-price-hero-top{display:flex;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:.75rem}
.cmp-price-label{display:block;color:#356551;font-size:.68rem;font-weight:800;text-transform:uppercase;letter-spacing:.09em}
.cmp-price-main{display:block;margin-top:.12rem;font-family:var(--heading);font-size:clamp(1.7rem,3vw,2.25rem);font-weight:800;letter-spacing:-.035em;line-height:1.05;font-variant-numeric:tabular-nums}
.cmp-price-ref{text-align:right}
.cmp-price-ref span{display:block;color:#356551;font-size:.65rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
.cmp-price-ref strong{display:block;margin-top:.1rem;color:#073d2b;font-size:.95rem;font-weight:800;font-variant-numeric:tabular-nums}
.cmp-price-pills{display:flex;align-items:center;flex-wrap:wrap;gap:.45rem;font-size:.8rem;color:#356551}
.cmp-save-pill{display:inline-flex;align-items:center;gap:.25rem;padding:.2rem .58rem;border-radius:999px;background:#fef3c7;color:#78350f;font-size:.68rem;font-weight:800}
.cmp-save-pill.is-save{background:#bbf7d0;color:#064e3b}

.cmp-price-empty{padding:1rem;border-radius:.9rem;background:#f7faf8;border:1px dashed #c7d6cd;color:var(--muted);font-size:.86rem}

/* Hero CTAs */
.cmp-hero-ctas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.55rem}
.cmp-btn{display:inline-flex;align-items:center;justify-content:center;gap:.42rem;min-height:2.85rem;padding:.65rem 1.05rem;border-radius:.78rem;border:1px solid transparent;font:750 .84rem var(--font);text-decoration:none;cursor:pointer;white-space:normal;text-align:center;transition:transform .14s ease,box-shadow .14s ease,background-color .14s ease,border-color .14s ease}
.cmp-btn svg{width:.98rem;height:.98rem;flex-shrink:0}
.cmp-btn:hover{transform:translateY(-1px)}
.cmp-btn-primary{background:var(--green);color:#fff;box-shadow:0 8px 18px rgba(7,131,78,.2)}
.cmp-btn-primary:hover{background:var(--green-dark);box-shadow:0 10px 22px rgba(7,131,78,.28)}
.cmp-btn-secondary{background:#fff;color:var(--ink);border-color:var(--line)}
.cmp-btn-secondary:hover{border-color:var(--green);color:var(--green);background:var(--green-soft)}


.cmp-btn:focus-visible,.cmp-stage:focus-visible,.cmp-thumb:focus-visible,.cmp-filter-btn:focus-visible{outline:3px solid #15803d;outline-offset:3px}
.cmp-detail-grid{display:grid;gap:1.35rem;align-items:start;margin-top:1.6rem}
@media(min-width:1060px){.cmp-detail-grid.has-specs{grid-template-columns:minmax(0,1.65fr) minmax(0,1fr)}}
.cmp-detail-grid .cmp-section{margin:0}
.cmp-seller-meta{display:flex;align-items:center;flex-wrap:wrap;gap:.2rem .42rem}

/* Sections */
.cmp-section{margin-top:1.75rem;scroll-margin-top:5.2rem}
.cmp-section-head{display:flex;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:.85rem;margin-bottom:.95rem}
.cmp-eyebrow{margin:0 0 .25rem;color:var(--green);font-size:.64rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
.cmp-section-head h2{margin:0;font-family:var(--heading);font-size:clamp(1.2rem,2vw,1.5rem);font-weight:800;letter-spacing:-.025em;color:var(--ink)}
.cmp-section-sub{margin:.2rem 0 0;color:var(--muted);font-size:.82rem}

/* Filter & Sort Toolbar */
.cmp-offer-controls{display:flex;align-items:center;flex-wrap:wrap;gap:.55rem}
.cmp-filter-group{display:inline-flex;align-items:center;gap:.2rem;padding:.24rem;border:1px solid var(--line);border-radius:.78rem;background:#fff}
.cmp-filter-btn{height:2rem;padding:0 .75rem;border:0;border-radius:.56rem;background:transparent;color:var(--muted);font:700 .74rem var(--font);cursor:pointer;white-space:nowrap;transition:background-color .14s ease,color .14s ease}
.cmp-filter-btn:hover{color:var(--ink);background:#f3f7f4}
.cmp-filter-btn.is-active{background:var(--green-soft);color:#065f46}
.cmp-sort-select{height:2.5rem;padding:0 .8rem;border:1px solid var(--line);border-radius:.78rem;background:#fff;color:var(--ink);font:700 .75rem var(--font);cursor:pointer}
.cmp-sort-select:focus{outline:none;border-color:var(--green);box-shadow:0 0 0 3px rgba(7,131,78,.12)}

/* Offer Comparison Cards */
.cmp-offer-facts{font-size:.75rem;color:var(--muted);line-height:1.35}
.cmp-submission{scroll-margin-top:5rem;margin-top:1rem;padding:1rem;background:#fff;border:1px solid var(--line);border-radius:1rem}
.cmp-submission summary{cursor:pointer;font-weight:700}
.cmp-submission form{display:grid;gap:.7rem;margin-top:1rem;max-width:34rem}
.cmp-submission #cmp-shop-fields:not([hidden]){display:grid;gap:.7rem}
.cmp-submission label{display:grid;gap:.25rem;font-size:.85rem}
.cmp-submission input,.cmp-submission select{padding:.6rem;border:1px solid var(--line);border-radius:.5rem;font:inherit}
.cmp-offers-list{display:grid;gap:.75rem}
.cmp-offer-card{display:grid;grid-template-columns:minmax(0,1fr) minmax(7rem,auto) minmax(6.9rem,auto);align-items:center;gap:.65rem .95rem;padding:.85rem .95rem;background:#fff;border:1px solid var(--line);border-radius:1rem;box-shadow:0 2px 10px rgba(15,38,27,.035);transition:transform .15s ease,border-color .15s ease,box-shadow .15s ease}
.cmp-offer-card:hover{transform:translateY(-1px);border-color:#bfd4c6;box-shadow:var(--shadow)}
.cmp-offer-card.is-best{border:2px solid var(--green);background:linear-gradient(90deg,#f3fbf6 0%,#ffffff 38%);box-shadow:0 10px 26px rgba(7,131,78,.11)}
.cmp-offer-card[hidden]{display:none!important}

.cmp-seller-block{display:flex;align-items:center;gap:.65rem;min-width:0}
.cmp-seller-avatar{display:grid;width:2.7rem;height:2.7rem;flex:0 0 auto;place-items:center;border-radius:.8rem;background:#eef4f0;border:1px solid #d7e5dc;color:#065f46;font-family:var(--heading);font-size:1rem;font-weight:800}
.cmp-offer-card.is-best .cmp-seller-avatar{background:var(--green);border-color:var(--green);color:#fff}
.cmp-seller-info{min-width:0;display:grid;gap:.2rem}
.cmp-seller-name-row{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem}
.cmp-seller-name{color:var(--ink);font-family:var(--heading);font-size:.94rem;font-weight:800;overflow-wrap:anywhere}
.cmp-best-badge{display:inline-flex;align-items:center;gap:.22rem;padding:.14rem .48rem;border-radius:999px;background:var(--green);color:#fff;font-size:.6rem;font-weight:800;text-transform:uppercase;letter-spacing:.03em}
.cmp-type-pill{display:inline-flex;align-items:center;width:fit-content;padding:.14rem .48rem;border-radius:999px;font-size:.62rem;font-weight:750;background:#edf3ef;color:#3d5649}
.cmp-type-pill.is-online{background:var(--blue-soft);color:var(--blue)}
.cmp-type-pill.is-physical{background:var(--amber-soft);color:#92400e}

.cmp-loc-block{display:grid;gap:.2rem;min-width:0}
.cmp-loc-main{display:inline-flex;align-items:center;gap:.35rem;color:var(--muted);font-size:.76rem;font-weight:650;overflow-wrap:anywhere}
.cmp-loc-main svg{width:.9rem;height:.9rem;color:var(--green);flex-shrink:0}
.cmp-loc-sub{color:var(--subtle);font-size:.72rem;line-height:1.38}

.cmp-price-block{display:grid;gap:.12rem;text-align:right;font-variant-numeric:tabular-nums}
.cmp-seller-original{color:var(--muted);font-size:.72rem;display:inline-flex;align-items:baseline;gap:.3rem;flex-wrap:wrap}
.cmp-seller-original s{font-weight:650}
.cmp-seller-sale-label{display:block;font-size:.65rem;color:var(--muted);font-weight:700}
.cmp-offer-price{font-family:var(--heading);font-size:1.18rem;font-weight:800;color:var(--ink);letter-spacing:-.02em}
.cmp-offer-card.is-best .cmp-offer-price{color:var(--green-dark)}
.cmp-offer-delta{font-size:.68rem;font-weight:700;color:var(--subtle)}
.cmp-offer-delta.is-best{color:#15803d}

.cmp-offer-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:.45rem}
.cmp-offer-cta{min-height:2.4rem;padding:.48rem .92rem;font-size:.78rem;border-radius:.68rem}
.cmp-empty-offers{padding:2.2rem 1rem;text-align:center;color:var(--muted);background:#fff;border:1px dashed #cbd8d0;border-radius:1rem;font-size:.86rem}

/* Product facts */
.cmp-specs-card{padding:1rem 1.15rem}
.cmp-specs-grid{display:grid;grid-template-columns:1fr;margin:0}
.cmp-spec-item{display:grid;grid-template-columns:minmax(4.7rem,.36fr) minmax(0,.64fr);gap:.6rem;padding:.55rem 0;border-bottom:1px solid var(--line-soft);font-size:.84rem;line-height:1.45}
.cmp-spec-item:last-child{border-bottom:0}
.cmp-spec-label{color:var(--muted);font-weight:650;overflow-wrap:anywhere}
.cmp-spec-value{margin:0;color:var(--ink);font-weight:650;overflow-wrap:anywhere}
.cmp-overview-list{margin:0;padding:0 0 0 1.15rem;display:grid;gap:.45rem;color:var(--muted);font-size:.86rem;overflow-wrap:anywhere}
.cmp-overview-list li::marker{color:var(--green)}
.cmp-overview-list + .cmp-specs-grid{margin-top:.75rem;border-top:1px solid var(--line-soft)}

/* Disclaimer + Footer */
.cmp-disclaimer{margin-top:1.75rem;padding:1rem 1.2rem;border-radius:1rem;background:#eef5f0;border:1px solid #d5e4da;color:#3d5347;font-size:.78rem;line-height:1.55;display:flex;align-items:flex-start;gap:.75rem}
.cmp-disclaimer svg{width:1.15rem;height:1.15rem;color:var(--green);flex-shrink:0;margin-top:.1rem}
.cmp-disclaimer strong{color:var(--ink)}
.cmp-disclaimer ul{margin:.25rem 0 0;padding-left:1.05rem}

.cmp-footer{margin-top:2.5rem;border-top:1px solid var(--line);background:#fff}
.cmp-footer-inner{max-width:1160px;margin:0 auto;padding:1.4rem 1.25rem;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:1rem;font-size:.78rem;color:var(--muted)}
.cmp-footer-links{display:flex;align-items:center;flex-wrap:wrap;gap:1.1rem}
.cmp-footer-links a{color:var(--muted);text-decoration:none;font-weight:600}
.cmp-footer-links a:hover{color:var(--green)}

/* Lightbox */
.cmp-lightbox{position:fixed;inset:0;z-index:80;display:grid;place-items:center;padding:1.25rem;background:rgba(10,24,17,.88);backdrop-filter:blur(8px)}
.cmp-lightbox[hidden]{display:none!important}
.cmp-lightbox img{max-width:min(94vw,1080px);max-height:86vh;border-radius:.85rem;background:#fff;object-fit:contain;box-shadow:0 24px 70px rgba(0,0,0,.45)}
.cmp-lightbox-close{position:fixed;top:1rem;right:1rem;width:2.6rem;height:2.6rem;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(15,35,25,.75);color:#fff;font-size:1.3rem;cursor:pointer;display:grid;place-items:center}

/* Toast */
.cmp-toast{position:fixed;right:1.25rem;bottom:1.25rem;z-index:70;padding:.72rem 1rem;border-radius:.78rem;background:#0e1e16;color:#ecfdf5;font-size:.78rem;font-weight:700;box-shadow:0 14px 34px rgba(0,0,0,.22);border:1px solid rgba(74,222,128,.25)}
.cmp-toast[hidden]{display:none!important}

/* Error / 404 Page */
.cmp-notfound{max-width:34rem;margin:5rem auto;padding:2.4rem 1.75rem;text-align:center}
.cmp-notfound-icon{display:grid;width:3.5rem;height:3.5rem;margin:0 auto 1rem;place-items:center;border-radius:1rem;background:var(--green-soft);color:var(--green)}
.cmp-notfound h1{margin:0;font-family:var(--heading);font-size:1.5rem;font-weight:800}
.cmp-notfound p{margin:.55rem 0 1.4rem;color:var(--muted);font-size:.9rem}

@media(max-width:740px){
  .cmp-hero{grid-template-columns:minmax(0,1fr);gap:.7rem}
  .cmp-stage{height:clamp(9rem,48vw,13rem)}
  .cmp-offer-card{grid-template-columns:minmax(0,1fr) auto}
  .cmp-offer-actions{grid-column:1/-1;justify-content:flex-start}
  .cmp-offer-actions .cmp-btn{flex:1;min-height:2.75rem}
}
@media(max-width:480px){
  .cmp-header-inner{padding:.55rem .8rem}
  .cmp-brand-tag,.cmp-nav-link.is-hide-sm{display:none}
  .cmp-wrap{padding:.75rem .72rem 2.25rem}
  .cmp-breadcrumb{margin-bottom:.65rem}
  .cmp-breadcrumb .current{max-width:60vw}
  .cmp-summary-card,.cmp-specs-card{padding:.9rem}
  .cmp-summary-card{gap:.7rem}
  .cmp-gallery-card{padding:.5rem}
  .cmp-detail-grid{margin-top:1.05rem;gap:1.15rem}
  .cmp-hero-ctas .cmp-btn{padding:.55rem .45rem;font-size:.8rem}
  .cmp-offer-controls{width:100%;gap:.35rem}
  .cmp-filter-btn{height:2.35rem;padding:0 .55rem}
  .cmp-sort-select{min-width:0;flex:1;height:2.85rem;font-size:.72rem}
  .cmp-offer-card{padding:.75rem;gap:.55rem}
  .cmp-seller-avatar{display:none}
  .cmp-offer-price{font-size:1.04rem;white-space:nowrap}
  .cmp-price-block{max-width:8rem;overflow-wrap:anywhere}
  .cmp-spec-item{gap:.5rem}
  .cmp-notfound{margin:2.5rem .6rem}
}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.cmp-stage img,.cmp-btn,.cmp-offer-card{transition:none}}

`;

export function buildComparisonNotFoundHtml(isUnavailable = false): string {
  const heading = isUnavailable ? "Price comparison temporarily unavailable" : "Product comparison not found";
  const body = isUnavailable
    ? "We could not load this product right now. Please try again in a moment."
    : "This comparison listing may have been removed or unpublished by Store254.";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${escapeHtml(heading)} | Store254</title>
  <link rel="icon" type="image/webp" href="/assets/store254Icon.webp">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@600;700;800&display=swap" rel="stylesheet">
  <style>${COMPARISON_PAGE_STYLES}</style>
</head>
<body>
  <header class="cmp-header">
    <div class="cmp-header-inner">
      <a class="cmp-brand" href="/"><img src="/assets/store254Logo.webp" alt="Store254"><span class="cmp-brand-tag">Price Compare</span></a>
      <nav class="cmp-header-nav"><a class="cmp-nav-link" href="/stores">Browse stores</a></nav>
    </div>
  </header>
  <main class="cmp-wrap">
    <section class="cmp-card cmp-notfound">
      <div class="cmp-notfound-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
      </div>
      <h1>${escapeHtml(heading)}</h1>
      <p>${escapeHtml(body)}</p>
      <a class="cmp-btn cmp-btn-primary" href="/">Back to Store254</a>
    </section>
  </main>
</body>
</html>`;
}

export function buildComparisonPageHtml(
  product: ComparisonProductPayload,
  slug: string
): string {
  const rawTitle = String(product.title || "Product price comparison").trim();
  const title = escapeHtml(rawTitle);
  const canonicalUrl = `https://${PRIMARY_DOMAIN}/compare/${encodeURIComponent(slug)}`;

  const productImages = normalizeImages(product);
  const primaryImage = productImages[0] || "";
  const ogImageUrl = primaryImage
    ? primaryImage.startsWith("/") ? `https://${PRIMARY_DOMAIN}${primaryImage}` : primaryImage
    : "";
  const ogImageMeta = ogImageUrl
    ? `<meta property="og:image" content="${escapeHtml(ogImageUrl)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${escapeHtml(ogImageUrl)}">`
    : `<meta name="twitter:card" content="summary">`;

  const { intro, specs } = parseDescriptionAndSpecs(product.description, product.attributes);
  const identity = [["Brand",product.brand],["Model",product.model],["Variant",product.variant]] as const;
  for (const [label,value] of identity) { if (!value) continue; const i=specs.findIndex(spec=>spec.label.toLowerCase()===label.toLowerCase()); if (i>=0) specs.splice(i,1); specs.unshift({label,value:String(value)}); }
  const overview = intro.split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}\d])/u).map((line) => line.trim()).filter(Boolean);

  const rawOffers = Array.isArray(product.offers) ? product.offers : [];
  const offers = [...rawOffers]
    .map((offer) => ({
      delivery: String(offer.delivery || "UNSPECIFIED").toUpperCase(),
      condition: String(offer.condition || "UNSPECIFIED").toUpperCase(),
      sellerName: String(offer.sellerName || "Seller").trim(),
      price: Number(offer.price || 0),
      originalPrice: Number(offer.originalPrice || 0),
      originalPriceCheckedOn: String(offer.originalPriceCheckedOn || ""),
      offerType: String(offer.offerType || "ONLINE").toUpperCase(),
      coverage: String(offer.coverage || "GLOBAL").toUpperCase(),
      constituencyName: offer.constituencyName ? String(offer.constituencyName).trim() : "",
      countyName: offer.countyName ? String(offer.countyName).trim() : "",
      countyId: String(offer.countyId || ""), constituencyId: String(offer.constituencyId || ""), locationId: String(offer.locationId || ""),
      areaLatitude: typeof offer.areaLatitude === "number" && Number.isFinite(offer.areaLatitude) && Math.abs(offer.areaLatitude) <= 90 ? offer.areaLatitude : null,
      areaLongitude: typeof offer.areaLongitude === "number" && Number.isFinite(offer.areaLongitude) && Math.abs(offer.areaLongitude) <= 180 ? offer.areaLongitude : null,
      locationName: offer.locationName ? String(offer.locationName).trim() : "",
      productUrl: sanitizeHttpUrl(offer.productUrl),
      address: offer.address ? String(offer.address).trim() : "",
      contactPhone: offer.contactPhone ? String(offer.contactPhone).trim() : "",
    }))
    .sort((a, b) => (a.price > 0 ? a.price : Infinity) - (b.price > 0 ? b.price : Infinity));

  const validPrices = offers.map((o) => o.price).filter((p) => Number.isFinite(p) && p > 0);
  const lowestPrice = validPrices.length ? Math.min(...validPrices) : 0;
  const highestPrice = validPrices.length ? Math.max(...validPrices) : 0;
  const marketPrice = Number(product.marketPrice || 0);
  const bestOffer = offers.find((offer) => Number.isFinite(offer.price) && offer.price > 0) || null;
  const sellerCount = new Set(offers.filter((offer) => Number.isFinite(offer.price) && offer.price > 0)
    .map((offer) => offer.sellerName.toLowerCase())).size;
  const seoPageTitle = rawTitle.length + " | Price comparison in Kenya".length <= 80
    ? `${rawTitle} | Price comparison in Kenya` : rawTitle;
  const seoLead = lowestPrice > 0
    ? `From ${formatKes(lowestPrice)}. Compare ${rawTitle} from ${sellerCount} Kenyan seller${sellerCount === 1 ? "" : "s"}.`
    : `Compare ${rawTitle} in Kenya. See product specifications and available seller links.`;
  const rawMeta = [seoLead, intro].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  const cut = Array.from(rawMeta).slice(0, 160).join("");
  const rawMetaDesc = Array.from(rawMeta).length > 160 ? cut.replace(/\s+\S*$/, "") + "…" : rawMeta;
  const metaDesc = escapeHtml(rawMetaDesc);
  const updatedLabel = formatUpdatedDate(product.updatedAt || product.createdAt);

  const hasOnlineOffer = offers.some((o) => o.offerType === "ONLINE" || o.offerType === "BOTH");
  const hasPhysicalOffer = offers.some((o) => o.offerType === "PHYSICAL" || o.offerType === "BOTH");
  const showTypeFilters = hasOnlineOffer && hasPhysicalOffer && offers.length > 1;

  // Market savings badge
  let savingsPillHtml = "";
  if (lowestPrice > 0 && marketPrice > 0) {
    const diff = marketPrice - lowestPrice;
    const pct = Math.round((Math.abs(diff) / marketPrice) * 100);
    if (diff > 0) {
      savingsPillHtml = `<span class="cmp-save-pill is-save">Save ${escapeHtml(formatKes(diff))}${pct > 0 ? ` (${pct}% below market)` : ""}</span>`;
    } else if (diff < 0 && pct > 0) {
      savingsPillHtml = `<span class="cmp-save-pill">${pct}% above benchmark</span>`;
    } else {
      savingsPillHtml = `<span class="cmp-save-pill is-save">Matches market benchmark</span>`;
    }
  }

  // Gallery markup
  const galleryHtml = productImages.length
    ? `
      <div class="cmp-stage" id="cmp-stage" role="button" tabindex="0" aria-label="Open full-size product photo">
        <img id="cmp-main-img" src="${escapeHtml(primaryImage)}" alt="${title}">
        <span class="cmp-zoom-hint"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6M8 11h6"/></svg>Tap to zoom</span>
        ${productImages.length > 1 ? `<span class="cmp-photo-counter" id="cmp-photo-counter">1 / ${productImages.length}</span>` : ""}
      </div>
      ${productImages.length > 1 ? `
      <div class="cmp-thumbs" role="group" aria-label="Product photos">
        ${productImages.map((src, idx) => `<button type="button" class="cmp-thumb${idx === 0 ? " is-active" : ""}" data-thumb-src="${escapeHtml(src)}" data-thumb-index="${idx}" aria-label="View photo ${idx + 1}"><img src="${escapeHtml(src)}" alt="${title} thumbnail ${idx + 1}" loading="lazy"></button>`).join("")}
      </div>` : ""}
    `
    : "";

  // Offers list markup
  const offersHtml = offers.length
    ? offers.map((offer) => {
        const verifiedAt = Date.parse(offer.originalPriceCheckedOn + "T00:00:00Z");
        const saleAge = Date.now() - verifiedAt;
        const sale = Boolean(offer.productUrl) && Number.isSafeInteger(offer.originalPrice) && offer.originalPrice > offer.price
          && saleAge >= 0 && saleAge < 7 * 24 * 60 * 60 * 1000;
        const isBest = offer === bestOffer;
        const typeMeta = getOfferTypeMeta(offer.offerType);
        const locMain = buildOfferLocationText(offer);
        const locSub = offer.address && offer.address !== locMain ? offer.address : "";
        const telHref = sanitizeTelHref(offer.contactPhone);
        const delivery = offer.delivery === "YES" ? "Delivery available" : offer.delivery === "NO" ? "No delivery" : "";
        const condition = offer.condition === "UNSPECIFIED" ? "" : offer.condition.charAt(0) + offer.condition.slice(1).toLowerCase();
        const facts = [condition, delivery].filter(Boolean).join(" · ");
        const delta = offer.price - lowestPrice;
        const deltaHtml = !(offer.price > 0) || !lowestPrice ? "" : isBest
          ? `<span class="cmp-offer-delta is-best">Lowest price</span>`
          : delta > 0
            ? `<span class="cmp-offer-delta">+${escapeHtml(formatKes(delta))} vs lowest</span>`
            : `<span class="cmp-offer-delta">Same as lowest</span>`;
        const mapsHref = offer.coverage === "LOCAL" && offer.address
          ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent([offer.sellerName,offer.address,locMain,"Kenya"].filter(Boolean).join(", "))
          : "";
        const areaMap = offer.coverage === "LOCAL" && offer.areaLatitude !== null && offer.areaLongitude !== null
          ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(offer.areaLatitude + "," + offer.areaLongitude) : "";

        return `
        <article class="cmp-offer-card${isBest ? " is-best" : ""}" data-offer-type="${escapeHtml(typeMeta.filterKey)}" data-offer-price="${offer.price}" data-offer-name="${escapeHtml(offer.sellerName.toLowerCase())}" data-coverage="${escapeHtml(offer.coverage)}" data-county="${escapeHtml(offer.countyId)}" data-constituency="${escapeHtml(offer.constituencyId)}" data-town="${escapeHtml(offer.locationId)}">
          <div class="cmp-seller-block">
            <span class="cmp-seller-avatar" aria-hidden="true">${escapeHtml(offer.sellerName.slice(0, 1).toUpperCase() || "S")}</span>
            <div class="cmp-seller-info">
              <div class="cmp-seller-name-row">
                <strong class="cmp-seller-name">${escapeHtml(offer.sellerName)}</strong>
                ${isBest ? `<span class="cmp-best-badge">★ Best deal</span>` : ""}
              </div>
              <div class="cmp-seller-meta">
                <span class="cmp-type-pill ${typeMeta.badgeClass}">${escapeHtml(typeMeta.label)}</span><span data-ripple-label class="cmp-loc-sub" hidden></span>
              </div>
              <div class="cmp-loc-block">
                <span class="cmp-loc-main">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
                  ${escapeHtml(locMain)}
                </span>
                ${locSub ? `<span class="cmp-loc-sub">${escapeHtml(locSub)}</span>` : ""}
                ${mapsHref && offer.productUrl ? `<a class="cmp-loc-sub" href="${escapeHtml(mapsHref)}" target="_blank" rel="noopener noreferrer">Find listed shop address on map</a>` : areaMap ? `<a class="cmp-loc-sub" href="${escapeHtml(areaMap)}" target="_blank" rel="noopener noreferrer">View mapped area (not shop pin)</a>` : ""}
              </div>
              ${facts ? `<span class="cmp-offer-facts">${escapeHtml(facts)}</span>` : ""}
            </div>
          </div>

          <div class="cmp-price-block">
            ${sale ? `<div class="cmp-seller-original"><span>Seller’s listed original</span> <s>${escapeHtml(formatKes(offer.originalPrice))}</s></div>` : ""}
            <div>${sale ? '<span class="cmp-seller-sale-label">Offer price</span>' : ""}<strong class="cmp-offer-price">${offer.price > 0 ? escapeHtml(formatKes(offer.price)) : "Price not listed"}</strong></div>
            ${deltaHtml}
          </div>

          <div class="cmp-offer-actions">
            ${telHref ? `<a class="cmp-btn cmp-btn-secondary cmp-offer-cta" href="${escapeHtml(telHref)}" aria-label="Call ${escapeHtml(offer.sellerName)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg><span>Call</span></a>` : ""}
            ${offer.productUrl
              ? `<a class="cmp-btn ${isBest ? "cmp-btn-primary" : "cmp-btn-secondary"} cmp-offer-cta" href="${escapeHtml(offer.productUrl)}" target="_blank" rel="nofollow sponsored noopener noreferrer"><span>Visit seller</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg></a>`
              : mapsHref
                ? `<a class="cmp-btn ${isBest ? "cmp-btn-primary" : "cmp-btn-secondary"} cmp-offer-cta" href="${escapeHtml(mapsHref)}" target="_blank" rel="noopener noreferrer"><span>Directions (address search)</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg></a>`
                : `<span class="cmp-badge cmp-badge-muted">In-store only</span>`}
          </div>
        </article>`;
      }).join("")
    : `<div class="cmp-empty-offers">No seller offers are currently listed for this product. Check back soon.</div>`;

  // Comparison pages report seller list prices, not Store254 inventory.
  const structuredOffers = offers.filter((offer) => Number.isFinite(offer.price) && offer.price > 0)
    .map((offer) => ({
      "@type": "Offer", priceCurrency: "KES", price: offer.price, url: offer.productUrl || undefined,
      seller: { "@type": "Organization", name: offer.sellerName },
    }));
  const jsonLdPayload: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: rawTitle,
    description: rawMetaDesc,
    url: canonicalUrl,
    ...(productImages.length
      ? { image: productImages.map((src) => (src.startsWith("/") ? `https://${PRIMARY_DOMAIN}${src}` : src)) }
      : {}),
    ...(structuredOffers.length > 1 ? {
      offers: { "@type": "AggregateOffer", priceCurrency: "KES", lowPrice: lowestPrice, highPrice: highestPrice,
        offerCount: structuredOffers.length, offers: structuredOffers },
    } : structuredOffers.length === 1 ? { offers: structuredOffers[0] } : {}),
  };
  const jsonLd = JSON.stringify(jsonLdPayload).replace(/</g, "\\u003c");

  const fullSpecsSectionHtml = specs.length || overview.length
    ? `<section class="cmp-section" id="specifications" aria-labelledby="cmp-specs-title">
        <div class="cmp-section-head">
          <div><p class="cmp-eyebrow">PRODUCT DETAILS</p><h2 id="cmp-specs-title">Product specs</h2></div>
        </div>
        <div class="cmp-card cmp-specs-card">
          ${overview.length ? `<ul class="cmp-overview-list">${overview.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
          ${specs.length ? `<dl class="cmp-specs-grid">
            ${specs.map((spec) => `<div class="cmp-spec-item"><dt class="cmp-spec-label">${escapeHtml(spec.label)}</dt><dd class="cmp-spec-value">${escapeHtml(spec.value)}</dd></div>`).join("")}
          </dl>` : ""}
        </div>
      </section>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#07834e">
  <title>${escapeHtml(seoPageTitle)}</title>
  <meta name="description" content="${metaDesc}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <link rel="icon" type="image/webp" href="/assets/store254Icon.webp">
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
  <meta property="og:type" content="product">
  <meta property="og:site_name" content="Store254">
  <meta property="og:title" content="${escapeHtml(seoPageTitle)}">
  <meta property="og:description" content="${metaDesc}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta name="twitter:title" content="${escapeHtml(seoPageTitle)}">
  <meta name="twitter:description" content="${metaDesc}">
  ${lowestPrice > 0 ? `<meta property="product:price:amount" content="${lowestPrice}"><meta property="product:price:currency" content="KES">` : ""}
  ${ogImageMeta}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@600;700;800&display=swap" rel="stylesheet">
  <script type="application/ld+json">${jsonLd}</script>
  <style>${COMPARISON_PAGE_STYLES}</style>
</head>
<body>
  <header class="cmp-header">
    <div class="cmp-header-inner">
      <a class="cmp-brand" href="/" aria-label="Store254 home">
        <img src="/assets/store254Logo.webp" alt="Store254">
        <span class="cmp-brand-tag">Price Compare</span>
      </a>
      <nav class="cmp-header-nav" aria-label="Comparison page navigation">
        <a class="cmp-nav-link is-hide-sm" href="/">Compare prices</a>
        <a class="cmp-nav-link is-hide-sm" href="/#seller">Add an offer</a>
        <button type="button" id="cmp-share-btn" class="cmp-share-btn" aria-label="Share this price comparison">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
          <span>Share</span>
        </button>
      </nav>
    </div>
  </header>

  <main class="cmp-wrap">
    <nav class="cmp-breadcrumb" aria-label="Breadcrumb">
      <a href="/">Marketplace</a>
      <span class="sep">/</span>
      <span class="current">${title}</span>
    </nav>

    <section class="cmp-hero${productImages.length ? "" : " has-no-photo"}" aria-labelledby="cmp-page-title">
      <div class="cmp-card cmp-summary-card">
        <div class="cmp-badges">
          <span class="cmp-badge cmp-badge-live"><i></i>Price check</span>
          ${product.isFeatured ? `<span class="cmp-badge cmp-badge-featured">★ Featured</span>` : ""}
          ${updatedLabel ? `<span class="cmp-badge cmp-badge-muted">Updated ${escapeHtml(updatedLabel)}</span>` : ""}
        </div>

        <h1 class="cmp-title" id="cmp-page-title">${title}</h1>

        ${lowestPrice > 0 ? `
        <div class="cmp-price-hero">
          <div class="cmp-price-hero-top">
            <div>
              <span class="cmp-price-label">Lowest listed price</span>
              <strong class="cmp-price-main">${escapeHtml(formatKes(lowestPrice))}</strong>
            </div>
            ${marketPrice > 0 ? `
            <div class="cmp-price-ref">
              <span>Market benchmark</span>
              <strong>${escapeHtml(formatKes(marketPrice))}</strong>
            </div>` : ""}
          </div>
          <div class="cmp-price-pills">
            ${savingsPillHtml}
            <span>${sellerCount} seller${sellerCount === 1 ? "" : "s"} compared${highestPrice > lowestPrice ? ` &middot; up to ${escapeHtml(formatKes(highestPrice))}` : ""}</span>
          </div>
        </div>` : `<div class="cmp-price-empty">${marketPrice > 0 ? `Market price reference: <strong>${escapeHtml(formatKes(marketPrice))}</strong> · ` : ""}No active seller prices listed yet.</div>`}

        <div class="cmp-hero-ctas">
          <a class="cmp-btn cmp-btn-primary" href="#compare-sellers">${offers.length ? "Compare sellers" : "See seller listings"}<span aria-hidden="true">↓</span></a>
          ${fullSpecsSectionHtml ? `<a class="cmp-btn cmp-btn-secondary" href="#specifications">Product specs</a>` : ""}
        </div>
      </div>
      ${productImages.length ? `<div class="cmp-card cmp-gallery-card">${galleryHtml}</div>` : ""}
    </section>

    <div class="cmp-detail-grid${fullSpecsSectionHtml ? " has-specs" : ""}">
      <section class="cmp-section" id="compare-sellers" aria-labelledby="cmp-sellers-title">
        <div class="cmp-section-head">
          <div>
            <p class="eyebrow cmp-eyebrow">WHERE TO BUY IN KENYA</p>
            <h2 id="cmp-sellers-title">Compare seller prices</h2>
            <p class="cmp-section-sub">${offers.length ? "Check stock, final price and warranty with the seller." : "Seller offers will appear here when available."}</p>
          </div>
          ${offers.length > 1 ? `
          <div class="cmp-offer-controls">
            ${showTypeFilters ? `
            <div class="cmp-filter-group" role="group" aria-label="Filter sellers by type">
              <button type="button" class="cmp-filter-btn is-active" data-filter-type="ALL" aria-pressed="true">All</button>
              <button type="button" class="cmp-filter-btn" data-filter-type="ONLINE" aria-pressed="false">Online</button>
              <button type="button" class="cmp-filter-btn" data-filter-type="PHYSICAL" aria-pressed="false">Shops</button>
            </div>` : ""}
            <select id="cmp-sort-select" class="cmp-sort-select" aria-label="Sort seller offers">
              <option value="PRICE_ASC">Lowest price first</option>
              <option value="NEAREST" id="cmp-nearest-sort" hidden>Nearest mapped centre</option>
              <option value="PRICE_DESC">Highest price first</option>
              <option value="NAME_ASC">Seller A–Z</option>
            </select>
          </div>` : ""}
          ${product.id ? `<a class="cmp-btn cmp-btn-secondary cmp-offer-cta" id="cmp-add-price" href="#submit-price">Add your price</a>` : ""}
        </div>

        <div id="cmp-area-filter" hidden class="cmp-section-sub"><span id="cmp-area-label" role="status"></span> <button type="button" class="cmp-btn cmp-btn-secondary" id="cmp-clear-area">Show all Kenya sellers</button></div><div id="cmp-offers-list" class="cmp-offers-list">
          ${offersHtml}
        </div>
      </section>
      ${fullSpecsSectionHtml}
    </div>

    ${product.id ? `<details class="cmp-submission" id="submit-price">
      <summary>Submit your store’s price</summary>
      <p>For stores and platforms. Your offer will appear after Store254 reviews and approves it.</p>
      <form id="cmp-submission-form" data-product-id="${escapeHtml(product.id)}">
        <label>Store or platform name <input name="sellerName" required maxlength="120"></label>
        <label>Price (KES) <input name="price" type="number" min="1" max="100000000" step="1" required></label>
        <label>Seller type <select name="offerType"><option value="ONLINE">Online store</option><option value="PHYSICAL">Physical shop</option><option value="BOTH">Online and physical</option></select></label>
        <label>Product page URL <input name="productUrl" type="url" required maxlength="2048"></label>
        <div id="cmp-shop-fields" hidden>
          <label>County <select name="countyId"><option value="">Choose a county</option></select></label>
          <label>Constituency <select name="constituencyId"><option value="">Any constituency</option></select></label>
          <label>Search town or shopping centre <input type="search" id="cmp-location-query" maxlength="100" placeholder="e.g. CBD" autocomplete="off"></label>
          <label>Mapped town / shopping centre <select name="locationId"><option value="">Choose a centre (optional)</option></select></label>
          <label>Other area name (if not listed) <input name="locationName" maxlength="100" placeholder="e.g. Starehe, CBD"></label>
          <label>Shop address <input name="address" maxlength="240"></label>
          <label>Shop phone <input name="contactPhone" type="tel" maxlength="32"></label>
        </div>
        <label>Product condition <select name="condition"><option value="UNSPECIFIED">Unspecified</option><option value="NEW">New</option><option value="REFURBISHED">Refurbished</option><option value="USED">Used</option></select></label>
        <label>Delivery <select name="delivery"><option value="UNSPECIFIED">Unspecified</option><option value="YES">Available</option><option value="NO">Not available</option></select></label>
        <label>Contact email for review <input name="contactEmail" type="email" maxlength="254" required></label>
        <button class="cmp-btn cmp-btn-primary" type="submit">Submit for review</button>
        <p id="cmp-submission-result" role="status" aria-live="polite"></p>
      </form>
    </details>` : ""}
    <aside class="cmp-disclaimer" aria-label="Price comparison disclaimer">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
      <div><strong>Before you buy</strong><ul><li>Store254 compares prices. You buy directly from the seller.</li><li>Confirm the model, stock, delivery fees and warranty with the seller.</li></ul></div>
    </aside>
  </main>

  <footer class="cmp-footer">
    <div class="cmp-footer-inner">
      <span>&copy; ${new Date().getUTCFullYear()} Store254 &bull; Kenya Online Stores &amp; Price Comparison</span>
      <nav class="cmp-footer-links" aria-label="Footer links">
        <a href="/">Marketplace</a>
        <a href="/#seller">Add an offer</a>
        <a href="/about">About</a>
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a><a href="/#report">Report copyright</a>
      </nav>
    </div>
  </footer>

  <div id="cmp-lightbox" class="cmp-lightbox" role="dialog" aria-modal="true" aria-label="Full-size product photo" hidden>
    <button type="button" id="cmp-lightbox-close" class="cmp-lightbox-close" aria-label="Close photo">&times;</button>
    <img id="cmp-lightbox-img" src="" alt="${title}">
  </div>
  <div id="cmp-toast" class="cmp-toast" role="status" aria-live="polite" hidden></div>

  <script>
  (() => {
    const mainImg = document.getElementById("cmp-main-img");
    const counter = document.getElementById("cmp-photo-counter");
    const thumbs = Array.from(document.querySelectorAll("[data-thumb-src]"));
    const stage = document.getElementById("cmp-stage");
    const lightbox = document.getElementById("cmp-lightbox");
    const lightboxImg = document.getElementById("cmp-lightbox-img");
    const lightboxClose = document.getElementById("cmp-lightbox-close");
    const toast = document.getElementById("cmp-toast");
    let toastTimer = null;

    const showToast = (msg) => {
      if (!toast) return;
      toast.textContent = msg;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toast.hidden = true; }, 2800);
    };

    thumbs.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!mainImg) return;
        mainImg.src = btn.dataset.thumbSrc || "";
        thumbs.forEach((t) => t.classList.toggle("is-active", t === btn));
        if (counter) counter.textContent = (Number(btn.dataset.thumbIndex || 0) + 1) + " / " + thumbs.length;
      });
    });

    const openLightbox = () => {
      if (!mainImg || !lightbox || !lightboxImg) return;
      lightboxImg.src = mainImg.currentSrc || mainImg.src;
      lightbox.hidden = false;
    };
    const closeLightbox = () => { if (lightbox) lightbox.hidden = true; };
    if (stage && mainImg) {
      stage.addEventListener("click", openLightbox);
      stage.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openLightbox(); } });
    }
    lightboxClose?.addEventListener("click", closeLightbox);
    lightbox?.addEventListener("click", (e) => { if (e.target === lightbox) closeLightbox(); });
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeLightbox(); });

    // Share button
    document.getElementById("cmp-share-btn")?.addEventListener("click", async () => {
      const shareData = { title: document.title, url: window.location.href };
      try {
        if (navigator.share) { await navigator.share(shareData); return; }
        await navigator.clipboard.writeText(window.location.href);
        showToast("Link copied to clipboard");
      } catch {
        showToast("Copy the link from your address bar");
      }
    });

    const submissionDetails = document.getElementById("submit-price");
    if (location.hash === "#submit-price" && submissionDetails) submissionDetails.open = true;
    document.getElementById("cmp-add-price")?.addEventListener("click", () => { if (submissionDetails) submissionDetails.open = true; });
    const submissionForm = document.getElementById("cmp-submission-form");
    let townRequest=0, constituencyRequest=0, locationTimer;
    const updateTownList = async () => {
      if (!submissionForm) return;
      const id=++townRequest, county=submissionForm.elements.namedItem("countyId").value;
      const constituency=submissionForm.elements.namedItem("constituencyId").value;
      const select=submissionForm.elements.namedItem("locationId"); select.replaceChildren(new Option("Choose a centre (optional)",""));
      if (!county) return;
      const qs=new URLSearchParams({countyId:county,q:document.getElementById("cmp-location-query").value.trim(),limit:"50"});
      if(constituency)qs.set("constituencyId",constituency);
      try{
        const response=await fetch("/api/platform/locations/towns?"+qs),data=await response.json();
        if(id!==townRequest||!response.ok)return;
        (data.locations||[]).forEach(item=>select.add(new Option(item.name+" ("+item.constituencyName+")",item.id)));
      }catch{}
    };
    const updateConstituencies = async () => {
      if(!submissionForm)return;
      const id=++constituencyRequest, county=submissionForm.elements.namedItem("countyId").value;
      const select=submissionForm.elements.namedItem("constituencyId");select.replaceChildren(new Option("Any constituency",""));
      document.getElementById("cmp-location-query").value="";
      void updateTownList();
      if(!county)return;
      try{const response=await fetch("/api/platform/locations/constituencies?countyId="+encodeURIComponent(county)),data=await response.json();
        if(id===constituencyRequest&&response.ok)(data.constituencies||[]).forEach(item=>select.add(new Option(item.name,item.id)));
      }catch{}
    };
    submissionForm?.elements.namedItem("countyId").addEventListener("change",updateConstituencies);
    submissionForm?.elements.namedItem("constituencyId").addEventListener("change",()=>void updateTownList());
    document.getElementById("cmp-location-query")?.addEventListener("input",()=>{clearTimeout(locationTimer);locationTimer=setTimeout(updateTownList,250);});
    const updateSubmissionType = async () => {
      if (!submissionForm) return;
      const type = submissionForm.elements.namedItem("offerType").value;
      const shop = document.getElementById("cmp-shop-fields");
      const county = submissionForm.elements.namedItem("countyId");
      shop.hidden = type === "ONLINE";
      county.required = !shop.hidden;
      submissionForm.elements.namedItem("productUrl").required = type !== "PHYSICAL";
      if (!shop.hidden && county.options.length === 1) {
        try {
          const response = await fetch("/api/platform/locations/counties");
          const data = await response.json();
          if (!response.ok || !Array.isArray(data.counties)) throw new Error("County list unavailable");
          data.counties.forEach(item => county.add(new Option(item.name, item.id)));
        } catch { document.getElementById("cmp-submission-result").textContent = "Could not load counties. Select the seller type again to retry."; }
      }
    };
    submissionForm?.elements.namedItem("offerType").addEventListener("change", updateSubmissionType);
    submissionForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const result = document.getElementById("cmp-submission-result");
      const button = submissionForm.querySelector("button[type=submit]");
      const fields = Object.fromEntries(new FormData(submissionForm));
      fields.price = Number(fields.price);
      if (fields.offerType === "ONLINE") {
        delete fields.countyId;
        delete fields.constituencyId;
        delete fields.locationId;
        delete fields.locationName;
        delete fields.address;
        delete fields.contactPhone;
      }
      button.disabled = true;
      result.textContent = "Submitting…";
      try {
        const response = await fetch("/api/platform/comparisons/" + encodeURIComponent(submissionForm.dataset.productId) + "/submissions", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields)
        });
        if (!response.ok) throw new Error("Submission failed");
        submissionForm.reset();
        void updateConstituencies();
        void updateSubmissionType();
        result.textContent = "Submitted for review. Your price is not live yet.";
      } catch {
        result.textContent = "Could not submit your price. Check your details and try again.";
      } finally { button.disabled = false; }
    });

    // Offer filter & sort
    const list = document.getElementById("cmp-offers-list");
    const sortSelect = document.getElementById("cmp-sort-select");
    const filterBtns = Array.from(document.querySelectorAll("[data-filter-type]"));
    let activeType = "ALL";
    const scope = new URLSearchParams(location.search);
    let scopedCounty=scope.get("county")||"",scopedConstituency=scope.get("constituency")||"",scopedTown=scope.get("town")||"";
    let includeNational=scope.get("nationwide")!=="0",ringMap=new Map(),originName="",stage=0,rippleStatus="",loadingRipple=Boolean(scopedTown);
    const requestedStage=scope.get("ripple")==="exact"?0:scope.has("ring")?Math.min(6,Math.max(0,Number(scope.get("ring"))||0)):scope.get("nearby")==="1"?6:0;
    const stageNames=["Exact centre","8 nearest linked centres","Constituency & local hubs","Regional trading towns","Major national hubs","Nationwide dispatch","Location not mapped"];
    const ringInfo=(card)=>{
      if(card.dataset.coverage!=="LOCAL")return {ring:5,distanceKm:null};
      if(card.dataset.town&&card.dataset.town===scopedTown)return {ring:0,distanceKm:0};
      return ringMap.get(card.dataset.town)||{ring:6,distanceKm:null};
    };
    const ringLabel=info=>info.ring===0?"In selected centre":info.ring===5?"Nationwide offer":info.ring===6?"Local seller; centre not verified":stageNames[info.ring]+(Number.isFinite(info.distanceKm)?" | "+info.distanceKm.toFixed(1)+" km "+(info.distanceKind==="linked_centre"?"linked-centre":"straight-line"):"");
    const locationMatch=(card)=>{
      if(!scopedCounty)return true;
      if(scopedTown){const info=ringInfo(card);return info.ring<=stage&&(includeNational||info.ring!==5);}
      if(card.dataset.coverage!=="LOCAL")return includeNational;
      if(scopedConstituency)return card.dataset.constituency===scopedConstituency;
      return card.dataset.county===scopedCounty;
    };
    const areaFilter=document.getElementById("cmp-area-filter"),areaLabel=document.getElementById("cmp-area-label");
    const applyAreaFilter = async () => {
      if(!scopedCounty)return;
      areaFilter.hidden=false;
      if(scopedTown){
        const current=scopedTown,nearest=document.getElementById("cmp-nearest-sort");if(nearest){nearest.hidden=false;sortSelect.value="NEAREST";}
        applyOfferView();
        try{const r=await fetch("/api/platform/comparisons/ripple?locationId="+encodeURIComponent(current)),d=await r.json();
          if(scopedTown!==current)return;if(!r.ok||!d.success||d.data?.origin?.id!==current)throw Error();
          ringMap=new Map((d.data.locations||[]).map(n=>[n.id,n]));originName=d.data.origin.name;stage=requestedStage;
        }catch{if(scopedTown!==current)return;rippleStatus="Connected centres unavailable. Showing only the selected centre.";}
        loadingRipple=false;applyOfferView();
      }
    };
    document.getElementById("cmp-clear-area")?.addEventListener("click",()=>{scopedCounty="";scopedConstituency="";scopedTown="";ringMap.clear();loadingRipple=false;areaFilter.hidden=true;const nearest=document.getElementById("cmp-nearest-sort");if(nearest){nearest.hidden=true;if(sortSelect.value==="NEAREST")sortSelect.value="PRICE_ASC";}applyOfferView();});

    const applyOfferView = () => {
      if (!list) return;
      const cards = Array.from(list.querySelectorAll(".cmp-offer-card"));
      const mode = sortSelect?.value || "PRICE_ASC";
      cards.sort((a, b) => {
        if (mode === "NAME_ASC") return String(a.dataset.offerName || "").localeCompare(String(b.dataset.offerName || ""));
        if(mode==="NEAREST"&&scopedTown){const l=ringInfo(a),r=ringInfo(b);const cmp=l.ring-r.ring||(Number.isFinite(l.distanceKm)?l.distanceKm:Infinity)-(Number.isFinite(r.distanceKm)?r.distanceKm:Infinity);if(cmp)return cmp;}
        const left = Number(a.dataset.offerPrice) || 0;
        const right = Number(b.dataset.offerPrice) || 0;
        if (left <= 0 || right <= 0) return Number(right > 0) - Number(left > 0);
        return mode === "PRICE_DESC" ? right - left : left - right;
      });
      cards.forEach((card) => {
        const type = card.dataset.offerType || "";
        const match = activeType === "ALL" || type === activeType || type === "BOTH";
        card.hidden = !match || !locationMatch(card);
        const label=card.querySelector("[data-ripple-label]");if(label){label.hidden=!scopedTown||loadingRipple;if(scopedTown&&!loadingRipple)label.textContent=ringLabel(ringInfo(card));}
        list.appendChild(card);
      });
      if(scopedCounty){if(loadingRipple)areaLabel.textContent="Loading connected centres...";else if(rippleStatus)areaLabel.textContent=rippleStatus;else if(cards.every(card=>card.hidden))areaLabel.textContent="No matching sellers in this area. Try all Kenya sellers.";else areaLabel.textContent=scopedTown?("Smart Ripple from "+(originName||"your selected centre")+" through "+stageNames[stage]+". Prices above cover all Kenya."):("Showing offers matching your selected area"+(includeNational?" plus nationwide offers.":".")+" Prices above cover all Kenya.");}
    };

    filterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        activeType = btn.dataset.filterType || "ALL";
        filterBtns.forEach((other) => {
          other.classList.toggle("is-active", other === btn);
          other.setAttribute("aria-pressed", String(other === btn));
        });
        applyOfferView();
      });
    });
    sortSelect?.addEventListener("change", applyOfferView);
    if(scopedCounty){applyOfferView();void applyAreaFilter();}
  })();
  </script>
</body>
</html>`;
}
