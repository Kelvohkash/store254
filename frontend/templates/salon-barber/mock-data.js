(function (global) {
  "use strict";

  const SERVICE_CATEGORIES = [
    { value: "kinyozi-barber", label: "Kinyozi & Barber", short: "Kinyozi" },
    { value: "hair-styling", label: "Hair & Styling", short: "Hair" },
    { value: "braiding-locs", label: "Braiding & Locs", short: "Braiding" },
    { value: "hair-coloring", label: "Hair Coloring", short: "Coloring" },
    { value: "nails-pedicure", label: "Nails & Pedicure", short: "Nails" },
    { value: "salon-treatments", label: "Salon Treatments", short: "Treatments" },
  ];

  const DURATION_PRESETS = [25, 30, 40, 45, 60, 75, 80, 90, 105, 120, 150, 180, 210, 270, 300];

  const TIME_SLOTS = [
    "09:00 AM",
    "10:30 AM",
    "12:00 PM",
    "02:00 PM",
    "03:30 PM",
    "05:00 PM",
    "06:30 PM",
  ];

  function getCategoryLabel(key) {
    const match = SERVICE_CATEGORIES.find((c) => c.value === key);
    return match ? match.label : String(key || "Salon Service");
  }

  function formatDuration(mins) {
    const m = Math.max(15, Number(mins || 45));
    if (m < 60) return `${m} mins`;
    const hrs = Math.floor(m / 60);
    const rem = m % 60;
    return rem ? `${hrs}h ${rem}m` : `${hrs} hr${hrs > 1 ? "s" : ""}`;
  }

  function buildStaffAvatarSvg(name, accent = "#8b3fa5") {
    const initials = String(name || "S")
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || "")
      .join("")
      .toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">
      <defs>
        <linearGradient id="av" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${accent}"/>
          <stop offset="100%" stop-color="#1d1128"/>
        </linearGradient>
      </defs>
      <rect width="160" height="160" rx="80" fill="url(#av)"/>
      <circle cx="80" cy="80" r="70" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="2"/>
      <text x="80" y="92" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="800" fill="#ffffff">${initials.replace(/[<>&]/g, "")}</text>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  function buildSalonArtSvg(category, accent = "#8b3fa5", title = "Signature Treatment") {
    const bgMap = {
      "kinyozi-barber": "#1b1622",
      "hair-styling": "#24132d",
      "braiding-locs": "#28162b",
      "hair-coloring": "#2d1424",
      "nails-pedicure": "#26162e",
      "salon-treatments": "#182229",
    };
    const bg = bgMap[category] || "#1d1128";
    const safeTag = getCategoryLabel(category).toUpperCase().slice(0, 20);
    const shortTitle = String(title || "Salon & Kinyozi").slice(0, 30).replace(/[<>&]/g, "");

    let motif = "";
    if (category === "kinyozi-barber") {
      motif = `
        <rect x="265" y="135" width="110" height="230" rx="28" fill="#111827" stroke="#f5f0f8" stroke-width="3"/>
        <rect x="285" y="105" width="70" height="36" rx="6" fill="${accent}"/>
        <line x1="292" y1="123" x2="348" y2="123" stroke="#ffffff" stroke-width="3" stroke-dasharray="5 5"/>
        <circle cx="435" cy="215" r="46" fill="none" stroke="#f5f0f8" stroke-width="3"/>
        <circle cx="435" cy="305" r="46" fill="none" stroke="#f5f0f8" stroke-width="3"/>
        <line x1="468" y1="242" x2="555" y2="155" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>
        <line x1="468" y1="278" x2="555" y2="365" stroke="#f5f0f8" stroke-width="6" stroke-linecap="round"/>
      `;
    } else if (category === "nails-pedicure") {
      motif = `
        <rect x="255" y="195" width="170" height="190" rx="24" fill="${accent}" stroke="#ffffff" stroke-width="3"/>
        <rect x="290" y="110" width="100" height="85" rx="10" fill="#1f1629" stroke="#ffffff" stroke-width="2.5"/>
        <rect x="308" y="238" width="64" height="80" rx="8" fill="#ffffff" fill-opacity="0.22"/>
        <circle cx="475" cy="285" r="54" fill="#fef3c7" fill-opacity="0.18" stroke="#fbbf24" stroke-width="2.5"/>
        <path d="M452 285 Q475 245 498 285 Q475 325 452 285 Z" fill="${accent}" stroke="#ffffff" stroke-width="2"/>
      `;
    } else if (category === "braiding-locs") {
      motif = `
        <path d="M265 130 Q305 185 265 240 Q305 295 265 350 Q305 395 280 420" fill="none" stroke="${accent}" stroke-width="18" stroke-linecap="round"/>
        <path d="M340 120 Q380 180 340 240 Q380 300 340 360 Q380 400 355 425" fill="none" stroke="#f5f0f8" stroke-width="16" stroke-linecap="round"/>
        <path d="M415 130 Q455 185 415 240 Q455 295 415 350 Q455 395 430 420" fill="none" stroke="${accent}" stroke-width="18" stroke-linecap="round"/>
        <circle cx="340" cy="240" r="10" fill="#fbbf24"/>
        <circle cx="415" cy="300" r="8" fill="#fbbf24"/>
      `;
    } else if (category === "hair-coloring") {
      motif = `
        <circle cx="300" cy="260" r="84" fill="${accent}" fill-opacity="0.72" stroke="#ffffff" stroke-width="2.5"/>
        <circle cx="390" cy="240" r="78" fill="#d97706" fill-opacity="0.62" stroke="#ffffff" stroke-width="2.5"/>
        <circle cx="350" cy="310" r="68" fill="#ec4899" fill-opacity="0.45" stroke="#ffffff" stroke-width="2"/>
      `;
    } else {
      motif = `
        <circle cx="340" cy="250" r="108" fill="none" stroke="${accent}" stroke-width="4" stroke-dasharray="10 6"/>
        <path d="M340 155 C390 215 410 270 340 345 C270 270 290 215 340 155 Z" fill="${accent}" fill-opacity="0.82" stroke="#ffffff" stroke-width="2.5"/>
        <path d="M295 255 Q340 295 385 255" fill="none" stroke="#fbbf24" stroke-width="3" stroke-linecap="round"/>
      `;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 460" width="680" height="460">
      <defs>
        <radialGradient id="g" cx="50%" cy="42%" r="60%">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="${bg}" stop-opacity="1"/>
        </radialGradient>
      </defs>
      <rect width="680" height="460" fill="${bg}"/>
      <rect width="680" height="460" fill="url(#g)"/>
      <rect x="24" y="24" width="632" height="412" rx="14" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.5"/>
      ${motif}
      <rect x="44" y="42" width="196" height="28" rx="14" fill="${accent}"/>
      <text x="142" y="60" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="800" letter-spacing="1.2" fill="#ffffff">${safeTag}</text>
      <text x="340" y="418" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-style="italic" fill="#fdfbfd" opacity="0.92">${shortTitle}</text>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  const DEMO_STAFF = [
    {
      id: "staff-brian",
      name: "Brian Otieno",
      role: "Master Barber & Fade Specialist",
      specialties: ["kinyozi-barber"],
      experienceYears: 7,
      rating: 4.9,
      nextAvailable: "Today 11:30 AM",
      bio: "Precision skin fades, hot towel straight-razor shaves & executive beard sculpting.",
      avatarUrl: buildStaffAvatarSvg("Brian Otieno", "#8b3fa5"),
    },
    {
      id: "staff-mercy",
      name: "Mercy Wanjiku",
      role: "Lead Braider & Loctician",
      specialties: ["braiding-locs", "hair-styling"],
      experienceYears: 8,
      rating: 4.9,
      nextAvailable: "Today 01:00 PM",
      bio: "Tension-free knotless braids, goddess boho curls, Fulani cornrows & clean loc retwists.",
      avatarUrl: buildStaffAvatarSvg("Mercy Wanjiku", "#9a3412"),
    },
    {
      id: "staff-amina",
      name: "Amina Hassan",
      role: "Senior Colorist & Silk Press Artist",
      specialties: ["hair-coloring", "hair-styling", "salon-treatments"],
      experienceYears: 6,
      rating: 4.8,
      nextAvailable: "Today 12:00 PM",
      bio: "Custom balayage, ammonia-free tints, bond-repair therapy & HD lace frontal installs.",
      avatarUrl: buildStaffAvatarSvg("Amina Hassan", "#0d9488"),
    },
    {
      id: "staff-faith",
      name: "Faith Chebet",
      role: "Senior Nail Tech & Aesthetician",
      specialties: ["nails-pedicure", "salon-treatments"],
      experienceYears: 5,
      rating: 4.9,
      nextAvailable: "Today 10:30 AM",
      bio: "Russian dry manicures, BIAB overlays, jelly spa pedicures & hydra-glow facials.",
      avatarUrl: buildStaffAvatarSvg("Faith Chebet", "#4f46e5"),
    },
    {
      id: "staff-dennis",
      name: "Dennis Mwangi",
      role: "Senior Kinyozi & Loc Stylist",
      specialties: ["kinyozi-barber", "braiding-locs"],
      experienceYears: 5,
      rating: 4.8,
      nextAvailable: "Today 02:30 PM",
      bio: "Clean taper fades, beard darkening & detox dreadlocks retwist and barrel rolls.",
      avatarUrl: buildStaffAvatarSvg("Dennis Mwangi", "#16805a"),
    },
  ];

  const DEMO_STORE_CONFIG = {
    id: "demo-zuri-studio",
    name: "Zuri Crown Salon & Kinyozi",
    subdomain: "zuricrown",
    tagline: "Precision Kinyozi Cuts, Luxury Braids, Hair Color, Nails & Spa Treatments",
    description:
      "Karibu Zuri Crown — Nairobi's full-service grooming lounge & beauty studio in Kilimani & Westlands. Book your chair, stylist, or mobile bridal call-out in seconds.",
    logoUrl: "",
    heroBannerUrl: "",
    theme: {
      primary: "#8b3fa5",
      secondary: "#3b0764",
      accent: "#a855f7",
    },
    contact: {
      phone: "+254722889900",
      whatsapp: "254722889900",
      email: "bookings@zuricrown.co.ke",
      address: "2nd Floor, Ring Road Plaza, Kilimani, Nairobi",
      hours: "Mon–Sat 8:30 AM – 8:30 PM · Sun 10:00 AM – 6:30 PM",
    },
    timeSlots: TIME_SLOTS,
    templateConfig: {
      serviceCategories: [
        "kinyozi-barber",
        "hair-styling",
        "braiding-locs",
        "hair-coloring",
        "nails-pedicure",
        "salon-treatments",
      ],
      bookingModes: ["in-salon", "walk-ins", "home-service"],
      walkInsWelcome: true,
      homeServiceAvailable: true,
      homeServiceFeeKes: 600,
      leadTimeHours: 2,
      staff: DEMO_STAFF,
      trustSignals: {
        hygieneSterilized: true,
        walkInsWelcome: true,
        genuineProducts: true,
        mpesaTillReady: true,
      },
    },
  };

  const DEMO_SALON_SERVICES = [
    {
      id: "sb-kinyozi-skin-fade",
      slug: "signature-skin-fade-razor-lineup-wash",
      sku: "KIN-001",
      title: "Signature Skin Fade, Razor Lineup & Wash",
      description:
        "Custom low, mid, or high fade with foil finish, crisp straight-razor hairline, warm towel, and refreshing peppermint scalp wash.",
      category: "kinyozi-barber",
      categoryLabel: "Kinyozi & Barber",
      price: 800,
      compareAtPrice: 1000,
      currency: "KES",
      durationMins: 45,
      durationLabel: "45 mins",
      stylistLevel: "Master Barber",
      staffIds: ["staff-brian", "staff-dennis"],
      includesWash: true,
      homeServiceAvailable: true,
      aftercareNote: "Apply light matte pomade or tea tree oil to soothe skin.",
      badge: "Most Booked",
      available: true,
      media: { images: [buildSalonArtSvg("kinyozi-barber", "#8b3fa5", "Signature Skin Fade")] },
      createdAt: "2026-12-03T09:00:00Z",
    },
    {
      id: "sb-kinyozi-presidential",
      slug: "the-presidential-kinyozi-full-grooming",
      sku: "KIN-002",
      title: "The Presidential Kinyozi Full Grooming",
      description:
        "Signature precision fade or scissor cut, hot towel straight-razor shave, deep charcoal peel-off blackhead mask, and 15-min head & shoulder massage with complimentary espresso.",
      category: "kinyozi-barber",
      categoryLabel: "Kinyozi & Barber",
      price: 2800,
      compareAtPrice: 3400,
      currency: "KES",
      durationMins: 90,
      durationLabel: "1h 30m",
      stylistLevel: "Master Barber",
      staffIds: ["staff-brian"],
      includesWash: true,
      homeServiceAvailable: false,
      aftercareNote: "Complimentary cold-compress aftershave balm included.",
      badge: "VIP Package",
      available: true,
      media: { images: [buildSalonArtSvg("kinyozi-barber", "#8b3fa5", "Presidential Grooming")] },
      createdAt: "2026-12-03T10:00:00Z",
    },
    {
      id: "sb-kinyozi-beard-sculpt",
      slug: "beard-sculpt-hot-towel-and-darkening",
      sku: "KIN-003",
      title: "Beard Sculpt, Hot Towel & Semi-Permanent Dye",
      description:
        "Sharp cheek & neckline alignment, organic beard dye enhancement for crisp fullness, steamed eucalyptus towel, and sandalwood beard oil finish.",
      category: "kinyozi-barber",
      categoryLabel: "Kinyozi & Barber",
      price: 1000,
      currency: "KES",
      durationMins: 40,
      durationLabel: "40 mins",
      stylistLevel: "Senior Barber",
      staffIds: ["staff-brian", "staff-dennis"],
      includesWash: false,
      homeServiceAvailable: true,
      aftercareNote: "Avoid soap on beard for 12 hours to lock in color tint.",
      badge: "",
      available: true,
      media: { images: [buildSalonArtSvg("kinyozi-barber", "#8b3fa5", "Beard Sculpt & Dye")] },
      createdAt: "2026-12-02T12:00:00Z",
    },
    {
      id: "sb-braids-knotless",
      slug: "medium-knotless-braids-mid-back",
      sku: "BRD-004",
      title: "Medium Knotless Braids (Mid-Back)",
      description:
        "Lightweight, zero-tension knotless box braids with ultra-neat parting. Includes sulfate-free wash, deep blow-dry, and silky setting mousse.",
      category: "braiding-locs",
      categoryLabel: "Braiding & Locs",
      price: 3500,
      compareAtPrice: 4200,
      currency: "KES",
      durationMins: 210,
      durationLabel: "3h 30m",
      stylistLevel: "Lead Braider",
      staffIds: ["staff-mercy"],
      includesWash: true,
      homeServiceAvailable: true,
      aftercareNote: "Wrap with satin bonnet nightly; lasts 6–8 weeks.",
      badge: "Bestseller",
      available: true,
      media: { images: [buildSalonArtSvg("braiding-locs", "#8b3fa5", "Medium Knotless Braids")] },
      createdAt: "2026-12-04T09:00:00Z",
    },
    {
      id: "sb-braids-boho",
      slug: "goddess-boho-knotless-waist-length",
      sku: "BRD-005",
      title: "Goddess Boho Knotless (Waist Length)",
      description:
        "Full-volume bohemian knotless braids with soft curly strands woven throughout for effortless coastal & Nairobi weekend glam. Includes wash & edge finish.",
      category: "braiding-locs",
      categoryLabel: "Braiding & Locs",
      price: 6500,
      compareAtPrice: 7800,
      currency: "KES",
      durationMins: 270,
      durationLabel: "4h 30m",
      stylistLevel: "Master Braider",
      staffIds: ["staff-mercy"],
      includesWash: true,
      homeServiceAvailable: true,
      aftercareNote: "Spritz curls lightly with leave-in conditioner & water mix.",
      badge: "Trending",
      available: true,
      media: { images: [buildSalonArtSvg("braiding-locs", "#8b3fa5", "Goddess Boho Braids")] },
      createdAt: "2026-12-04T11:00:00Z",
    },
    {
      id: "sb-locs-retwist",
      slug: "dreadlocks-detox-wash-retwist-styling",
      sku: "LOC-006",
      title: "Dreadlocks Detox Wash, Retwist & Barrel Roll",
      description:
        "Clarifying apple cider vinegar & tea tree soak, palm-roll retwist with natural flaxseed gel, hood drying, and clean barrel or two-strand styling.",
      category: "braiding-locs",
      categoryLabel: "Braiding & Locs",
      price: 2200,
      currency: "KES",
      durationMins: 90,
      durationLabel: "1h 30m",
      stylistLevel: "Senior Loctician",
      staffIds: ["staff-dennis", "staff-mercy"],
      includesWash: true,
      homeServiceAvailable: false,
      aftercareNote: "Zero-flake botanical gel used; oil scalp 2–3x weekly.",
      badge: "",
      available: true,
      media: { images: [buildSalonArtSvg("braiding-locs", "#8b3fa5", "Dreadlocks Retwist")] },
      createdAt: "2026-12-01T10:00:00Z",
    },
    {
      id: "sb-hair-wig-install",
      slug: "hd-lace-frontal-wig-melt-styling",
      sku: "HAR-007",
      title: "HD Lace Frontal Wig Customization & Melt",
      description:
        "Flat cornrow foundation, knot bleaching, customized hairline plucking, invisible lace melt with skin-safe adhesive, and Hollywood waves or bone-straight press.",
      category: "hair-styling",
      categoryLabel: "Hair & Styling",
      price: 4500,
      compareAtPrice: 5500,
      currency: "KES",
      durationMins: 150,
      durationLabel: "2h 30m",
      stylistLevel: "Senior Stylist",
      staffIds: ["staff-amina", "staff-mercy"],
      includesWash: true,
      homeServiceAvailable: true,
      aftercareNote: "Drop off wig 24 hrs early if full bleaching & tinting needed.",
      badge: "Bridal Favorite",
      available: true,
      media: { images: [buildSalonArtSvg("hair-styling", "#8b3fa5", "HD Lace Wig Install")] },
      createdAt: "2026-12-03T13:00:00Z",
    },
    {
      id: "sb-hair-silk-press",
      slug: "hydrating-steam-and-glass-silk-press",
      sku: "HAR-008",
      title: "Steam Hydration & Glass Silk Press",
      description:
        "Moisturizing wash, ozone steam mask, micro end-trim, thermal keratin shield, and bouncy titanium silk press with zero harsh chemicals.",
      category: "hair-styling",
      categoryLabel: "Hair & Styling",
      price: 2800,
      currency: "KES",
      durationMins: 90,
      durationLabel: "1h 30m",
      stylistLevel: "Senior Stylist",
      staffIds: ["staff-amina"],
      includesWash: true,
      homeServiceAvailable: false,
      aftercareNote: "Wrap hair in silk scarf at night to preserve humidity shield.",
      badge: "",
      available: true,
      media: { images: [buildSalonArtSvg("hair-styling", "#8b3fa5", "Glass Silk Press")] },
      createdAt: "2026-12-02T14:00:00Z",
    },
    {
      id: "sb-color-balayage",
      slug: "custom-balayage-honey-highlights-bond-care",
      sku: "COL-009",
      title: "Custom Balayage / Honey Highlights + Bond Care",
      description:
        "Hand-painted sun-kissed caramel, copper, or honey blonde dimension with bond-building protection, toning gloss, and restorative blow-dry finish.",
      category: "hair-coloring",
      categoryLabel: "Hair Coloring",
      price: 7500,
      compareAtPrice: 9000,
      currency: "KES",
      durationMins: 180,
      durationLabel: "3 hrs",
      stylistLevel: "Senior Colorist",
      staffIds: ["staff-amina"],
      includesWash: true,
      homeServiceAvailable: false,
      aftercareNote: "Use color-safe sulfate-free shampoo to maintain gloss.",
      badge: "Color Specialist",
      available: true,
      media: { images: [buildSalonArtSvg("hair-coloring", "#8b3fa5", "Custom Balayage & Gloss")] },
      createdAt: "2026-12-04T15:00:00Z",
    },
    {
      id: "sb-color-tint",
      slug: "ammonia-free-full-hair-color-gloss",
      sku: "COL-010",
      title: "Ammonia-Free Full Hair Color & Gloss",
      description:
        "Rich jet black, espresso brown, burgundy, or copper all-over color with botanical oil conditioning for luminous shine and 100% grey coverage.",
      category: "hair-coloring",
      categoryLabel: "Hair Coloring",
      price: 3800,
      currency: "KES",
      durationMins: 105,
      durationLabel: "1h 45m",
      stylistLevel: "Senior Colorist",
      staffIds: ["staff-amina"],
      includesWash: true,
      homeServiceAvailable: false,
      aftercareNote: "Includes post-color pH sealing rinse.",
      badge: "",
      available: true,
      media: { images: [buildSalonArtSvg("hair-coloring", "#8b3fa5", "Ammonia-Free Color")] },
      createdAt: "2026-12-01T15:00:00Z",
    },
    {
      id: "sb-nails-biab",
      slug: "russian-manicure-biab-builder-gel",
      sku: "NAL-011",
      title: "Russian Manicure & BIAB Builder Gel Overlay",
      description:
        "Precision e-file cuticle refinement, apex-strengthening Builder In A Bottle overlay for natural nail growth, chip-free gel polish, and cuticle oil massage.",
      category: "nails-pedicure",
      categoryLabel: "Nails & Pedicure",
      price: 2500,
      compareAtPrice: 3000,
      currency: "KES",
      durationMins: 75,
      durationLabel: "1h 15m",
      stylistLevel: "Senior Nail Tech",
      staffIds: ["staff-faith"],
      includesWash: false,
      homeServiceAvailable: true,
      aftercareNote: "3–4 weeks chip-free wear; infill available.",
      badge: "Most Booked",
      available: true,
      media: { images: [buildSalonArtSvg("nails-pedicure", "#8b3fa5", "Russian BIAB Manicure")] },
      createdAt: "2026-12-03T16:00:00Z",
    },
    {
      id: "sb-nails-jelly-pedi",
      slug: "signature-jelly-spa-pedicure-callus-peel",
      sku: "NAL-012",
      title: "Signature Jelly Spa Pedicure & Callus Peel",
      description:
        "Warm aromatic jelly foot soak, gentle heel callus peel, sugar scrub, paraffin wax wrap, hot stone calf massage, and glossy gel polish finish.",
      category: "nails-pedicure",
      categoryLabel: "Nails & Pedicure",
      price: 2800,
      currency: "KES",
      durationMins: 80,
      durationLabel: "1h 20m",
      stylistLevel: "Nail & Spa Tech",
      staffIds: ["staff-faith"],
      includesWash: false,
      homeServiceAvailable: true,
      aftercareNote: "Choose Eucalyptus Mint or Rose Petal jelly soak.",
      badge: "Spa Treat",
      available: true,
      media: { images: [buildSalonArtSvg("nails-pedicure", "#8b3fa5", "Jelly Spa Pedicure")] },
      createdAt: "2026-12-02T16:00:00Z",
    },
    {
      id: "sb-treat-protein",
      slug: "intensive-keratin-biotin-steam-repair",
      sku: "TRT-013",
      title: "Intensive Keratin & Biotin Steam Repair",
      description:
        "Deep cortex-rebuilding protein & avocado steam treatment tailored for heat-fatigued, bleached, or natural 4C curls needing elasticity and zero breakage.",
      category: "salon-treatments",
      categoryLabel: "Salon Treatments",
      price: 2200,
      currency: "KES",
      durationMins: 60,
      durationLabel: "1 hr",
      stylistLevel: "Hair Therapist",
      staffIds: ["staff-amina", "staff-faith"],
      includesWash: true,
      homeServiceAvailable: false,
      aftercareNote: "Recommended every 4–6 weeks between protective styles.",
      badge: "",
      available: true,
      media: { images: [buildSalonArtSvg("salon-treatments", "#8b3fa5", "Keratin Steam Repair")] },
      createdAt: "2026-12-01T17:00:00Z",
    },
    {
      id: "sb-treat-facial",
      slug: "hydra-glow-deep-cleansing-facial",
      sku: "TRT-014",
      title: "Hydra-Glow Deep Cleansing & LED Facial",
      description:
        "Vortex pore cleanse, painless extractions, enzyme exfoliation, hydrating hyaluronic serum mask, neck massage, and calming LED light therapy.",
      category: "salon-treatments",
      categoryLabel: "Salon Treatments",
      price: 4000,
      compareAtPrice: 4800,
      currency: "KES",
      durationMins: 75,
      durationLabel: "1h 15m",
      stylistLevel: "Certified Aesthetician",
      staffIds: ["staff-faith"],
      includesWash: false,
      homeServiceAvailable: false,
      aftercareNote: "Apply SPF 50 daily following treatment.",
      badge: "Glow Pick",
      available: true,
      media: { images: [buildSalonArtSvg("salon-treatments", "#8b3fa5", "Hydra-Glow Facial")] },
      createdAt: "2026-12-04T17:00:00Z",
    },
  ];

  function inferSalonCategory(item, categoryName = "") {
    const attrCat = String(item?.attributes?.categoryKey || item?.metadata?.salon?.category || "").toLowerCase();
    if (SERVICE_CATEGORIES.some((c) => c.value === attrCat)) return attrCat;
    const text = `${item?.title || ""} ${categoryName} ${item?.description || ""}`.toLowerCase();
    if (/\b(fade|barber|kinyozi|shave|beard|lineup|taper|haircut)\b/.test(text)) return "kinyozi-barber";
    if (/\b(braid|knotless|cornrow|twist|loc|dreadlock|retwist)\b/.test(text)) return "braiding-locs";
    if (/\b(color|colour|dye|tint|balayage|highlight|bleach|ombre)\b/.test(text)) return "hair-coloring";
    if (/\b(nail|manicure|pedicure|biab|acrylic|gel polish|cuticle)\b/.test(text)) return "nails-pedicure";
    if (/\b(facial|protein|keratin|steam|detox|massage|spa|treatment)\b/.test(text)) return "salon-treatments";
    if (/\b(wig|frontal|lace|silk press|blowdry|wash|styling)\b/.test(text)) return "hair-styling";
    return "hair-styling";
  }

  function parseDurationMins(raw) {
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
    const str = String(raw || "").toLowerCase();
    const num = parseInt(str, 10);
    if (Number.isFinite(num) && num > 0) {
      if (str.includes("hr") || str.includes("hour")) return num * 60;
      return num;
    }
    return 60;
  }

  function buildStoreConfigFromTenant(tenant) {
    const s = tenant?.settings || {};
    const cfg = s.templateConfig || {};
    const primary = s.primaryColor || "#8b3fa5";
    const resolvedPalette = global.Store254RealEstateTheme?.resolveBrandPalette
      ? global.Store254RealEstateTheme.resolveBrandPalette(primary)
      : { primary, secondary: "#3b0764", accent: "#a855f7" };

    const staff = Array.isArray(cfg.staff) && cfg.staff.length
      ? cfg.staff.map((st) => ({
          ...st,
          avatarUrl: st.avatarUrl || buildStaffAvatarSvg(st.name, resolvedPalette.primary),
        }))
      : DEMO_STAFF.map((st) => ({
          ...st,
          avatarUrl: buildStaffAvatarSvg(st.name, resolvedPalette.primary),
        }));

    return {
      id: tenant?.id || "salon-studio",
      name: tenant?.name || "Zuri Crown Salon & Kinyozi",
      subdomain: tenant?.subdomain || "",
      tagline: s.tagline || "Precision Kinyozi Cuts, Luxury Braids, Hair Color, Nails & Treatments",
      description:
        s.description ||
        "Book barber fades, knotless braids, hair coloring, BIAB nails, and deep treatments with transparent KES pricing and instant slot selection.",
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
        hours: s.businessHours?.weekdays || "Mon–Sat: 8:30 AM – 8:00 PM",
      },
      timeSlots: TIME_SLOTS,
      templateConfig: {
        serviceCategories: Array.isArray(cfg.serviceCategories) && cfg.serviceCategories.length
          ? cfg.serviceCategories
          : DEMO_STORE_CONFIG.templateConfig.serviceCategories,
        bookingModes: Array.isArray(cfg.bookingModes) && cfg.bookingModes.length
          ? cfg.bookingModes
          : DEMO_STORE_CONFIG.templateConfig.bookingModes,
        walkInsWelcome: cfg.walkInsWelcome !== false,
        homeServiceAvailable: cfg.homeServiceAvailable !== false,
        homeServiceFeeKes: Number(cfg.homeServiceFeeKes ?? 600),
        leadTimeHours: Number(cfg.leadTimeHours ?? 2),
        staff,
        trustSignals: cfg.trustSignals || DEMO_STORE_CONFIG.templateConfig.trustSignals,
      },
    };
  }

  function mapStoreItemsToServices(rawItems, categories, storeConfig) {
    const catNameMap = new Map();
    for (const c of categories || []) {
      catNameMap.set(c.id, c.name);
      for (const ch of c.children || []) catNameMap.set(ch.id, ch.name);
    }
    const accent = storeConfig?.theme?.primary || "#8b3fa5";
    const staffPool = storeConfig?.templateConfig?.staff || DEMO_STAFF;

    return (rawItems || []).map((item) => {
      const attrs = item.attributes || {};
      const salonMeta = item.metadata?.salon || {};
      const svcCfg = item.metadata?.serviceConfig || {};
      const catName = catNameMap.get(item.categoryId) || item.categoryName || "";
      const category = inferSalonCategory(item, catName);
      const durationMins = parseDurationMins(salonMeta.durationMins ?? svcCfg.duration ?? attrs.duration);
      const matchingStaff = Array.isArray(salonMeta.staffIds) && salonMeta.staffIds.length
        ? salonMeta.staffIds
        : staffPool.filter((st) => (st.specialties || []).includes(category)).map((st) => st.id);
      const imgs = Array.isArray(item.images) && item.images.length
        ? item.images.filter(Boolean)
        : [buildSalonArtSvg(category, accent, item.title)];

      return {
        id: item.id,
        slug: item.slug || item.id,
        sku: item.sku || "",
        title: item.title,
        description: item.description || "Professional salon & grooming treatment tailored to you.",
        category,
        categoryLabel: getCategoryLabel(category),
        price: Number(item.basePrice || 0),
        compareAtPrice: item.compareAtPrice ? Number(item.compareAtPrice) : undefined,
        currency: "KES",
        durationMins,
        durationLabel: formatDuration(durationMins),
        stylistLevel: String(salonMeta.stylistLevel || attrs.stylistLevel || attrs.barberGrade || "Senior Specialist"),
        staffIds: matchingStaff,
        includesWash: Boolean(salonMeta.includesWash ?? attrs.includesWash),
        homeServiceAvailable: Boolean(salonMeta.homeServiceAvailable ?? svcCfg.deliveryMode === "FLEXIBLE"),
        aftercareNote: salonMeta.aftercareNote || item.metadata?.aftercare || "",
        badge: salonMeta.badge || attrs.badge || (item.compareAtPrice && item.compareAtPrice > item.basePrice ? "Offer" : ""),
        available: svcCfg.available !== false,
        media: { images: imgs },
        createdAt: item.createdAt || new Date().toISOString(),
        _rawItem: item,
      };
    });
  }

  global.Store254SalonData = {
    SERVICE_CATEGORIES,
    DURATION_PRESETS,
    TIME_SLOTS,
    DEMO_STAFF,
    DEMO_STORE_CONFIG,
    DEMO_SALON_SERVICES,
    getCategoryLabel,
    formatDuration,
    buildStaffAvatarSvg,
    buildSalonArtSvg,
    inferSalonCategory,
    buildStoreConfigFromTenant,
    mapStoreItemsToServices,
  };
})(typeof window !== "undefined" ? window : globalThis);
