import { describe, expect, it } from "vitest";
import { comparisonOriginalName, comparisonUploadName } from "../src/lib/comparison-media-name";

describe("comparison photo names", () => {
  const id = "345a5864-a32d-423e-a492-4466e09a5820";

  it("keeps the exact original basename for the editor and the detected format in the link", () => {
    const name = "LG 55UT8000 (Front).PNG";
    expect(comparisonOriginalName(name)).toBe(name);
    expect(comparisonUploadName(name, id, "webp")).toBe("comparison-lg-55ut8000-front-" + id + ".webp");
  });

  it("strips local paths and directional controls and makes safe bounded URL segments", () => {
    const name = comparisonOriginalName("C:\\photos\\Vue arrière \u202e(#2).jpeg");
    expect(name).toBe("Vue arrière (#2).jpeg");
    expect(comparisonUploadName(name, id, "jpg")).toBe("comparison-vue-arriere-2-" + id + ".jpg");
    expect(comparisonUploadName("a".repeat(500) + ".png", id, "png").length).toBeLessThan(130);
    expect(comparisonOriginalName("a".repeat(500))).toHaveLength(200);
  });

  it("retains the legacy URL shape when no readable name is available", () => {
    expect(comparisonUploadName(".png", id, "png")).toBe("comparison-" + id + ".png");
  });
});

it("round-trips the original name in admin without changing image bytes or reading off-site URLs", async () => {
  const { platformAdminRouter } = await import("../src/modules/platform/admin.routes");
  const { sign } = await import("hono/jwt");
  const { Hono } = await import("hono");
  const { AppError } = await import("../src/security/error-handler");
  const app = new Hono().route("/", platformAdminRouter);
  app.onError((error, c) => c.text("Rejected", error instanceof AppError && error.statusCode === 401 ? 401 : 500));
  const secret = "test-fixture-only-filename-integration-12345678";
  const now = Math.floor(Date.now() / 1000);
  const token = await sign({ sub: "super-admin", role: "SUPER_ADMIN", iss: "store254-platform",
    aud: "store254-platform-admin", iat: now, exp: now + 300 }, secret, "HS256");
  const saved = new Map<string, { bytes: ArrayBuffer; options: R2PutOptions }>();
  const readKeys: string[] = [];
  const env = {
    PLATFORM_ADMIN_JWT_SECRET: secret,
    SENSITIVE_RATE_LIMITER: { limit: async () => ({ success: true }) },
    MEDIA_BUCKET: {
      async put(key: string, bytes: ArrayBuffer, options: R2PutOptions) { saved.set(key, { bytes, options }); },
      async head(key: string) { readKeys.push(key); return saved.get(key)?.options ?? null; },
    },
  };
  const headers = { Origin: "https://store254.co.ke", Cookie: "__Host-store254_admin_session=" + token };
  const image = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const form = new FormData();
  form.append("file", new Blob([image], { type: "image/webp" }), "LG 55UT8000 (Front).PNG");
  const upload = await app.request("/comparisons/media", { method: "POST", body: form, headers }, env as never);
  expect(upload.status).toBe(201);
  const { data } = await upload.json() as { data: { url: string; key: string; originalName: string } };
  expect(data.url).toMatch(/^\/api\/media\/platform\/comparison-lg-55ut8000-front-[a-f0-9-]+\.webp$/);
  expect(data.originalName).toBe("LG 55UT8000 (Front).PNG");
  expect(new Uint8Array(saved.get(data.key)!.bytes)).toEqual(image);
  expect(saved.get(data.key)!.options.httpMetadata).toMatchObject({ contentType: "image/webp" });
  expect(saved.get(data.key)!.options.customMetadata).toEqual({ originalName: "LG 55UT8000 (Front).PNG" });
  const body = JSON.stringify({ urls: [data.url, data.url, "https://other.example/image.png"] });
  const lookup = await app.request("/comparisons/media/names", {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body,
  }, env as never);
  expect(lookup.status).toBe(200);
  expect(await lookup.json()).toEqual({ success: true, data: [{ url: data.url, name: data.originalName }] });
  expect(readKeys).toEqual([data.key]);
  const unauthorized = await app.request("/comparisons/media/names", {
    method: "POST", headers: { Origin: headers.Origin, "Content-Type": "application/json" }, body,
  }, env as never);
  expect(unauthorized.status).toBe(401);
  expect(readKeys).toEqual([data.key]);
});
