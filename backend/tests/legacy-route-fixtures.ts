import { Hono } from "hono";
import type { AppEnv } from "../src/types/context";
import { platformRouter } from "../src/modules/platform/platform.routes";
import { ordersRouter } from "../src/modules/orders/orders.routes";
import { tenantMiddleware } from "../src/middlewares/tenant.middleware";
import { globalErrorHandler } from "../src/security/error-handler";

/** Local-only fixtures for retained handler logic. The public Worker still retires all of these writes. */
export const legacyPlatformHandlerFixture = new Hono<AppEnv>();
legacyPlatformHandlerFixture.onError(globalErrorHandler);
legacyPlatformHandlerFixture.route("/api/platform", platformRouter);

export const legacyCheckoutHandlerFixture = new Hono<AppEnv>();
legacyCheckoutHandlerFixture.onError(globalErrorHandler);
legacyCheckoutHandlerFixture.use("/api/orders/*", tenantMiddleware({ required: true }));
legacyCheckoutHandlerFixture.route("/api/orders", ordersRouter);
