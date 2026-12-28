import type { Context } from "hono";
import type { AppEnv } from "../types/context";
import { AppError } from "./error-handler";

export function assertAllowedPlatformOrigin(c: Context<AppEnv>): void {
  const originHeader = c.req.header("origin") || c.req.header("referer");
  if (!originHeader) {
    if (c.req.header("sec-fetch-site") === "same-origin") {
      return;
    }
    throw new AppError("Origin is required for platform mutations.", 403, "FORBIDDEN_ORIGIN");
  }

  try {
    const parsed = new URL(originHeader);
    const primaryDomain = (c.env?.PRIMARY_DOMAIN || "store254.co.ke").toLowerCase();
    const isDev = c.env?.ENVIRONMENT === "development";
    const hostname = parsed.hostname.toLowerCase();

    if (
      isDev &&
      (hostname === "localhost" ||
        hostname === "127.0.0.1" ||
        hostname.endsWith(".localhost"))
    ) {
      return;
    }

    const isAllowed =
      parsed.protocol === "https:" &&
      (hostname === primaryDomain || hostname === `www.${primaryDomain}`);

    if (!isAllowed) {
      throw new AppError("Origin is not authorized for platform requests.", 403, "FORBIDDEN_ORIGIN");
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("Invalid request origin.", 403, "FORBIDDEN_ORIGIN");
  }
}
