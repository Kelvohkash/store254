(function (global) {
  "use strict";

  function buildArchitecturalSceneSvg(kind, variantIndex = 0, accent = "#16805a") {
    const palettes = [
      ["#0f172a", "#1e293b", accent],
      ["#134e4a", "#0f3d2e", accent],
      ["#1e1b4b", "#312e81", accent],
      ["#3f2e21", "#5c4033", accent],
    ];
    const [bg1, bg2, hi] = palettes[variantIndex % palettes.length];

    let scene = "";
    if (kind === "land") {
      scene = `
        <rect x="0" y="210" width="800" height="290" fill="#1e3a2f"/>
        <path d="M0 245 Q220 205 460 240 T800 220 L800 500 L0 500 Z" fill="#14532d" opacity="0.9"/>
        <path d="M120 420 L350 250 L540 250 L720 420 Z" fill="#22c55e" fill-opacity="0.22" stroke="#86efac" stroke-width="3" stroke-dasharray="10 8"/>
        <circle cx="350" cy="250" r="7" fill="#ffffff"/>
        <circle cx="540" cy="250" r="7" fill="#ffffff"/>
        <circle cx="120" cy="420" r="7" fill="#ffffff"/>
        <circle cx="720" cy="420" r="7" fill="#ffffff"/>
        <rect x="385" y="185" width="8" height="65" fill="#cbd5e1"/>
        <rect x="393" y="185" width="76" height="26" rx="4" fill="${hi}"/>
        <text x="431" y="202" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="700" fill="#ffffff">TITLED PLOT</text>
      `;
    } else if (kind === "apartment" || kind === "off-plan") {
      scene = `
        <rect x="190" y="90" width="180" height="330" rx="8" fill="#1e293b" stroke="#475569" stroke-width="2"/>
        <rect x="390" y="135" width="210" height="285" rx="8" fill="#0f172a" stroke="#475569" stroke-width="2"/>
        ${Array.from({ length: 6 })
          .map((_, row) =>
            Array.from({ length: 3 })
              .map(
                (__, col) =>
                  `<rect x="${214 + col * 48}" y="${118 + row * 44}" width="32" height="26" rx="3" fill="${(row + col) % 2 === 0 ? "#fde68a" : "#38bdf8"}" opacity="0.82"/>`
              )
              .join("")
          )
          .join("")}
        ${Array.from({ length: 5 })
          .map((_, row) =>
            Array.from({ length: 3 })
              .map(
                (__, col) =>
                  `<rect x="${418 + col * 56}" y="${160 + row * 44}" width="38" height="26" rx="3" fill="${(row + col) % 2 === 1 ? "#fef08a" : "#93c5fd"}" opacity="0.78"/>`
              )
              .join("")
          )
          .join("")}
        <rect x="0" y="420" width="800" height="80" fill="#090d16"/>
        <rect x="260" y="370" width="110" height="50" fill="${hi}" opacity="0.9"/>
      `;
    } else if (kind === "commercial") {
      scene = `
        <rect x="130" y="120" width="540" height="300" rx="10" fill="#1e293b" stroke="#64748b" stroke-width="2"/>
        <rect x="155" y="150" width="490" height="190" rx="6" fill="#0ea5e9" fill-opacity="0.18" stroke="#7dd3fc" stroke-width="1.5"/>
        <line x1="280" y1="150" x2="280" y2="340" stroke="#7dd3fc" stroke-opacity="0.4" stroke-width="2"/>
        <line x1="400" y1="150" x2="400" y2="340" stroke="#7dd3fc" stroke-opacity="0.4" stroke-width="2"/>
        <line x1="520" y1="150" x2="520" y2="340" stroke="#7dd3fc" stroke-opacity="0.4" stroke-width="2"/>
        <rect x="320" y="355" width="160" height="65" rx="4" fill="${hi}"/>
        <rect x="0" y="420" width="800" height="80" fill="#0f172a"/>
      `;
    } else {
      // Modern Kenyan Maisonette / Villa
      scene = `
        <rect x="0" y="405" width="800" height="95" fill="#14532d"/>
        <rect x="150" y="210" width="500" height="195" rx="6" fill="#f8fafc"/>
        <polygon points="120,215 400,115 680,215" fill="${hi}"/>
        <rect x="180" y="240" width="130" height="80" rx="4" fill="#0f172a" opacity="0.88"/>
        <rect x="345" y="240" width="120" height="165" rx="4" fill="#334155"/>
        <rect x="495" y="240" width="125" height="80" rx="4" fill="#0f172a" opacity="0.88"/>
        <rect x="380" y="310" width="50" height="95" rx="3" fill="${hi}"/>
        <circle cx="105" cy="340" r="44" fill="#166534"/>
        <rect x="99" y="370" width="12" height="35" fill="#78350f"/>
        <circle cx="695" cy="345" r="38" fill="#15803d"/>
        <rect x="690" y="370" width="10" height="35" fill="#78350f"/>
      `;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#sky)"/>
      <circle cx="660" cy="95" r="46" fill="#fef3c7" opacity="0.16"/>
      ${scene}
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  const DEFAULT_TEMPLATE_CONFIG = {
    propertyTypes: ["houses", "apartments", "land", "commercial", "off-plan"],
    transactionTypes: ["sale", "rent", "installment"],
    trustSignals: {
      readyTitleDeeds: true,
      verifiedProperties: true,
      freeSiteVisits: true,
      flexibleInstallments: true,
      ardhisasaVerified: true,
    },
    agencyStats: {
      yearsExperience: 8,
      propertiesSold: 420,
      happyClients: 980,
    },
    enableMpesaBookingFee: false,
    mpesaBookingFeeAmount: 0,
    featuredCounties: ["Nairobi", "Kajiado", "Kiambu", "Machakos", "Nakuru"],
  };

  const DEMO_AGENCY_CONFIG = {
    id: "demo-savannah-homes",
    name: "Savannah Horizon Realty",
    subdomain: "savannahhomes",
    tagline: "Verified Title Deeds, Executive Homes & Strategic Land Across Kenya",
    description:
      "Trusted Kenyan real estate advisory helping families and diaspora investors acquire verified homes, modern apartments, commercial spaces, and ready-title plots with zero hidden legal hurdles.",
    logoUrl: "",
    heroBannerUrl: buildArchitecturalSceneSvg("house", 0, "#16805a"),
    theme: {
      primary: "#16805a",
      secondary: "#0f3d2e",
      accent: "#10b981",
    },
    contact: {
      phone: "+254712345678",
      whatsapp: "254712345678",
      email: "hello@savannahhorizon.co.ke",
      offices: [
        {
          name: "Nairobi Head Office",
          address: "4th Floor, Delta Corner Annex, Westlands, Nairobi",
          hours: "Mon - Sat: 8:00 AM - 5:30 PM",
          coordinates: { lat: -1.2647, lng: 36.8019 },
        },
        {
          name: "Kitengela Field Desk",
          address: "Namanga Road Junction, Yukos Centre, Kitengela",
          hours: "Wed & Sat Site Visits: 9:00 AM - 4:00 PM",
          coordinates: { lat: -1.4748, lng: 36.9605 },
        },
      ],
    },
    stats: {
      yearsExperience: 8,
      propertiesSold: 420,
      happyClients: 980,
    },
    socials: {
      instagram: "https://instagram.com",
      facebook: "https://facebook.com",
      tiktok: "https://tiktok.com",
    },
    enableMpesaBookingFee: false,
    templateConfig: DEFAULT_TEMPLATE_CONFIG,
    testimonials: [
      {
        id: "t1",
        clientName: "Grace Wambui & Samuel Mwangi",
        location: "Syokimau, Machakos",
        propertyBought: "4BR Executive Maisonette",
        quote:
          "We verified the title deed on Ardhisasa during our second site visit and moved in within 45 days. Transparent paperwork from deposit to handover.",
      },
      {
        id: "t2",
        clientName: "Eng. Brian Ochieng",
        location: "Kitengela, Kajiado",
        propertyBought: "2 x 50x100 Plots (Installment Plan)",
        quote:
          "The 12-month Lipa Pole Pole plan let me acquire two beaconed plots while working abroad. My freehold titles arrived on schedule.",
      },
      {
        id: "t3",
        clientName: "Nadia Hassan",
        location: "Kilimani, Nairobi",
        propertyBought: "2BR Modern Apartment Rental",
        quote:
          "No agent runaround—clean breakdown of rent, deposit, and service charge on day one, and I signed my lease the same afternoon.",
      },
    ],
  };

  const DEMO_PROPERTY_LISTINGS = [
    {
      id: "prop-syokimau-maisonette",
      slug: "syokimau-4br-executive-maisonette-dsq",
      title: "4-Bedroom All En-Suite Maisonette + DSQ in Syokimau",
      description:
        "Modern standalone 4-bedroom maisonette in a serene gated court along Katani Road, Syokimau. Features spacious sunken lounge, fitted granite kitchen, detached servant quarter, borehole & council water, perimeter wall with electric fence, and cabro-paved driveway.",
      transactionType: "sale",
      category: "house",
      status: "featured",
      verificationBadge: "Ready Title Deed",
      price: {
        amount: 16500000,
        currency: "KES",
        period: "once",
        installmentPlan: {
          depositPercent: 25,
          months: 12,
          totalInstallmentPrice: 17200000,
        },
      },
      location: {
        county: "Machakos",
        town: "Syokimau",
        estate: "Katani Road Court",
        landmarkDistance: "1.2km off Mombasa Road / SGR Terminus",
        coordinates: { lat: -1.3638, lng: 36.9255 },
      },
      specs: {
        bedrooms: 4,
        bathrooms: 5,
        areaSqm: 265,
        plotSize: "50x100 ft compound",
        titleType: "Freehold",
        zoning: "Residential",
        parkingSpaces: 3,
        dsq: true,
      },
      amenities: [
        "Borehole & Council Water",
        "KPLC Token Meter",
        "Self-Contained DSQ",
        "Perimeter Wall & Electric Fence",
        "Cabro Paved Driveway",
        "Solar Water Heating",
      ],
      media: {
        images: [
          buildArchitecturalSceneSvg("house", 0, "#16805a"),
          buildArchitecturalSceneSvg("house", 1, "#16805a"),
          buildArchitecturalSceneSvg("house", 2, "#16805a"),
        ],
        brochureUrl: "#brochure-syokimau",
        floorPlanUrl: "#floorplan-syokimau",
      },
      agent: {
        name: "Faith Mutua",
        phone: "+254712345678",
        whatsapp: "254712345678",
      },
      createdAt: "2026-11-28T09:00:00Z",
    },
    {
      id: "prop-joska-50x100-plot",
      slug: "joska-kangundo-rd-50x100-plot-ready-title",
      title: "Joska 50x100 Residential Plot — 600m Off Kangundo Rd",
      description:
        "Well-drained red soil 1/8 acre residential plot ready for immediate settlement in Joska. Fully beaconed with graded 9m access roads, piped borehole water, and KPLC electricity on site. Ready individual freehold title deed verifiable on Ardhisasa.",
      transactionType: "sale",
      category: "land",
      status: "featured",
      verificationBadge: "Ready Title Deed",
      price: {
        amount: 950000,
        currency: "KES",
        period: "once",
        installmentPlan: {
          depositPercent: 25,
          months: 6,
          totalInstallmentPrice: 1020000,
        },
      },
      location: {
        county: "Machakos",
        town: "Joska",
        estate: "Kangundo Road Phase IV",
        landmarkDistance: "600m off Kangundo Rd Tarmac",
        coordinates: { lat: -1.2756, lng: 37.1338 },
      },
      specs: {
        plotSize: "50x100 ft (1/8 Acre)",
        titleType: "Freehold",
        zoning: "Residential",
      },
      amenities: [
        "Beaconed Corners",
        "Graded Access Roads",
        "Water & Electricity on Site",
        "Ready Freehold Title",
        "Red Soil Terrain",
      ],
      media: {
        images: [
          buildArchitecturalSceneSvg("land", 1, "#16805a"),
          buildArchitecturalSceneSvg("land", 0, "#16805a"),
        ],
        brochureUrl: "#mutation-map-joska",
      },
      agent: {
        name: "Peter Njoroge",
        phone: "+254722110099",
        whatsapp: "254722110099",
      },
      createdAt: "2026-11-25T10:30:00Z",
    },
    {
      id: "prop-kitengela-controlled-plot",
      slug: "kitengela-yukos-50x100-controlled-plot",
      title: "Kitengela Yukos 50x100 Gated Controlled Plot",
      description:
        "Controlled residential development plot 800m off Namanga Road in Kitengela. Surrounded by modern family homes, perimeter fence, gated entry, and reliable water supply. Pay 30% deposit and clear balance over 12 flexible monthly installments.",
      transactionType: "sale",
      category: "land",
      status: "available",
      verificationBadge: "Controlled Development",
      price: {
        amount: 1450000,
        currency: "KES",
        period: "once",
        installmentPlan: {
          depositPercent: 30,
          months: 12,
          totalInstallmentPrice: 1580000,
        },
      },
      location: {
        county: "Kajiado",
        town: "Kitengela",
        estate: "Acacia / Yukos",
        landmarkDistance: "800m off Namanga Rd",
        coordinates: { lat: -1.4822, lng: 36.9541 },
      },
      specs: {
        plotSize: "50x100 ft (1/8 Acre)",
        titleType: "Freehold",
        zoning: "Residential",
      },
      amenities: [
        "Gated / Controlled Court",
        "Perimeter Fence",
        "Beaconed",
        "Water & Electricity on Site",
        "Ready Freehold Title",
      ],
      media: {
        images: [
          buildArchitecturalSceneSvg("land", 0, "#16805a"),
          buildArchitecturalSceneSvg("land", 2, "#16805a"),
        ],
      },
      agent: {
        name: "Peter Njoroge",
        phone: "+254722110099",
        whatsapp: "254722110099",
      },
      createdAt: "2026-11-22T08:15:00Z",
    },
    {
      id: "prop-kilimani-2br-rent",
      slug: "kilimani-2br-executive-apartment-for-rent",
      title: "2-Bedroom Executive Apartment — Argwings Kodhek, Kilimani",
      description:
        "Bright, contemporary 2-bedroom master en-suite apartment in the heart of Kilimani. Includes fitted open-plan kitchen with pantry, spacious balcony, high-speed lifts, full backup generator, rooftop gym, and 24/7 CCTV security.",
      transactionType: "rent",
      category: "apartment",
      status: "available",
      verificationBadge: "Verified Landlord",
      price: {
        amount: 75000,
        currency: "KES",
        period: "month",
        deposit: 75000,
        serviceCharge: 6500,
      },
      location: {
        county: "Nairobi",
        town: "Kilimani",
        estate: "Argwings Kodhek Rd",
        landmarkDistance: "3 mins walk to Yaya Centre",
        coordinates: { lat: -1.2924, lng: 36.7879 },
      },
      specs: {
        bedrooms: 2,
        bathrooms: 2,
        areaSqm: 115,
        parkingSpaces: 2,
      },
      amenities: [
        "High-Speed Lift",
        "Full Backup Generator",
        "Borehole Water",
        "Wi-Fi Ready",
        "Gym & Rooftop Lounge",
        "24/7 Manned Gate",
      ],
      media: {
        images: [
          buildArchitecturalSceneSvg("apartment", 0, "#16805a"),
          buildArchitecturalSceneSvg("apartment", 1, "#16805a"),
        ],
        videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      },
      agent: {
        name: "Faith Mutua",
        phone: "+254712345678",
        whatsapp: "254712345678",
      },
      createdAt: "2026-11-29T11:00:00Z",
    },
    {
      id: "prop-ruaka-bedsitter-rent",
      slug: "ruaka-modern-studio-bedsitter-for-rent",
      title: "Modern Spacious Studio / Bedsitter — Ruaka Quickmart",
      description:
        "Clean, airy studio unit off Limuru Road in Ruaka with tiled floors, instant hot shower, inbuilt wardrobe, kitchenette balcony, reliable borehole water, and fibre internet readiness. Ideal for young professionals.",
      transactionType: "rent",
      category: "apartment",
      status: "available",
      verificationBadge: "Verified Landlord",
      price: {
        amount: 16500,
        currency: "KES",
        period: "month",
        deposit: 16500,
        serviceCharge: 1000,
      },
      location: {
        county: "Kiambu",
        town: "Ruaka",
        estate: "Limuru Rd",
        landmarkDistance: "250m from Quickmart Ruaka",
        coordinates: { lat: -1.2089, lng: 36.7832 },
      },
      specs: {
        bedrooms: 0,
        bathrooms: 1,
        areaSqm: 32,
        parkingSpaces: 1,
      },
      amenities: [
        "Borehole Water",
        "KPLC Token Meter",
        "Wi-Fi Ready",
        "Cabro Paved",
        "CCTV Surveillance",
      ],
      media: {
        images: [buildArchitecturalSceneSvg("apartment", 2, "#16805a")],
      },
      agent: {
        name: "Mercy Wanjiku",
        phone: "+254733889900",
        whatsapp: "254733889900",
      },
      createdAt: "2026-11-27T14:20:00Z",
    },
    {
      id: "prop-naivasha-5acres",
      slug: "naivasha-moi-south-lake-5-acres-agricultural",
      title: "5-Acre Prime Agricultural & Retreat Parcel — Naivasha",
      description:
        "Expansive 5-acre fertile parcel near Moi South Lake Road, Naivasha. Suitable for greenhouse horticulture, eco-lodges, or land banking. Gently undulating terrain with perimeter chain-link fencing and access to Lake Naivasha corridor.",
      transactionType: "sale",
      category: "land",
      status: "available",
      verificationBadge: "Ready Title Deed",
      price: {
        amount: 22500000,
        currency: "KES",
        period: "once",
        installmentPlan: {
          depositPercent: 20,
          months: 6,
          totalInstallmentPrice: 23500000,
        },
      },
      location: {
        county: "Nakuru",
        town: "Naivasha",
        estate: "Moi South Lake Rd",
        landmarkDistance: "2.5km from Moi South Lake Tarmac",
        coordinates: { lat: -0.7796, lng: 36.4162 },
      },
      specs: {
        plotSize: "5 Acres",
        titleType: "Freehold",
        zoning: "Agricultural",
      },
      amenities: [
        "Perimeter Fence",
        "Graded Access Roads",
        "Ready Freehold Title",
        "Beaconed",
        "3-Phase Power Nearby",
      ],
      media: {
        images: [buildArchitecturalSceneSvg("land", 3, "#16805a")],
      },
      agent: {
        name: "Peter Njoroge",
        phone: "+254722110099",
        whatsapp: "254722110099",
      },
      createdAt: "2026-11-18T12:00:00Z",
    },
    {
      id: "prop-westlands-commercial-office",
      slug: "westlands-grade-a-office-suite-lease",
      title: "Grade-A Fitted Commercial Office Suite — Westlands",
      description:
        "Executive 1,850 sq.ft partitioned office floor along Waiyaki Way / Muthithi Rd, Westlands. Features glass boardroom, reception lounge, kitchenette, dual high-speed lifts, full generator backup, and 4 dedicated basement parking bays.",
      transactionType: "lease",
      category: "commercial",
      status: "featured",
      verificationBadge: "Grade-A Commercial",
      price: {
        amount: 220000,
        currency: "KES",
        period: "month",
        deposit: 440000,
        serviceCharge: 28000,
      },
      location: {
        county: "Nairobi",
        town: "Westlands",
        estate: "Muthithi Road",
        landmarkDistance: "200m from Sarit Centre",
        coordinates: { lat: -1.2615, lng: 36.8037 },
      },
      specs: {
        areaSqm: 172,
        plotSize: "1,850 sq.ft",
        titleType: "Leasehold",
        zoning: "Commercial",
        parkingSpaces: 4,
      },
      amenities: [
        "Backup Generator",
        "High-Speed Lifts",
        "Fibre Optic Ready",
        "24/7 Access Control",
        "Boardroom Partitioned",
      ],
      media: {
        images: [
          buildArchitecturalSceneSvg("commercial", 0, "#16805a"),
          buildArchitecturalSceneSvg("commercial", 2, "#16805a"),
        ],
      },
      agent: {
        name: "Mercy Wanjiku",
        phone: "+254733889900",
        whatsapp: "254733889900",
      },
      createdAt: "2026-11-20T15:00:00Z",
    },
    {
      id: "prop-kileleshwa-offplan-3br",
      slug: "kileleshwa-offplan-3br-apartment-dsq",
      title: "Off-Plan 3-Bedroom + DSQ Residences — Kileleshwa",
      description:
        "Reserve now in Kileleshwa's newest signature development (Completion Q4 2027). Spacious 175 sqm residences with panoramic balconies, heated pool, residents clubhouse, borehole, and flexible 24-month developer payment plan at 0% interest.",
      transactionType: "sale",
      category: "off-plan",
      status: "featured",
      verificationBadge: "Developer Direct",
      price: {
        amount: 14800000,
        currency: "KES",
        period: "once",
        installmentPlan: {
          depositPercent: 20,
          months: 24,
          totalInstallmentPrice: 14800000,
        },
      },
      location: {
        county: "Nairobi",
        town: "Kileleshwa",
        estate: "Oloitokitok Rd",
        landmarkDistance: "4 mins to Kasuku Centre",
        coordinates: { lat: -1.2812, lng: 36.7798 },
      },
      specs: {
        bedrooms: 3,
        bathrooms: 4,
        areaSqm: 175,
        titleType: "Leasehold",
        zoning: "Residential",
        parkingSpaces: 2,
        dsq: true,
      },
      amenities: [
        "Swimming Pool",
        "High-Speed Lift",
        "Backup Generator",
        "Borehole Water",
        "Self-Contained DSQ",
        "Children's Play Area",
      ],
      media: {
        images: [
          buildArchitecturalSceneSvg("off-plan", 1, "#16805a"),
          buildArchitecturalSceneSvg("off-plan", 0, "#16805a"),
        ],
        floorPlanUrl: "#floorplan-kileleshwa",
      },
      agent: {
        name: "Faith Mutua",
        phone: "+254712345678",
        whatsapp: "254712345678",
      },
      createdAt: "2026-11-26T10:00:00Z",
    },
    {
      id: "prop-karen-villa",
      slug: "karen-hardy-5br-classical-villa-half-acre",
      title: "5-Bedroom Classical Villa on 1/2 Acre — Karen Hardy",
      description:
        "Exquisite 5-bedroom all en-suite residence in a leafy, secure gated enclave in Karen. Mature landscaped gardens, double-height fireplace lounge, modern mahogany kitchen, 2 DSQs, and solar inverter backup.",
      transactionType: "sale",
      category: "house",
      status: "reserved",
      verificationBadge: "Ready Title Deed",
      price: {
        amount: 68000000,
        currency: "KES",
        period: "once",
      },
      location: {
        county: "Nairobi",
        town: "Karen",
        estate: "Hardy / Giraffe Centre Rd",
        landmarkDistance: "900m from Hardy Shopping Centre",
        coordinates: { lat: -1.3621, lng: 36.7435 },
      },
      specs: {
        bedrooms: 5,
        bathrooms: 6,
        areaSqm: 480,
        plotSize: "1/2 Acre",
        titleType: "Freehold",
        zoning: "Residential",
        parkingSpaces: 5,
        dsq: true,
      },
      amenities: [
        "Manicured 1/2 Acre Garden",
        "Borehole & Rainwater Harvesting",
        "2 DSQs",
        "Perimeter Wall & Electric Fence",
        "Backup Generator",
      ],
      media: {
        images: [buildArchitecturalSceneSvg("house", 3, "#16805a")],
      },
      agent: {
        name: "Faith Mutua",
        phone: "+254712345678",
        whatsapp: "254712345678",
      },
      createdAt: "2026-11-12T08:00:00Z",
    },
  ];

  function inferPropertyCategory(item, categoryName) {
    const metaCat = String(item?.metadata?.realEstate?.category || "").toLowerCase();
    if (["house", "apartment", "land", "commercial", "off-plan"].includes(metaCat)) {
      return metaCat;
    }
    const text = `${categoryName || ""} ${item?.title || ""} ${item?.description || ""}`.toLowerCase();
    if (/\b(off-?plan|ongoing development|phase\s*\d|under construction)\b/.test(text)) {
      return "off-plan";
    }
    if (/\b(office|godown|warehouse|commercial space|shop|stall|plaza)\b/.test(text)) {
      return "commercial";
    }
    if (/\b(plot|land|acre|50x100|1\/8|1\/4|shamba|parcel|farmland)\b/.test(text)) {
      return "land";
    }
    if (/\b(apartment|bedsitter|studio|flat|penthouse|duplex)\b/.test(text)) {
      return "apartment";
    }
    return "house";
  }

  function inferTransactionType(item) {
    const metaTx = String(item?.metadata?.realEstate?.transactionType || "").toLowerCase();
    if (["sale", "rent", "lease"].includes(metaTx)) return metaTx;
    const attrTx = String(item?.attributes?.transaction_type || item?.attributes?.transactionType || "").toLowerCase();
    if (attrTx.includes("rent")) return "rent";
    if (attrTx.includes("lease")) return "lease";
    const text = `${item?.title || ""} ${item?.description || ""}`.toLowerCase();
    if (/\b(for rent|to let|per month|\/mo|monthly rent|bedsitter)\b/.test(text)) return "rent";
    if (/\b(for lease|leasehold commercial)\b/.test(text)) return "lease";
    return "sale";
  }

  function buildAgencyConfigFromTenant(tenant) {
    const settings = (tenant && tenant.settings) || {};
    const socials = settings.socialLinks || {};
    const rawTplCfg = settings.templateConfig || {};
    const templateConfig = {
      propertyTypes:
        Array.isArray(rawTplCfg.propertyTypes) && rawTplCfg.propertyTypes.length
          ? rawTplCfg.propertyTypes
          : ["houses", "apartments", "land", "commercial", "off-plan"],
      transactionTypes:
        Array.isArray(rawTplCfg.transactionTypes) && rawTplCfg.transactionTypes.length
          ? rawTplCfg.transactionTypes
          : ["sale", "rent", "installment"],
      trustSignals: {
        readyTitleDeeds: rawTplCfg.trustSignals?.readyTitleDeeds !== false,
        verifiedProperties: rawTplCfg.trustSignals?.verifiedProperties !== false,
        freeSiteVisits: rawTplCfg.trustSignals?.freeSiteVisits !== false,
        flexibleInstallments: rawTplCfg.trustSignals?.flexibleInstallments !== false,
        ardhisasaVerified: rawTplCfg.trustSignals?.ardhisasaVerified !== false,
      },
      agencyStats: {
        yearsExperience: Number(rawTplCfg.agencyStats?.yearsExperience ?? 5),
        propertiesSold: Number(rawTplCfg.agencyStats?.propertiesSold ?? 120),
        happyClients: Number(rawTplCfg.agencyStats?.happyClients ?? 300),
      },
      enableMpesaBookingFee: Boolean(rawTplCfg.enableMpesaBookingFee),
      mpesaBookingFeeAmount: Number(rawTplCfg.mpesaBookingFeeAmount || 0),
    };

    const primaryColor = settings.primaryColor || "#16805a";
    const palette = global.Store254RealEstateTheme
      ? global.Store254RealEstateTheme.resolveBrandPalette(primaryColor)
      : { primary: primaryColor, secondary: "#0f3d2e", accent: "#10b981" };

    const locationLabel =
      tenant?.locationLabel ||
      settings?.location?.locationLabel ||
      settings?.physicalAddress ||
      "Kenya";

    const phone = String(settings.contactPhone || settings.phone || "").trim();
    const whatsapp = String(socials.whatsapp || phone).replace(/[^\d+]/g, "");

    const coords =
      settings?.exactLocation &&
      Number.isFinite(Number(settings.exactLocation.lat)) &&
      Number.isFinite(Number(settings.exactLocation.lng))
        ? { lat: Number(settings.exactLocation.lat), lng: Number(settings.exactLocation.lng) }
        : tenant?.locationCoords &&
            Number.isFinite(Number(tenant.locationCoords.lat)) &&
            Number.isFinite(Number(tenant.locationCoords.lng))
          ? { lat: Number(tenant.locationCoords.lat), lng: Number(tenant.locationCoords.lng) }
          : undefined;

    return {
      id: tenant?.id || "store",
      name: tenant?.name || "Real Estate Agency",
      subdomain: tenant?.subdomain || "",
      tagline:
        settings.tagline ||
        "Verified Properties, Ready Title Deeds & Guided Site Visits Across Kenya",
      description:
        settings.description ||
        `${tenant?.name || "Our agency"} helps buyers, tenants, and investors find verified properties across ${locationLabel}.`,
      logoUrl: settings.logoUrl || "",
      heroBannerUrl: settings.bannerUrl || settings.heroBannerUrl || "",
      theme: {
        primary: palette.primary,
        secondary: palette.secondary,
        accent: palette.accent,
      },
      contact: {
        phone,
        whatsapp,
        email: settings.contactEmail || "",
        offices: [
          {
            name: `${tenant?.name || "Agency"} Office`,
            address: settings.physicalAddress || locationLabel,
            hours: "Mon - Sat: 8:00 AM - 5:30 PM",
            coordinates: coords,
          },
        ],
      },
      stats: templateConfig.agencyStats,
      socials: {
        instagram: socials.instagram || "",
        facebook: socials.facebook || "",
        tiktok: socials.tiktok || "",
        twitter: socials.twitter || "",
      },
      enableMpesaBookingFee: templateConfig.enableMpesaBookingFee,
      mpesaBookingFeeAmount: templateConfig.mpesaBookingFeeAmount,
      templateConfig,
      testimonials: Array.isArray(settings.testimonials) ? settings.testimonials : [],
    };
  }

  function mapStoreItemsToListings(rawItems, categories, agencyConfig) {
    const categoryNameMap = new Map();
    for (const cat of categories || []) {
      categoryNameMap.set(cat.id, cat.name);
      for (const child of cat.children || []) {
        categoryNameMap.set(child.id, child.name);
      }
    }

    const accent = agencyConfig?.theme?.primary || "#16805a";
    return (rawItems || []).map((item, idx) => {
      const attrs = item.attributes || {};
      const reMeta = item.metadata?.realEstate || {};
      const categoryName = categoryNameMap.get(item.categoryId) || "";
      const category = inferPropertyCategory(item, categoryName);
      const transactionType = inferTransactionType(item);

      const rawLocationText = String(
        attrs.location || item.metadata?.locationLabel || agencyConfig?.contact?.offices?.[0]?.address || "Kenya"
      );
      const locParts = rawLocationText.split(",").map((s) => s.trim()).filter(Boolean);
      const town = locParts[0] || "Nairobi";
      const county = locParts.length > 1 ? locParts[locParts.length - 1] : town;

      const rawImages = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
      const fallbackSvg = buildArchitecturalSceneSvg(category, idx, accent);

      const rawBedrooms = attrs.bedrooms;
      let bedrooms;
      if (rawBedrooms !== undefined && rawBedrooms !== null && rawBedrooms !== "") {
        const s = String(rawBedrooms).toLowerCase();
        bedrooms = s.includes("bedsitter") || s.includes("studio") ? 0 : parseInt(s, 10);
        if (!Number.isFinite(bedrooms)) bedrooms = undefined;
      }

      const rawAmenities = reMeta.amenities || attrs.amenities;
      const amenities = Array.isArray(rawAmenities)
        ? rawAmenities
        : typeof rawAmenities === "string"
          ? rawAmenities.split(",").map((a) => a.trim()).filter(Boolean)
          : [];

      if (attrs.titleDeedReady === true || attrs.title_status === "Ready Title Deed") {
        if (!amenities.includes("Ready Title Deed")) amenities.unshift("Ready Title Deed");
      }

      const installmentPlan = reMeta.installmentPlan || (
        attrs.payment_plan || attrs.paymentPlan
          ? { depositPercent: 30, months: 12, note: String(attrs.payment_plan || attrs.paymentPlan) }
          : undefined
      );

      let status = String(reMeta.status || "").toLowerCase();
      if (!["available", "reserved", "sold", "featured"].includes(status)) {
        status = item.stockQuantity === 0 && item.trackInventory ? "sold" : idx < 2 ? "featured" : "available";
      }

      const isRentalTx = transactionType === "rent" || transactionType === "lease" || Boolean(item.metadata?.rental);
      const rentalMeta = item.metadata?.rental || null;
      const verificationBadge = isRentalTx
        ? rentalMeta?.availabilityStatus === "next-month"
          ? `Available ${rentalMeta.availableFrom || "Next Month"}`
          : rentalMeta?.availabilityStatus === "units-remaining"
            ? `${rentalMeta.unitsRemaining || 1} Unit${Number(rentalMeta.unitsRemaining) === 1 ? "" : "s"} Left`
            : rentalMeta?.availabilityStatus === "occupied"
              ? "Occupied"
              : "Vacant Now"
        : String(attrs.title_status || "").trim() ||
          (attrs.titleDeedReady ? "Ready Title Deed" : category === "land" ? "Ready Title Deed" : "Verified Listing");

      return {
        id: item.id,
        slug: item.slug || item.id,
        title: item.title,
        description: item.description || "Verified property listing on Store254.",
        transactionType,
        category,
        status,
        verificationBadge,
        rental: rentalMeta,
        price: {
          amount: Number(item.basePrice || 0),
          currency: "KES",
          period: reMeta.period || (transactionType === "rent" || transactionType === "lease" ? "month" : "once"),
          deposit: Number.isFinite(Number(reMeta.deposit)) ? Number(reMeta.deposit) : undefined,
          serviceCharge: Number.isFinite(Number(reMeta.serviceCharge))
            ? Number(reMeta.serviceCharge)
            : undefined,
          installmentPlan,
        },
        location: {
          county,
          town,
          estate: locParts.length > 2 ? locParts[1] : undefined,
          landmarkDistance: reMeta.landmarkDistance || attrs.landmark_distance || "",
          coordinates: reMeta.coordinates || undefined,
        },
        specs: {
          bedrooms,
          bathrooms: Number.isFinite(Number(attrs.bathrooms)) ? Number(attrs.bathrooms) : undefined,
          areaSqm: Number.isFinite(Number(attrs.area_sqm || attrs.areaSqm))
            ? Number(attrs.area_sqm || attrs.areaSqm)
            : undefined,
          plotSize: attrs.plot_size || attrs.plotSize || (attrs.floor_area_sqft ? `${attrs.floor_area_sqft} sq.ft` : undefined),
          titleType: attrs.title_type || attrs.titleType || undefined,
          zoning: attrs.zoning || undefined,
          parkingSpaces: Number.isFinite(Number(attrs.parking_spaces || attrs.parking))
            ? Number(attrs.parking_spaces || attrs.parking)
            : undefined,
          dsq: attrs.dsq === true || String(attrs.dsq).toLowerCase() === "true",
        },
        amenities,
        media: {
          images: rawImages.length > 0 ? rawImages : [fallbackSvg],
          hasPlaceholderMedia: rawImages.length === 0,
          videoUrl: reMeta.videoUrl || "",
          brochureUrl: reMeta.brochureUrl || "",
          floorPlanUrl: reMeta.floorPlanUrl || "",
        },
        agent: {
          name: reMeta.agent?.name || agencyConfig?.name || "Property Advisor",
          phone: reMeta.agent?.phone || agencyConfig?.contact?.phone || "",
          whatsapp: reMeta.agent?.whatsapp || agencyConfig?.contact?.whatsapp || "",
        },
        createdAt: item.createdAt || new Date().toISOString(),
        _rawItem: item,
      };
    });
  }

  global.Store254RealEstateData = {
    DEMO_AGENCY_CONFIG,
    DEMO_PROPERTY_LISTINGS,
    DEFAULT_TEMPLATE_CONFIG,
    buildArchitecturalSceneSvg,
    buildAgencyConfigFromTenant,
    mapStoreItemsToListings,
  };
})(typeof window !== "undefined" ? window : globalThis);
