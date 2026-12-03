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
          { value: "apartments", label: "Apartments & Bedsitters / Studios" },
          { value: "land", label: "Land, 50x100 Plots & Acreage" },
          { value: "commercial", label: "Commercial Offices, Shops & Godowns" },
          { value: "off-plan", label: "Off-Plan & Ongoing Developments" },
        ],
        transactionTypes: [
          { value: "sale", label: "For Sale (Cash / Mortgage)" },
          { value: "rent", label: "For Rent / Monthly Lease" },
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
