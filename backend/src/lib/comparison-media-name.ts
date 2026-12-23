/** Retain the uploaded basename for authenticated editors, never the local path. */
export function comparisonOriginalName(value: unknown): string {
  if (typeof value !== "string") return "";
  const leaf = value.split(/[/\\]/).pop() ?? "";
  return Array.from(leaf.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ""))
    .slice(0, 200).join("");
}

/** Keep existing comparison-media validation and content-type-derived extensions. */
export function comparisonUploadName(originalName: string, id: string, extension: string): string {
  const stem = originalName.replace(/\.[^.]+$/, "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 72).replace(/-+$/, "");
  return ["comparison", stem, id].filter(Boolean).join("-") + "." + extension;
}
