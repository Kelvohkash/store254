(function (global) {
  "use strict";

  /**
   * Existing Store254 accent colour options shared across onboarding,
   * Store Admin, and all business templates.
   */
  const STORE254_COLOR_OPTIONS = [
    { hex: "#2563eb", label: "Ocean blue", secondary: "#0f172a", accent: "#0284c7" },
    { hex: "#0284c7", label: "Light blue", secondary: "#0c4a6e", accent: "#38bdf8" },
    { hex: "#16805a", label: "Green", secondary: "#0f3d2e", accent: "#10b981" },
    { hex: "#0d9488", label: "Turquoise", secondary: "#134e4a", accent: "#14b8a6" },
    { hex: "#8b3fa5", label: "Purple", secondary: "#3b0764", accent: "#a855f7" },
    { hex: "#4f46e5", label: "Deep blue", secondary: "#1e1b4b", accent: "#6366f1" },
    { hex: "#9a3412", label: "Brown", secondary: "#431407", accent: "#ea580c" },
    { hex: "#d97706", label: "Orange", secondary: "#451a03", accent: "#f59e0b" },
    { hex: "#0f172a", label: "Navy blue", secondary: "#1e293b", accent: "#334155" },
  ];

  const TEMPLATE_REGISTRY = {
    "real-estate": {
      id: "real-estate",
      name: "Real Estates, Plots & Rentals",
      folder: "/templates/real-estate",
      businessTypes: ["REAL_ESTATE"],
      defaultColor: "#16805a",
      assets: {
        styles: ["/templates/real-estate/styles.css"],
        scripts: [
          "/templates/real-estate/theme-palette.js",
          "/templates/real-estate/mock-data.js",
          "/templates/real-estate/template.js",
        ],
        previewUrl: "/templates/real-estate/index.html",
      },
      onboardingQuestions: {
        propertyTypes: [
          { value: "houses", label: "Houses, Maisonettes & Villas" },
          { value: "apartments", label: "Apartments & Flats For Sale" },
          { value: "land", label: "Land, 50x100 Plots & Acreage" },
          { value: "commercial", label: "Commercial Buildings For Sale" },
          { value: "off-plan", label: "Off-Plan & Ongoing Developments" },
        ],
        transactionTypes: [
          { value: "sale", label: "Cash / Mortgage Sale" },
          { value: "installment", label: "Installment Plans (Lipa Pole Pole)" },
        ],
        trustSignals: [
          { key: "readyTitleDeeds", label: "Ready Title Deeds / Ardhisasa Verified" },
          { key: "freeSiteVisits", label: "Free Guided Site Visits" },
          { key: "flexibleInstallments", label: "Flexible Installment Plans" },
        ],
      },
    },
    rentals: {
      id: "rentals",
      name: "Residential & Commercial Rentals",
      folder: "/templates/rentals",
      businessTypes: ["RENTALS"],
      defaultColor: "#0d9488",
      assets: {
        styles: ["/templates/rentals/styles.css"],
        scripts: [
          "/templates/real-estate/theme-palette.js",
          "/templates/rentals/mock-data.js",
          "/templates/rentals/template.js",
        ],
        previewUrl: "/templates/rentals/index.html",
      },
      primaryTypes: [
        { value: "residential", label: "Residential Rentals" },
        { value: "commercial", label: "Commercial Rentals" },
        { value: "mixed-use", label: "Mixed-Use Properties" },
      ],
      residentialUnitTypes: [
        { value: "single-room-shared", label: "Single Room (Shared Facilities)" },
        { value: "single-room-ensuite", label: "Single Room (Ensuite)" },
        { value: "double-room", label: "Double Room" },
        { value: "bedsitter", label: "Bedsitter (Studio w/ Kitchenette & Bath)" },
        { value: "1br", label: "One Bedroom (1BR)" },
        { value: "2br", label: "Two Bedroom (2BR)" },
        { value: "3br", label: "Three Bedroom (3BR)" },
        { value: "4br-plus", label: "Four Bedroom+ (4BR+)" },
        { value: "maisonette", label: "Maisonette" },
        { value: "bungalow", label: "Bungalow" },
        { value: "townhouse", label: "Townhouse" },
        { value: "sq", label: "Servant Quarter (SQ)" },
      ],
      commercialUnitTypes: [
        { value: "shop-stall-kiosk", label: "Retail Shop / Stall / Kiosk" },
        { value: "office-suite", label: "Office Space / Suite" },
        { value: "warehouse-godown", label: "Warehouse / Godown / Storage Unit" },
        { value: "workshop-industrial", label: "Workshop / Light Industrial Unit" },
        { value: "eatery-hall-showroom", label: "Eatery / Retail Hall / Showroom" },
      ],
    },
    "fashion-design": {
      id: "fashion-design",
      name: "Fashion & Design — Clothes & Shoes",
      folder: "/templates/fashion-design",
      businessTypes: ["FASHION_DESIGN"],
      defaultColor: "#9a3412",
      assets: {
        styles: ["/templates/fashion-design/styles.css"],
        scripts: [
          "/templates/fashion-design/mock-data.js",
          "/templates/fashion-design/template.js",
        ],
        previewUrl: "/templates/fashion-design/index.html",
      },
      onboardingQuestions: {
        productCategories: [
          { value: "womenswear", label: "Womenswear" },
          { value: "menswear", label: "Menswear" },
          { value: "footwear", label: "Shoes & Footwear" },
          { value: "streetwear", label: "Streetwear & Denim" },
          { value: "accessories", label: "Accessories" },
          { value: "custom-tailoring", label: "Custom Tailoring" },
        ],
        sizeSystems: [
          { value: "apparel-alpha", label: "Apparel Sizes (XS–XXL)" },
          { value: "footwear-eu", label: "EU Shoe Sizes" },
          { value: "free-size", label: "One Size / Free" },
        ],
        fabrics: [
          { value: "cotton", label: "Cotton & Kitenge" },
          { value: "linen", label: "Linen & Silk" },
          { value: "leather", label: "Leather & Suede" },
          { value: "synthetic", label: "Synthetic & Blends" },
        ],
        trustSignals: [
          { key: "genuineMaterials", label: "Genuine Materials" },
          { key: "qualityChecked", label: "Quality Checked" },
          { key: "kenyaDelivery", label: "Delivery Across Kenya" },
        ],
      },
    },
    "salon-barber": {
      id: "salon-barber",
      name: "Salon & Barber (Kinyozi & Treatments)",
      folder: "/templates/salon-barber",
      businessTypes: ["SALON_BARBER"],
      defaultColor: "#8b3fa5",
      assets: {
        styles: ["/templates/salon-barber/styles.css"],
        scripts: [
          "/templates/salon-barber/mock-data.js",
          "/templates/salon-barber/template.js",
        ],
        previewUrl: "/templates/salon-barber/index.html",
      },
      onboardingQuestions: {
        serviceCategories: [
          { value: "kinyozi-barber", label: "Kinyozi & Barber" },
          { value: "hair-styling", label: "Hair & Styling" },
          { value: "braiding-locs", label: "Braiding & Locs" },
          { value: "hair-coloring", label: "Hair Coloring" },
          { value: "nails-pedicure", label: "Nails & Pedicure" },
          { value: "salon-treatments", label: "Salon Treatments" },
        ],
        bookingModes: [
          { value: "in-salon", label: "In-Salon Booking" },
          { value: "walk-ins", label: "Walk-Ins Welcome" },
          { value: "home-service", label: "Mobile / Home Service" },
        ],
        trustSignals: [
          { key: "hygieneSterilized", label: "Sterilised & Hygiene-First" },
          { key: "walkInsWelcome", label: "Walk-Ins Welcome" },
          { key: "mpesaTillReady", label: "M-Pesa Till Ready" },
        ],
      },
    },
  };

  function resolveTemplateForTenant(tenant) {
    if (!tenant) return null;
    const explicitId = tenant?.settings?.templateId;
    if (explicitId && TEMPLATE_REGISTRY[explicitId]) {
      return TEMPLATE_REGISTRY[explicitId];
    }
    const bizType = String(tenant.businessType || "").toUpperCase();
    return (
      Object.values(TEMPLATE_REGISTRY).find((tpl) =>
        tpl.businessTypes.includes(bizType)
      ) || null
    );
  }

  global.Store254Templates = {
    COLOR_OPTIONS: STORE254_COLOR_OPTIONS,
    REGISTRY: TEMPLATE_REGISTRY,
    get(templateId) {
      return TEMPLATE_REGISTRY[templateId] || null;
    },
    resolveForTenant: resolveTemplateForTenant,
    resolveForBusinessType(businessType) {
      const biz = String(businessType || "").toUpperCase();
      return (
        Object.values(TEMPLATE_REGISTRY).find((tpl) =>
          tpl.businessTypes.includes(biz)
        ) || null
      );
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
