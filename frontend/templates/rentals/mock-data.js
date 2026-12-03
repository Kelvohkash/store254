(function (global) {
  "use strict";

  const RESIDENTIAL_UNIT_OPTIONS = [
    { value: "single-room-shared", label: "Single Room (Shared Facilities)", short: "Single Room (Shared)" },
    { value: "single-room-ensuite", label: "Single Room (Ensuite)", short: "Single Room (Ensuite)" },
    { value: "double-room", label: "Double Room", short: "Double Room" },
    { value: "bedsitter", label: "Bedsitter (Studio w/ Kitchenette & Bath)", short: "Bedsitter" },
    { value: "1br", label: "One Bedroom (1BR)", short: "1 Bedroom" },
    { value: "2br", label: "Two Bedroom (2BR)", short: "2 Bedroom" },
    { value: "3br", label: "Three Bedroom (3BR)", short: "3 Bedroom" },
    { value: "4br-plus", label: "Four Bedroom+ (4BR+)", short: "4BR+" },
    { value: "maisonette", label: "Maisonette", short: "Maisonette" },
    { value: "bungalow", label: "Bungalow", short: "Bungalow" },
    { value: "townhouse", label: "Townhouse", short: "Townhouse" },
    { value: "sq", label: "Servant Quarter (SQ)", short: "Servant Quarter (SQ)" },
  ];

  const COMMERCIAL_UNIT_OPTIONS = [
    { value: "shop-stall-kiosk", label: "Retail Shop / Stall / Kiosk", short: "Shop / Stall" },
    { value: "office-suite", label: "Office Space / Suite", short: "Office Suite" },
    { value: "warehouse-godown", label: "Warehouse / Godown / Storage Unit", short: "Warehouse / Godown" },
    { value: "workshop-industrial", label: "Workshop / Light Industrial Unit", short: "Workshop / Industrial" },
    { value: "eatery-hall-showroom", label: "Eatery / Retail Hall / Showroom", short: "Eatery / Showroom" },
  ];

  const ALL_UNIT_OPTIONS = [...RESIDENTIAL_UNIT_OPTIONS, ...COMMERCIAL_UNIT_OPTIONS];

  const UTILITY_OPTIONS = [
    "Prepaid Electricity Tokens",
    "Borehole Water",
    "Piped Council Water",
    "Wi-Fi / Fibre Ready",
    "Perimeter Wall",
    "CCTV Surveillance",
    "Gated Compound",
    "24/7 Manned Security",
    "Parking Slots",
    "Backup Generator",
    "3-Phase Power",
    "Loading Bay",
  ];

  const DEPOSIT_LABELS = {
    "1-month": "1 Month Rent Deposit",
    "2-months": "2 Months Rent Deposit",
    "no-deposit": "No Deposit Required",
    "water-electricity-deposit": "1 Month + Water/Electricity Deposit",
    custom: "Custom Deposit Terms",
  };

  function getUnitTypeLabel(unitType) {
    const match = ALL_UNIT_OPTIONS.find((u) => u.value === unitType);
    return match ? match.short : String(unitType || "Rental Unit");
  }

  function buildRentalArtSvg(primaryType, unitType, accent = "#0d9488") {
    const isComm = primaryType === "commercial";
    const bg = isComm ? "#0f172a" : primaryType === "mixed-use" ? "#1e1b4b" : "#134e4a";
    const tag = getUnitTypeLabel(unitType).toUpperCase().slice(0, 22);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480" width="800" height="480">
      <rect width="800" height="480" fill="${bg}"/>
      <rect x="0" y="370" width="800" height="110" fill="#090d16" opacity="0.55"/>
      <rect x="160" y="110" width="480" height="260" rx="12" fill="#f8fafc" opacity="0.95"/>
      <rect x="190" y="145" width="120" height="80" rx="6" fill="#0f172a" opacity="0.82"/>
      <rect x="340" y="145" width="120" height="80" rx="6" fill="#0f172a" opacity="0.82"/>
      <rect x="490" y="145" width="120" height="80" rx="6" fill="#0f172a" opacity="0.82"/>
      <rect x="355" y="255" width="90" height="115" rx="6" fill="${accent}"/>
      <rect x="190" y="255" width="130" height="70" rx="6" fill="#cbd5e1"/>
      <rect x="480" y="255" width="130" height="70" rx="6" fill="#cbd5e1"/>
      <rect x="24" y="24" width="240" height="34" rx="17" fill="${accent}"/>
      <text x="144" y="46" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="800" fill="#ffffff">${tag}</text>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  const DEMO_RENTAL_AGENCY = {
    id: "demo-kenol-rentals",
    name: "Royal Properties Rentals",
    tagline: "Verified Residential Houses & Commercial Spaces For Rent Across Kenya",
    description:
      "Browse vacant bedsitters, 1BR–4BR+ family apartments, maisonettes, retail shops, offices, and godowns with clear KSh monthly rent, transparent deposit structures, and verified utilities.",
    theme: { primary: "#0d9488", secondary: "#134e4a", accent: "#14b8a6" },
    contact: {
      phone: "+254712345678",
      whatsapp: "254712345678",
      email: "lettings@royalproperties.co.ke",
      office: "Kenol Junction Plaza, Murang'a / Thika Road Corridor",
    },
  };

  const DEMO_RENTAL_LISTINGS = [
    {
      id: "rent-single-room-kasarani",
      slug: "kasarani-sunton-ensuite-single-room",
      title: "Clean Ensuite Single Room — Kasarani Sunton",
      description: "Spacious tiled single room with private bathroom & toilet, prepaid KPLC token, and reliable piped water inside a gated plot.",
      primaryType: "residential",
      unitType: "single-room-ensuite",
      unitTypeLabel: "Single Room (Ensuite)",
      facilityMode: "ensuite",
      pricing: {
        amount: 6500,
        currency: "KES",
        pricingMode: "monthly-ksh",
        depositType: "1-month",
        depositAmount: 6500,
        utilityDeposit: 1500,
        serviceCharge: 0,
      },
      availability: { status: "vacant-now", unitsRemaining: 3 },
      location: { county: "Nairobi", town: "Kasarani", estate: "Sunton", landmarkDistance: "300m from Sunton Stage" },
      utilities: ["Prepaid Electricity Tokens", "Piped Council Water", "Perimeter Wall", "Gated Compound"],
      parkingSlots: 0,
      media: { images: [buildRentalArtSvg("residential", "single-room-ensuite", "#0d9488")] },
      contact: DEMO_RENTAL_AGENCY.contact,
      createdAt: "2026-12-01T08:00:00Z",
    },
    {
      id: "rent-bedsitter-kenol",
      slug: "kenol-modern-bedsitter-near-highway",
      title: "Modern Tiled Bedsitter with Balcony — Kenol Town",
      description: "Studio-style self-contained bedsitter featuring kitchenette sink, inbuilt wardrobe, instant shower, borehole water, and Wi-Fi readiness.",
      primaryType: "residential",
      unitType: "bedsitter",
      unitTypeLabel: "Bedsitter",
      facilityMode: "self-contained",
      pricing: {
        amount: 9500,
        currency: "KES",
        pricingMode: "monthly-ksh",
        depositType: "water-electricity-deposit",
        depositAmount: 9500,
        utilityDeposit: 2000,
        serviceCharge: 500,
      },
      availability: { status: "units-remaining", unitsRemaining: 4 },
      location: { county: "Murang'a", town: "Kenol", estate: "Kenol Town", landmarkDistance: "200m off Thika-Kenol Highway" },
      utilities: ["Prepaid Electricity Tokens", "Borehole Water", "Wi-Fi / Fibre Ready", "CCTV Surveillance", "Gated Compound"],
      parkingSlots: 1,
      media: { images: [buildRentalArtSvg("residential", "bedsitter", "#0d9488")] },
      contact: DEMO_RENTAL_AGENCY.contact,
      createdAt: "2026-12-02T09:00:00Z",
    },
    {
      id: "rent-1br-ruaka",
      slug: "ruaka-spacious-1br-apartment",
      title: "Spacious 1-Bedroom Apartment — Ruaka Quickmart",
      description: "Modern 1BR apartment with airy living room, closed kitchen, laundry balcony, borehole water 24/7, and CCTV-monitored parking.",
      primaryType: "residential",
      unitType: "1br",
      unitTypeLabel: "1 Bedroom",
      facilityMode: "self-contained",
      pricing: {
        amount: 22000,
        currency: "KES",
        pricingMode: "monthly-ksh",
        depositType: "1-month",
        depositAmount: 22000,
        utilityDeposit: 2500,
        serviceCharge: 1500,
      },
      availability: { status: "vacant-now", unitsRemaining: 2 },
      location: { county: "Kiambu", town: "Ruaka", estate: "Limuru Rd", landmarkDistance: "350m from Quickmart Ruaka" },
      utilities: ["Prepaid Electricity Tokens", "Borehole Water", "Wi-Fi / Fibre Ready", "CCTV Surveillance", "Parking Slots", "Gated Compound"],
      parkingSlots: 1,
      media: { images: [buildRentalArtSvg("residential", "1br", "#0d9488")] },
      contact: DEMO_RENTAL_AGENCY.contact,
      createdAt: "2026-12-01T11:00:00Z",
    },
    {
      id: "rent-2br-kilimani",
      slug: "kilimani-2br-master-ensuite-rental",
      title: "2-Bedroom Master En-Suite — Kilimani Yaya Area",
      description: "Executive 2BR unit with fitted kitchen, backup generator, lift, borehole water, and 24/7 manned security.",
      primaryType: "residential",
      unitType: "2br",
      unitTypeLabel: "2 Bedroom",
      facilityMode: "self-contained",
      pricing: {
        amount: 68000,
        currency: "KES",
        pricingMode: "monthly-ksh",
        depositType: "2-months",
        depositAmount: 136000,
        serviceCharge: 5500,
      },
      availability: { status: "next-month", availableFrom: "2027-01-01" },
      location: { county: "Nairobi", town: "Kilimani", estate: "Argwings Kodhek", landmarkDistance: "4 mins walk to Yaya Centre" },
      utilities: ["Prepaid Electricity Tokens", "Borehole Water", "Wi-Fi / Fibre Ready", "Backup Generator", "24/7 Manned Security", "Parking Slots"],
      parkingSlots: 2,
      media: { images: [buildRentalArtSvg("residential", "2br", "#0d9488")] },
      contact: DEMO_RENTAL_AGENCY.contact,
      createdAt: "2026-11-29T10:00:00Z",
    },
    {
      id: "rent-maisonette-syokimau",
      slug: "syokimau-4br-maisonette-with-sq",
      title: "4-Bedroom Maisonette + Detached SQ — Syokimau",
      description: "Family 4BR+ maisonette in a quiet gated court with private garden, detached servant quarter (SQ), perimeter electric fence, and parking for 3 cars.",
      primaryType: "residential",
      unitType: "maisonette",
      unitTypeLabel: "Maisonette",
      facilityMode: "self-contained",
      pricing: {
        amount: 95000,
        currency: "KES",
        pricingMode: "monthly-ksh",
        depositType: "1-month",
        depositAmount: 95000,
        serviceCharge: 4000,
      },
      availability: { status: "vacant-now", unitsRemaining: 1 },
      location: { county: "Machakos", town: "Syokimau", estate: "Katani Rd", landmarkDistance: "1km off Mombasa Road" },
      utilities: ["Prepaid Electricity Tokens", "Borehole Water", "Perimeter Wall", "Gated Compound", "24/7 Manned Security", "Parking Slots"],
      parkingSlots: 3,
      media: { images: [buildRentalArtSvg("residential", "maisonette", "#0d9488")] },
      contact: DEMO_RENTAL_AGENCY.contact,
      createdAt: "2026-11-28T10:00:00Z",
    },
    {
      id: "rent-retail-shop-kenol",
      slug: "kenol-frontage-retail-shop-stall",
      title: "Ground-Floor Retail Shop / Boutique Stall — Kenol Main Stage",
      description: "High-footfall retail shop facing the main bus stage in Kenol. Ideal for pharmacy, boutique, M-Pesa agency, electronics, or mini-mart.",
      primaryType: "commercial",
      unitType: "shop-stall-kiosk",
      unitTypeLabel: "Shop / Stall",
      pricing: {
        amount: 18000,
        currency: "KES",
        pricingMode: "monthly-ksh",
        floorAreaSqft: 240,
        depositType: "1-month",
        depositAmount: 18000,
        utilityDeposit: 3000,
        serviceCharge: 1000,
      },
      availability: { status: "units-remaining", unitsRemaining: 2 },
      location: { county: "Murang'a", town: "Kenol", estate: "Kenol Main Stage", landmarkDistance: "Direct highway frontage" },
      utilities: ["Prepaid Electricity Tokens", "Piped Council Water", "CCTV Surveillance", "24/7 Manned Security"],
      parkingSlots: 2,
      media: { images: [buildRentalArtSvg("commercial", "shop-stall-kiosk", "#0d9488")] },
      contact: DEMO_RENTAL_AGENCY.contact,
      createdAt: "2026-12-01T14:00:00Z",
    },
    {
      id: "rent-office-westlands",
      slug: "westlands-fitted-commercial-office-suite",
      title: "Fitted Commercial Office Suite (1,200 sq.ft) — Westlands",
      description: "Partitioned modern office floor with glass meeting room, kitchenette, backup generator, fibre internet, and basement parking.",
      primaryType: "commercial",
      unitType: "office-suite",
      unitTypeLabel: "Office Suite",
      pricing: {
        amount: 144000,
        currency: "KES",
        pricingMode: "per-sqft-ksh",
        pricePerSqft: 120,
        floorAreaSqft: 1200,
        negotiable: true,
        depositType: "2-months",
        depositAmount: 288000,
        serviceCharge: 24000,
      },
      availability: { status: "vacant-now", unitsRemaining: 1 },
      location: { county: "Nairobi", town: "Westlands", estate: "Waiyaki Way", landmarkDistance: "200m from Sarit Centre" },
      utilities: ["Backup Generator", "Wi-Fi / Fibre Ready", "CCTV Surveillance", "24/7 Manned Security", "Parking Slots"],
      parkingSlots: 3,
      media: { images: [buildRentalArtSvg("commercial", "office-suite", "#0d9488")] },
      contact: DEMO_RENTAL_AGENCY.contact,
      createdAt: "2026-11-27T12:00:00Z",
    },
    {
      id: "rent-godown-thika-road",
      slug: "ruiru-eastern-bypass-warehouse-godown",
      title: "5,000 sq.ft Warehouse / Godown with Loading Bay — Ruiru",
      description: "High-eaves logistics godown along Eastern Bypass with 3-phase power, heavy truck turning yard, office mezzanine, and 24/7 security.",
      primaryType: "commercial",
      unitType: "warehouse-godown",
      unitTypeLabel: "Warehouse / Godown",
      pricing: {
        amount: 200000,
        currency: "KES",
        pricingMode: "per-sqft-ksh",
        pricePerSqft: 40,
        floorAreaSqft: 5000,
        negotiable: true,
        depositType: "2-months",
        depositAmount: 400000,
        serviceCharge: 15000,
      },
      availability: { status: "vacant-now", unitsRemaining: 2 },
      location: { county: "Kiambu", town: "Ruiru", estate: "Eastern Bypass", landmarkDistance: "500m from Kamakis Junction" },
      utilities: ["3-Phase Power", "Loading Bay", "Borehole Water", "Perimeter Wall", "CCTV Surveillance", "24/7 Manned Security", "Parking Slots"],
      parkingSlots: 6,
      media: { images: [buildRentalArtSvg("commercial", "warehouse-godown", "#0d9488")] },
      contact: DEMO_RENTAL_AGENCY.contact,
      createdAt: "2026-11-26T09:00:00Z",
    },
    {
      id: "rent-mixed-use-building-thika",
      slug: "thika-makongeni-mixed-use-shop-plus-1br",
      title: "Mixed-Use Ground Shop + 1BR Residence Above — Makongeni, Thika",
      description: "Ideal live-work setup: spacious commercial shop facing the street with a self-contained 1-bedroom residence upstairs.",
      primaryType: "mixed-use",
      unitType: "shop-stall-kiosk",
      unitTypeLabel: "Mixed-Use Shop + 1BR",
      pricing: {
        amount: 32000,
        currency: "KES",
        pricingMode: "monthly-ksh",
        depositType: "1-month",
        depositAmount: 32000,
        utilityDeposit: 3000,
      },
      availability: { status: "vacant-now", unitsRemaining: 1 },
      location: { county: "Kiambu", town: "Thika", estate: "Makongeni", landmarkDistance: "Along Garissa Road" },
      utilities: ["Prepaid Electricity Tokens", "Piped Council Water", "Gated Compound", "Parking Slots"],
      parkingSlots: 1,
      media: { images: [buildRentalArtSvg("mixed-use", "shop-stall-kiosk", "#0d9488")] },
      contact: DEMO_RENTAL_AGENCY.contact,
      createdAt: "2026-11-25T15:00:00Z",
    },
  ];

  function isStoreItemRental(item) {
    if (!item) return false;
    if (item.metadata?.rental && Object.keys(item.metadata.rental).length > 0) return true;
    const tx = String(item.metadata?.realEstate?.transactionType || "").toLowerCase();
    if (tx === "rent" || tx === "lease") return true;
    const attrTx = String(item.attributes?.transaction_type || "").toLowerCase();
    if (attrTx.includes("rent") || attrTx.includes("lease")) return true;
    return /\b(for rent|to let|bedsitter|single room|double room|vacant|\/mo)\b/i.test(
      `${item.title || ""} ${item.description || ""}`
    );
  }

  function mapStoreItemsToRentals(rawItems, agency) {
    const accent = agency?.theme?.primary || "#0d9488";
    return (rawItems || [])
      .filter((item) => isStoreItemRental(item))
      .map((item) => {
        const rentMeta = item.metadata?.rental || {};
        const reMeta = item.metadata?.realEstate || {};
        const attrs = item.attributes || {};
        const rawText = `${item.title || ""} ${item.description || ""}`.toLowerCase();

        let primaryType = rentMeta.primaryType;
        if (!["residential", "commercial", "mixed-use"].includes(primaryType)) {
          primaryType =
            reMeta.category === "commercial" ||
            /\b(shop|stall|kiosk|office|godown|warehouse|workshop|showroom|eatery)\b/.test(rawText)
              ? "commercial"
              : "residential";
        }

        let unitType = rentMeta.unitType;
        if (!unitType) {
          if (/\bbedsitter|studio\b/.test(rawText)) unitType = "bedsitter";
          else if (/\bsingle room\b/.test(rawText)) unitType = /\bensuite\b/.test(rawText) ? "single-room-ensuite" : "single-room-shared";
          else if (/\bdouble room\b/.test(rawText)) unitType = "double-room";
          else if (/\b1\s*br|one bedroom|1-bedroom\b/.test(rawText)) unitType = "1br";
          else if (/\b2\s*br|two bedroom|2-bedroom\b/.test(rawText)) unitType = "2br";
          else if (/\b3\s*br|three bedroom|3-bedroom\b/.test(rawText)) unitType = "3br";
          else if (/\b4\s*br|four bedroom\b/.test(rawText)) unitType = "4br-plus";
          else if (/\bmaisonette\b/.test(rawText)) unitType = "maisonette";
          else if (/\bbungalow\b/.test(rawText)) unitType = "bungalow";
          else if (/\btownhouse\b/.test(rawText)) unitType = "townhouse";
          else if (/\bservant quarter|\bsq\b/.test(rawText)) unitType = "sq";
          else if (/\bgodown|warehouse|storage\b/.test(rawText)) unitType = "warehouse-godown";
          else if (/\boffice\b/.test(rawText)) unitType = "office-suite";
          else if (/\bworkshop|industrial\b/.test(rawText)) unitType = "workshop-industrial";
          else if (/\beatery|showroom|retail hall\b/.test(rawText)) unitType = "eatery-hall-showroom";
          else unitType = primaryType === "commercial" ? "shop-stall-kiosk" : "1br";
        }

        const imgs = Array.isArray(item.images) && item.images.length
          ? item.images.filter(Boolean)
          : [buildRentalArtSvg(primaryType, unitType, accent)];

        const rawLoc = String(attrs.location || agency?.contact?.office || "Kenya");
        const parts = rawLoc.split(",").map((s) => s.trim()).filter(Boolean);

        return {
          id: item.id,
          slug: item.slug || item.id,
          title: item.title,
          description: item.description || "Available rental listing.",
          primaryType,
          unitType,
          unitTypeLabel: getUnitTypeLabel(unitType),
          facilityMode: rentMeta.facilityMode,
          pricing: {
            amount: Number(item.basePrice || 0),
            currency: "KES",
            pricingMode: rentMeta.pricingMode || "monthly-ksh",
            pricePerSqft: rentMeta.pricePerSqft,
            floorAreaSqft: rentMeta.floorAreaSqft,
            negotiable: Boolean(rentMeta.negotiable),
            depositType: rentMeta.depositType || (reMeta.deposit === 0 ? "no-deposit" : "1-month"),
            depositAmount: rentMeta.depositAmount ?? reMeta.deposit ?? Number(item.basePrice || 0),
            utilityDeposit: rentMeta.utilityDeposit,
            serviceCharge: rentMeta.serviceCharge ?? reMeta.serviceCharge,
            depositNote: rentMeta.depositNote,
          },
          availability: {
            status: rentMeta.availabilityStatus || "vacant-now",
            unitsRemaining: rentMeta.unitsRemaining,
            availableFrom: rentMeta.availableFrom,
          },
          location: {
            county: parts.length > 1 ? parts[parts.length - 1] : parts[0] || "Kenya",
            town: parts[0] || "Nairobi",
            estate: parts.length > 2 ? parts[1] : undefined,
            landmarkDistance: rentMeta.landmarkDistance || reMeta.landmarkDistance || "",
          },
          utilities: Array.isArray(rentMeta.utilities) ? rentMeta.utilities : [],
          parkingSlots: rentMeta.parkingSlots ?? attrs.parking_spaces,
          media: {
            images: imgs,
            videoUrl: rentMeta.videoUrl || reMeta.videoUrl || "",
          },
          contact: agency?.contact || DEMO_RENTAL_AGENCY.contact,
          createdAt: item.createdAt || new Date().toISOString(),
        };
      });
  }

  global.Store254RentalsData = {
    RESIDENTIAL_UNIT_OPTIONS,
    COMMERCIAL_UNIT_OPTIONS,
    ALL_UNIT_OPTIONS,
    UTILITY_OPTIONS,
    DEPOSIT_LABELS,
    DEMO_RENTAL_AGENCY,
    DEMO_RENTAL_LISTINGS,
    getUnitTypeLabel,
    isStoreItemRental,
    mapStoreItemsToRentals,
    buildRentalArtSvg,
  };
})(typeof window !== "undefined" ? window : globalThis);
