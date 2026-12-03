(function (global) {
  "use strict";

  const FALLBACK_COLORS = [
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

  const COLOR_OPTIONS =
    (global.Store254Templates && global.Store254Templates.COLOR_OPTIONS) ||
    FALLBACK_COLORS;

  function normalizeHex(raw) {
    const val = String(raw || "").trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(val)) return val;
    if (/^#[0-9a-f]{3}$/.test(val)) {
      return `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}`;
    }
    return "#16805a";
  }

  function resolveBrandPalette(primaryHex) {
    const normalized = normalizeHex(primaryHex);
    const matched = COLOR_OPTIONS.find((opt) => opt.hex.toLowerCase() === normalized);
    if (matched) {
      return {
        primary: matched.hex,
        label: matched.label,
        secondary: matched.secondary,
        accent: matched.accent,
      };
    }
    return {
      primary: normalized,
      label: "Custom",
      secondary: "#0f172a",
      accent: normalized,
    };
  }

  function applyRealEstateBrandTheme(primaryHex, targetEl) {
    const root = targetEl || document.documentElement;
    const palette = resolveBrandPalette(primaryHex);

    root.style.setProperty("--brand-primary", palette.primary);
    root.style.setProperty("--brand-secondary", palette.secondary);
    root.style.setProperty("--brand-accent", palette.accent);
    root.style.setProperty(
      "--brand-primary-hover",
      `color-mix(in srgb, ${palette.primary} 84%, #000000)`
    );
    root.style.setProperty(
      "--brand-primary-soft",
      `color-mix(in srgb, ${palette.primary} 10%, #ffffff)`
    );
    root.style.setProperty(
      "--brand-primary-tint",
      `color-mix(in srgb, ${palette.primary} 18%, #ffffff)`
    );
    root.style.setProperty(
      "--brand-ink",
      `color-mix(in srgb, ${palette.primary} 14%, #0f172a)`
    );
    root.style.setProperty(
      "--brand-muted",
      `color-mix(in srgb, ${palette.primary} 10%, #475569)`
    );

    // Keep Store254 core tokens synchronized when running inside Store254 shell
    const docStyle = document.documentElement.style;
    docStyle.setProperty("--store-primary", palette.primary);
    docStyle.setProperty(
      "--store-primary-hover",
      `color-mix(in srgb, ${palette.primary} 82%, #000000)`
    );
    docStyle.setProperty(
      "--store-primary-subtle",
      `color-mix(in srgb, ${palette.primary} 12%, #ffffff)`
    );
    docStyle.setProperty("--store-green", palette.primary);

    return palette;
  }

  global.Store254RealEstateTheme = {
    COLOR_OPTIONS,
    normalizeHex,
    resolveBrandPalette,
    applyBrandTheme: applyRealEstateBrandTheme,
  };
})(typeof window !== "undefined" ? window : globalThis);
