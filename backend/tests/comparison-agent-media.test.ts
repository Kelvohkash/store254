import { describe, expect, it } from "vitest";
import { draftImageSchema } from "../src/modules/platform/comparison-agent-media";

const approved = [
  "armcokenya.com", "ramtons.com", "von.co.ke", "mikaappliances.com",
  "vitron.ke", "vitronappliances.co.ke", "bosch-home.co.ke", "bosch-home.com",
  "beko.com", "kenwoodworld.com", "philips.co.ke",
];
function sample(domain: string, imageDomain = domain) {
  return {
    productId: "fixture",
    images: [{ imageUrl: `https://${imageDomain}/product-photo.webp`,
      manufacturerPage: `https://www.${domain}/product/model`,
      rightsUrl: `https://${domain}/terms`,
      licenseBasis: "WRITTEN_PERMISSION" }],
  };
}
describe("manufacturer image provenance", () => {
  it.each(approved)("recognizes official %s assets", domain => {
    expect(draftImageSchema.safeParse(sample(domain)).success).toBe(true);
  });
  it.each(["jumia.co.ke", "armcokenya.com.invalid.test", "armcokenya.com.example.org", "ramtons.com", "127.0.0.1"])(
    "rejects unrelated asset host %s", host => {
      expect(draftImageSchema.safeParse(sample("armcokenya.com", host)).success).toBe(false);
    },
  );
  it("still requires a license basis and a valid rights reference", () => {
    const invalid = sample("armcokenya.com");
    invalid.images[0].rightsUrl = "not-a-url";
    expect(draftImageSchema.safeParse(invalid).success).toBe(false);
    invalid.images[0].rightsUrl = "https://armcokenya.com/terms";
    invalid.images[0].licenseBasis = "NO_PERMISSION";
    expect(draftImageSchema.safeParse(invalid).success).toBe(false);
  });
});
