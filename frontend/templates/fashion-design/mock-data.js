(function (global) {
  "use strict";

  const CATEGORY_OPTIONS = [
    { value: "womenswear", label: "Womenswear", short: "Women" },
    { value: "menswear", label: "Menswear", short: "Men" },
    { value: "footwear", label: "Footwear & Shoes", short: "Shoes" },
    { value: "streetwear", label: "Streetwear & Denim", short: "Streetwear" },
    { value: "accessories", label: "Bags & Accessories", short: "Accessories" },
    { value: "custom-tailoring", label: "Bespoke Atelier", short: "Bespoke" },
  ];

  const SIZE_PRESETS = {
    apparel: ["XS", "S", "M", "L", "XL", "XXL"],
    footwear: ["EU 36", "EU 37", "EU 38", "EU 39", "EU 40", "EU 41", "EU 42", "EU 43", "EU 44", "EU 45"],
    waist: ["28", "30", "32", "34", "36", "38", "40"],
    free: ["One Size", "Custom Fit"],
  };

  const COLOR_PRESETS = [
    { name: "Charcoal Black", hex: "#1c1917" },
    { name: "Ivory Sand", hex: "#e7dccb" },
    { name: "Terracotta", hex: "#9a3412" },
    { name: "Olive Safari", hex: "#3f6212" },
    { name: "Burnished Cognac", hex: "#92400e" },
    { name: "Crimson & Gold", hex: "#991b1b" },
    { name: "Ocean Navy", hex: "#1e3a8a" },
    { name: "Triple Chalk", hex: "#f5f5f4" },
    { name: "Caramel Tan", hex: "#b45309" },
    { name: "Emerald Batik", hex: "#065f46" },
  ];

  const FABRIC_OPTIONS = [
    "100% Kitenge Wax Cotton",
    "100% European Linen",
    "Full-Grain Kenyan Leather",
    "Velvet Calfskin Suede",
    "450 GSM Brushed Cotton Fleece",
    "Viscose Rib Knit",
    "Wool-Linen Tailoring Blend",
    "Vegetable-Tanned Leather",
    "Raw Selvedge Denim",
    "Silk & Chiffon",
  ];

  const STYLE_OPTIONS = [
    "Afro-Contemporary",
    "Executive Tailored",
    "Urban Streetwear",
    "Resort Smart-Casual",
    "Minimalist Footwear",
    "Chic Evening",
    "Artisanal Kenyan",
    "Everyday Luxury",
  ];

  const DELIVERY_ZONES = [
    { id: "nairobi-cbd", label: "Nairobi CBD / Westlands / Kilimani (Same-Day Boda)", feeKes: 250, eta: "2–4 hrs" },
    { id: "nairobi-outer", label: "Nairobi Outskirts (Ruaka / Syokimau / Rongai / Kasarani)", feeKes: 400, eta: "Same day" },
    { id: "upcountry", label: "Upcountry Parcel (Mombasa, Kisumu, Nakuru, Eldoret, Thika)", feeKes: 500, eta: "Next day" },
    { id: "pickup", label: "Collect at Atelier (Kilimani Showroom)", feeKes: 0, eta: "Ready in 1 hr" },
  ];

  function getCategoryLabel(key) {
    const match = CATEGORY_OPTIONS.find((c) => c.value === key);
    return match ? match.label : String(key || "Fashion");
  }

  function resolveColorHex(name) {
    const q = String(name || "").toLowerCase();
    const match = COLOR_PRESETS.find((c) => c.name.toLowerCase() === q);
    if (match) return match.hex;
    if (q.includes("black") || q.includes("obsidian") || q.includes("jet")) return "#1c1917";
    if (q.includes("white") || q.includes("chalk") || q.includes("cream") || q.includes("ivory")) return "#f5f0e6";
    if (q.includes("olive") || q.includes("green") || q.includes("emerald")) return "#166534";
    if (q.includes("cognac") || q.includes("tan") || q.includes("brown") || q.includes("cocoa")) return "#92400e";
    if (q.includes("terracotta") || q.includes("crimson") || q.includes("red") || q.includes("rust")) return "#9a3412";
    if (q.includes("navy") || q.includes("blue") || q.includes("cobalt")) return "#1e3a8a";
    if (q.includes("gold") || q.includes("amber")) return "#d97706";
    return "#57534e";
  }

  function buildFashionArtSvg(category, accent = "#9a3412", title = "Atelier Piece", swatchHex = "#1c1917") {
    const bgMap = {
      womenswear: "#291d1b",
      menswear: "#1c242b",
      footwear: "#171717",
      streetwear: "#18181b",
      accessories: "#261c15",
      "custom-tailoring": "#1e2022",
    };
    const bg = bgMap[category] || "#1c1917";
    const safeTag = getCategoryLabel(category).toUpperCase().slice(0, 20);
    const shortTitle = String(title || "Mavazi Atelier").slice(0, 28);

    let silhouette = "";
    if (category === "footwear") {
      silhouette = `
        <path d="M165 340 C175 280 230 265 275 235 L335 190 L385 215 C420 260 470 285 565 292 C605 296 625 322 618 352 L160 352 Z" fill="${swatchHex}" stroke="#faf8f5" stroke-width="3"/>
        <path d="M158 352 L620 352 L614 374 L162 374 Z" fill="#f5f0e6"/>
        <line x1="330" y1="220" x2="380" y2="250" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
        <line x1="350" y1="238" x2="402" y2="266" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
      `;
    } else if (category === "accessories") {
      silhouette = `
        <path d="M265 195 C265 130 415 130 415 195" fill="none" stroke="${swatchHex}" stroke-width="14" stroke-linecap="round"/>
        <rect x="200" y="195" width="280" height="205" rx="14" fill="${swatchHex}" stroke="#f5f0e6" stroke-width="2.5"/>
        <line x1="200" y1="255" x2="480" y2="255" stroke="${accent}" stroke-width="3"/>
        <rect x="322" y="242" width="36" height="26" rx="4" fill="#fbbf24"/>
      `;
    } else if (category === "menswear" || category === "custom-tailoring" || category === "streetwear") {
      silhouette = `
        <path d="M235 145 L295 125 L340 158 L385 125 L445 145 L515 215 L472 252 L440 218 L440 400 L240 400 L240 218 L208 252 L165 215 Z" fill="${swatchHex}" stroke="#faf8f5" stroke-width="2.5"/>
        <path d="M295 125 L340 185 L385 125" fill="none" stroke="${accent}" stroke-width="4"/>
        <line x1="340" y1="185" x2="340" y2="395" stroke="#faf8f5" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="6 6"/>
      `;
    } else {
      // Womenswear editorial dress silhouette
      silhouette = `
        <path d="M285 125 L322 162 L358 125 L396 142 L386 228 L468 415 L212 415 L294 228 L284 142 Z" fill="${swatchHex}" stroke="#faf8f5" stroke-width="2.5"/>
        <rect x="292" y="222" width="96" height="14" rx="4" fill="${accent}"/>
        <path d="M275 305 Q340 325 405 305" fill="none" stroke="${accent}" stroke-width="3" opacity="0.85"/>
      `;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 540" width="680" height="540">
      <defs>
        <radialGradient id="glow" cx="50%" cy="38%" r="60%">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="${bg}" stop-opacity="1"/>
        </radialGradient>
      </defs>
      <rect width="680" height="540" fill="${bg}"/>
      <rect width="680" height="540" fill="url(#glow)"/>
      <rect x="26" y="26" width="628" height="488" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.5"/>
      ${silhouette}
      <rect x="44" y="42" width="188" height="28" rx="4" fill="${accent}"/>
      <text x="138" y="60" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="800" letter-spacing="1.5" fill="#ffffff">${safeTag}</text>
      <text x="340" y="476" text-anchor="middle" font-family="Georgia, serif" font-size="19" font-style="italic" fill="#faf8f5" opacity="0.9">${shortTitle.replace(/[<>&]/g, "")}</text>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  const DEMO_STORE_CONFIG = {
    id: "demo-mavazi-atelier",
    name: "Mavazi Atelier Nairobi",
    subdomain: "mavazi",
    tagline: "Editorial Kenyan Fashion, Handcrafted Shoes & Timeless Silhouettes",
    description:
      "Karibu Mavazi Atelier — curated women's & men's garments, Kenyan leather footwear, and heavyweight Nairobi streetwear crafted for bold everyday dressing.",
    logoUrl: "",
    heroBannerUrl: "",
    theme: {
      primary: "#9a3412",
      secondary: "#431407",
      accent: "#ea580c",
    },
    contact: {
      phone: "+254712345678",
      whatsapp: "254712345678",
      email: "concierge@mavaziatelier.co.ke",
      address: "1st Floor, Kilimani Mall, Argwings Kodhek Rd, Nairobi",
      hours: "Mon–Sat 9:00 AM – 7:30 PM · Sun 11:00 AM – 5:00 PM",
    },
    deliveryZones: DELIVERY_ZONES,
    templateConfig: {
      categories: ["womenswear", "menswear", "footwear", "streetwear", "accessories", "custom-tailoring"],
      sizeSystems: ["apparel-alpha", "footwear-eu", "free-size"],
      fabrics: FABRIC_OPTIONS.slice(0, 6),
      enableCustomTailoring: true,
      exchangeWindowHours: 48,
    },
  };

  const DEMO_FASHION_ITEMS = [
    {
      id: "fa-kitenge-maxi-dress",
      slug: "swahili-sunset-kitenge-maxi-wrap-dress",
      sku: "MAV-WOM-001",
      title: "Swahili Sunset Kitenge Maxi Wrap Dress",
      description:
        "Tailored in Nairobi from breathable 100% wax cotton with sculptural puff sleeves, deep side pockets, and an adjustable sash waist.",
      category: "womenswear",
      categoryLabel: "Womenswear",
      price: 4800,
      compareAtPrice: 5800,
      currency: "KES",
      sizes: ["S", "M", "L", "XL"],
      colors: [
        { name: "Crimson & Gold", hex: "#991b1b" },
        { name: "Emerald Batik", hex: "#065f46" },
      ],
      fabric: "100% Kitenge Wax Cotton",
      style: "Afro-Contemporary",
      fitNote: "True to size · Wrap ties adjust up to 2 inches",
      careNote: "Cold hand wash separately; warm iron inside out",
      badge: "Bestseller",
      stockQuantity: 18,
      media: { images: [buildFashionArtSvg("womenswear", "#9a3412", "Swahili Sunset Wrap Dress", "#991b1b")] },
      createdAt: "2026-12-03T10:00:00Z",
    },
    {
      id: "fa-lamu-linen-shirt",
      slug: "lamu-resort-relaxed-linen-shirt",
      sku: "MAV-MEN-002",
      title: "Lamu Resort Relaxed Linen Shirt",
      description:
        "Pre-washed breathable European flax linen with mother-of-pearl buttons and a relaxed camp collar built for Nairobi afternoons and coast weekends.",
      category: "menswear",
      categoryLabel: "Menswear",
      price: 3400,
      currency: "KES",
      sizes: ["M", "L", "XL", "XXL"],
      colors: [
        { name: "Ivory Sand", hex: "#e7dccb" },
        { name: "Olive Safari", hex: "#3f6212" },
        { name: "Ocean Navy", hex: "#1e3a8a" },
      ],
      fabric: "100% European Linen",
      style: "Resort Smart-Casual",
      fitNote: "Relaxed tailored cut · Model is 6ft wearing L",
      careNote: "Gentle machine wash cold; line dry in shade",
      badge: "New Drop",
      stockQuantity: 24,
      media: { images: [buildFashionArtSvg("menswear", "#9a3412", "Lamu Resort Linen Shirt", "#3f6212")] },
      createdAt: "2026-12-04T09:00:00Z",
    },
    {
      id: "fa-mara-leather-sneakers",
      slug: "mara-minimalist-full-grain-sneakers",
      sku: "MAV-SHO-003",
      title: "Mara Minimalist Full-Grain Sneakers",
      description:
        "Clean court silhouette stitched from supple full-grain leather with OrthoLite cushioned insoles and non-slip cupsole rubber.",
      category: "footwear",
      categoryLabel: "Footwear & Shoes",
      price: 5900,
      compareAtPrice: 6800,
      currency: "KES",
      sizes: ["EU 39", "EU 40", "EU 41", "EU 42", "EU 43", "EU 44"],
      colors: [
        { name: "Triple Chalk", hex: "#f5f5f4" },
        { name: "Charcoal Black", hex: "#1c1917" },
      ],
      fabric: "Full-Grain Kenyan Leather",
      style: "Minimalist Footwear",
      fitNote: "Standard EU sizing · Half sizes should size up",
      careNote: "Wipe with damp cloth and condition monthly",
      badge: "Bestseller",
      stockQuantity: 14,
      media: { images: [buildFashionArtSvg("footwear", "#9a3412", "Mara Leather Sneakers", "#e7dccb")] },
      createdAt: "2026-12-02T11:00:00Z",
    },
    {
      id: "fa-nairobi-254-hoodie",
      slug: "nairobi-254-heavyweight-hoodie",
      sku: "MAV-STR-004",
      title: "Nairobi 254 Heavyweight Drop-Shoulder Hoodie",
      description:
        "450 GSM brushed French terry cotton with tonal chain-stitched 254 emblem, double-lined structured hood, and heavyweight rib cuffs.",
      category: "streetwear",
      categoryLabel: "Streetwear & Denim",
      price: 3800,
      compareAtPrice: 4400,
      currency: "KES",
      sizes: ["S", "M", "L", "XL"],
      colors: [
        { name: "Charcoal Black", hex: "#1c1917" },
        { name: "Olive Safari", hex: "#3f6212" },
        { name: "Terracotta", hex: "#9a3412" },
      ],
      fabric: "450 GSM Brushed Cotton Fleece",
      style: "Urban Streetwear",
      fitNote: "Boxy oversized streetwear fit",
      careNote: "Wash inside out at 30°C; do not tumble dry",
      badge: "Limited Drop",
      stockQuantity: 21,
      media: { images: [buildFashionArtSvg("streetwear", "#9a3412", "Nairobi 254 Hoodie", "#1c1917")] },
      createdAt: "2026-12-05T12:00:00Z",
    },
    {
      id: "fa-sienna-suede-mules",
      slug: "sienna-suede-block-heel-mules",
      sku: "MAV-SHO-005",
      title: "Sienna Suede Block-Heel Mules",
      description:
        "Sculpted 2.5-inch walkable block heel in velvety terracotta suede with memory-padded leather footbed and chic square toe.",
      category: "footwear",
      categoryLabel: "Footwear & Shoes",
      price: 4500,
      currency: "KES",
      sizes: ["EU 37", "EU 38", "EU 39", "EU 40", "EU 41"],
      colors: [
        { name: "Terracotta", hex: "#9a3412" },
        { name: "Burnished Cognac", hex: "#92400e" },
      ],
      fabric: "Velvet Calfskin Suede",
      style: "Chic Evening",
      fitNote: "True to EU size · Wide-foot friendly strap",
      careNote: "Brush gently with dry suede brush",
      badge: "New Drop",
      stockQuantity: 11,
      media: { images: [buildFashionArtSvg("footwear", "#9a3412", "Sienna Suede Mules", "#9a3412")] },
      createdAt: "2026-12-01T14:00:00Z",
    },
    {
      id: "fa-kimathi-penny-loafers",
      slug: "kimathi-executive-leather-penny-loafers",
      sku: "MAV-SHO-006",
      title: "Kimathi Executive Leather Penny Loafers",
      description:
        "Hand-burnished cognac calfskin loafers with Goodyear-stitched leather sole — built for boardrooms, weddings, and smart weekend tailoring.",
      category: "footwear",
      categoryLabel: "Footwear & Shoes",
      price: 7800,
      compareAtPrice: 9000,
      currency: "KES",
      sizes: ["EU 40", "EU 41", "EU 42", "EU 43", "EU 44", "EU 45"],
      colors: [
        { name: "Burnished Cognac", hex: "#92400e" },
        { name: "Charcoal Black", hex: "#1c1917" },
      ],
      fabric: "Full-Grain Kenyan Leather",
      style: "Executive Tailored",
      fitNote: "Classic dress shoe last · True to size",
      careNote: "Use cedar shoe trees and neutral cream polish",
      badge: "Atelier Pick",
      stockQuantity: 9,
      media: { images: [buildFashionArtSvg("footwear", "#9a3412", "Kimathi Penny Loafers", "#92400e")] },
      createdAt: "2026-11-30T09:00:00Z",
    },
    {
      id: "fa-rift-leather-tote",
      slug: "rift-valley-pull-up-leather-tote-bag",
      sku: "MAV-ACC-007",
      title: "Rift Valley Pull-Up Leather Everyday Tote",
      description:
        "Structured carryall handcrafted in Kariobangi & Industrial Area workshops from Kenyan pull-up cowhide, padded 15-inch laptop sleeve, and solid brass clasps.",
      category: "accessories",
      categoryLabel: "Bags & Accessories",
      price: 6500,
      compareAtPrice: 7400,
      currency: "KES",
      sizes: ["One Size"],
      colors: [
        { name: "Caramel Tan", hex: "#b45309" },
        { name: "Charcoal Black", hex: "#1c1917" },
      ],
      fabric: "Full-Grain Kenyan Leather",
      style: "Everyday Luxury",
      fitNote: "Fits up to 15.6\" laptop · 16 x 13 x 5 in",
      careNote: "Rub light scuffs gently; apply beeswax balm",
      badge: "Made in Kenya",
      stockQuantity: 12,
      media: { images: [buildFashionArtSvg("accessories", "#9a3412", "Rift Valley Leather Tote", "#b45309")] },
      createdAt: "2026-11-29T16:00:00Z",
    },
    {
      id: "fa-karen-linen-suit",
      slug: "karen-tailored-two-piece-linen-suit",
      sku: "MAV-BES-008",
      title: "Karen Tailored Two-Piece Linen Suit",
      description:
        "Unstructured double-breasted jacket paired with pleated tapered trousers. Available off-the-rack or tailored to your exact measurements in 5 days.",
      category: "custom-tailoring",
      categoryLabel: "Bespoke Atelier",
      price: 14500,
      currency: "KES",
      sizes: ["M", "L", "XL", "Custom Fit"],
      colors: [
        { name: "Ivory Sand", hex: "#e7dccb" },
        { name: "Ocean Navy", hex: "#1e3a8a" },
        { name: "Charcoal Black", hex: "#1c1917" },
      ],
      fabric: "Wool-Linen Tailoring Blend",
      style: "Bespoke Tailored",
      fitNote: "Complimentary sleeve & hem tailoring in Nairobi",
      careNote: "Dry clean only; steam before wear",
      badge: "Made to Measure",
      stockQuantity: 6,
      media: { images: [buildFashionArtSvg("custom-tailoring", "#9a3412", "Karen Tailored Linen Suit", "#334155")] },
      createdAt: "2026-11-28T10:00:00Z",
    },
    {
      id: "fa-zuri-midi-knit",
      slug: "zuri-ribbed-midi-knit-dress",
      sku: "MAV-WOM-009",
      title: "Zuri Ribbed Knit Column Midi Dress",
      description:
        "Body-skimming breathable ribbed knit dress with clean square neckline and subtle back slit — effortless from desk meetings to dinner in Westlands.",
      category: "womenswear",
      categoryLabel: "Womenswear",
      price: 3200,
      currency: "KES",
      sizes: ["XS", "S", "M", "L"],
      colors: [
        { name: "Terracotta", hex: "#9a3412" },
        { name: "Charcoal Black", hex: "#1c1917" },
        { name: "Ivory Sand", hex: "#e7dccb" },
      ],
      fabric: "Viscose Rib Knit",
      style: "Chic Evening",
      fitNote: "Stretchy flattering knit · True to size",
      careNote: "Cold gentle wash; dry flat",
      badge: "New Drop",
      stockQuantity: 19,
      media: { images: [buildFashionArtSvg("womenswear", "#9a3412", "Zuri Ribbed Midi Dress", "#9a3412")] },
      createdAt: "2026-12-04T15:00:00Z",
    },
    {
      id: "fa-tsavo-beaded-sandals",
      slug: "tsavo-hand-beaded-leather-sandals",
      sku: "MAV-SHO-010",
      title: "Tsavo Hand-Beaded Leather Sandals",
      description:
        "Genuine vegetable-tanned leather straps hand-beaded by Kenyan artisans over contoured cushioned soles for coastal trips and weekend errands.",
      category: "footwear",
      categoryLabel: "Footwear & Shoes",
      price: 2400,
      currency: "KES",
      sizes: ["EU 36", "EU 37", "EU 38", "EU 39", "EU 40", "EU 41"],
      colors: [
        { name: "Crimson & Gold", hex: "#991b1b" },
        { name: "Caramel Tan", hex: "#b45309" },
      ],
      fabric: "Vegetable-Tanned Leather",
      style: "Artisanal Kenyan",
      fitNote: "Leather moulds comfortably after 2 wears",
      careNote: "Keep dry; wipe leather sole with soft cloth",
      badge: "Made in Kenya",
      stockQuantity: 25,
      media: { images: [buildFashionArtSvg("footwear", "#9a3412", "Tsavo Beaded Sandals", "#b45309")] },
      createdAt: "2026-12-03T12:00:00Z",
    },
  ];

  function inferFashionCategory(item, categoryName = "") {
    const attrCat = String(item?.attributes?.categoryKey || "").toLowerCase();
    if (CATEGORY_OPTIONS.some((c) => c.value === attrCat)) return attrCat;
    const text = `${item?.title || ""} ${categoryName} ${item?.description || ""}`.toLowerCase();
    if (/\b(sneaker|loafer|heel|mule|boot|sandal|shoe|footwear)\b/.test(text)) return "footwear";
    if (/\b(hoodie|streetwear|sweatshirt|cargo|jogger|cap)\b/.test(text)) return "streetwear";
    if (/\b(tote|bag|backpack|belt|wallet|scarf|watch|sunglass|jewellery|earring)\b/.test(text)) return "accessories";
    if (/\b(bespoke|tailor|custom|suit|made-to-measure)\b/.test(text)) return "custom-tailoring";
    if (/\b(dress|skirt|gown|blouse|heels|maternity|women)\b/.test(text)) return "womenswear";
    if (/\b(shirt|trouser|chino|blazer|men)\b/.test(text)) return "menswear";
    return "womenswear";
  }

  function parseListField(raw, fallback) {
    if (Array.isArray(raw) && raw.length) return raw.map((v) => String(v).trim()).filter(Boolean);
    if (typeof raw === "string" && raw.trim()) {
      return raw.split(",").map((s) => s.trim()).filter(Boolean);
    }
    return fallback;
  }

  function parseColorOptions(attrs) {
    if (Array.isArray(attrs?.colors) && attrs.colors.length) {
      return attrs.colors
        .map((c) =>
          typeof c === "string"
            ? { name: c.trim(), hex: resolveColorHex(c) }
            : { name: String(c.name || "Classic").trim(), hex: c.hex || resolveColorHex(c.name) }
        )
        .filter((c) => c.name);
    }
    const names = parseListField(attrs?.color, []);
    if (names.length) {
      return names.map((name) => ({ name, hex: resolveColorHex(name) }));
    }
    return [{ name: "Charcoal Black", hex: "#1c1917" }];
  }

  function buildStoreConfigFromTenant(tenant) {
    const s = tenant?.settings || {};
    const cfg = s.templateConfig || {};
    const primary = s.primaryColor || "#9a3412";
    const resolvedPalette = global.Store254RealEstateTheme?.resolveBrandPalette
      ? global.Store254RealEstateTheme.resolveBrandPalette(primary)
      : { primary, secondary: "#431407", accent: "#ea580c" };

    return {
      id: tenant?.id || "fashion-store",
      name: tenant?.name || "Mavazi Atelier",
      subdomain: tenant?.subdomain || "",
      tagline: s.tagline || "Curated Fashion, Designer Shoes & Modern Accessories",
      description:
        s.description ||
        "Shop contemporary clothes, shoes, and handcrafted Kenyan leather pieces with same-day Nairobi delivery and nationwide shipping.",
      logoUrl: s.logoUrl || "",
      heroBannerUrl: s.bannerUrl || "",
      theme: {
        primary: resolvedPalette.primary,
        secondary: resolvedPalette.secondary,
        accent: resolvedPalette.accent,
      },
      contact: {
        phone: s.contactPhone || s.phone || "",
        whatsapp: s.socialLinks?.whatsapp || s.whatsappNumber || s.contactPhone || s.phone || "",
        email: s.contactEmail || "",
        address: s.physicalAddress || tenant?.locationName || "Nairobi, Kenya",
        hours: s.businessHours?.weekdays || "Mon–Sat: 9:00 AM – 7:00 PM",
      },
      deliveryZones: DELIVERY_ZONES,
      templateConfig: {
        categories: Array.isArray(cfg.categories) && cfg.categories.length
          ? cfg.categories
          : DEMO_STORE_CONFIG.templateConfig.categories,
        sizeSystems: Array.isArray(cfg.sizeSystems) && cfg.sizeSystems.length
          ? cfg.sizeSystems
          : DEMO_STORE_CONFIG.templateConfig.sizeSystems,
        fabrics: Array.isArray(cfg.fabrics) && cfg.fabrics.length
          ? cfg.fabrics
          : DEMO_STORE_CONFIG.templateConfig.fabrics,
        enableCustomTailoring: cfg.enableCustomTailoring !== false,
        exchangeWindowHours: Number(cfg.exchangeWindowHours || 48),
      },
    };
  }

  function mapStoreItemsToFashionProducts(rawItems, categories, storeConfig) {
    const catNameMap = new Map();
    for (const c of categories || []) {
      catNameMap.set(c.id, c.name);
      for (const ch of c.children || []) catNameMap.set(ch.id, ch.name);
    }
    const accent = storeConfig?.theme?.primary || "#9a3412";

    return (rawItems || []).map((item) => {
      const attrs = item.attributes || {};
      const catName = catNameMap.get(item.categoryId) || item.categoryName || "";
      const category = inferFashionCategory(item, catName);
      const colors = parseColorOptions(attrs);
      const defaultSizes =
        category === "footwear"
          ? ["EU 39", "EU 40", "EU 41", "EU 42", "EU 43"]
          : category === "accessories"
            ? ["One Size"]
            : ["S", "M", "L", "XL"];
      const sizes = parseListField(attrs.sizes || attrs.size, defaultSizes);
      const imgs = Array.isArray(item.images) && item.images.length
        ? item.images.filter(Boolean)
        : [buildFashionArtSvg(category, accent, item.title, colors[0]?.hex || "#1c1917")];

      return {
        id: item.id,
        slug: item.slug || item.id,
        sku: item.sku || "",
        title: item.title,
        description: item.description || "Boutique garment crafted for style and comfort.",
        category,
        categoryLabel: getCategoryLabel(category),
        price: Number(item.basePrice || 0),
        compareAtPrice: item.compareAtPrice ? Number(item.compareAtPrice) : undefined,
        currency: "KES",
        sizes,
        colors,
        fabric: String(attrs.fabric || attrs.material || "Premium Cotton Blend"),
        style: String(attrs.style || attrs.pattern || "Contemporary Boutique"),
        fitNote: attrs.fit || attrs.fitNote || "",
        careNote: attrs.careNote || "",
        badge: attrs.badge || (item.compareAtPrice && item.compareAtPrice > item.basePrice ? "On Offer" : ""),
        stockQuantity: Number(item.stockQuantity ?? 10),
        media: { images: imgs },
        createdAt: item.createdAt || new Date().toISOString(),
        _rawItem: item,
      };
    });
  }

  global.Store254FashionData = {
    CATEGORY_OPTIONS,
    SIZE_PRESETS,
    COLOR_PRESETS,
    FABRIC_OPTIONS,
    STYLE_OPTIONS,
    DELIVERY_ZONES,
    DEMO_STORE_CONFIG,
    DEMO_FASHION_ITEMS,
    getCategoryLabel,
    resolveColorHex,
    buildFashionArtSvg,
    buildStoreConfigFromTenant,
    mapStoreItemsToFashionProducts,
  };
})(typeof window !== "undefined" ? window : globalThis);
