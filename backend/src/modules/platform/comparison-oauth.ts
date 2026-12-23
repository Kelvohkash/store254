import { AuthorizationError, OAuthAuthorizationServer, OAuthResourceServer, insufficientScope } from "@cloudflare/workers-oauth-provider";
import type { OAuthHelpers, OAuthResourceAuth } from "@cloudflare/workers-oauth-provider";
import { Hono } from "hono";
import type { AppEnv } from "../../types/context";
import { readPlatformAdminSession } from "./admin.routes";
import { comparisonMcpHandler, handleComparisonMcp } from "./comparison-mcp";

const origin = "https://store254.co.ke";
export const comparisonMcpPath = "/api/platform/mcp";
const resource = origin + comparisonMcpPath;
export const comparisonPublisherMcpPath = "/api/platform/publisher-mcp";
const publisherResource = origin + comparisonPublisherMcpPath;
const authorizePath = "/api/platform/agent-oauth/authorize";
const tokenPath = "/api/platform/agent-oauth/token";
const registrationPath = "/api/platform/agent-oauth/register";
const connectionsPath = "/api/platform/agent-oauth/connections";
const scope = "store254:comparisons:draft";
const publishScope = "store254:comparisons:publish";
const supportedScopes = [scope, publishScope, "offline_access"];
const validScopes = (requested: string[]) => requested.every((item) => supportedScopes.includes(item));
export const comparisonOAuthPaths = [
  comparisonMcpPath, comparisonPublisherMcpPath, authorizePath, tokenPath, registrationPath, connectionsPath,
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource" + comparisonMcpPath,
  "/.well-known/oauth-protected-resource" + comparisonPublisherMcpPath,
] as const;

type OAuthEnv = AppEnv["Bindings"] & { OAUTH_PROVIDER?: OAuthHelpers };
const rpc = new Hono<AppEnv>();
rpc.post(comparisonMcpPath, handleComparisonMcp);
const publisherRpc = new Hono<AppEnv>();
publisherRpc.post(comparisonMcpPath, comparisonMcpHandler(true));
publisherRpc.post(comparisonPublisherMcpPath, comparisonMcpHandler(true));

function escape(value: string): string {
  return value.replace(/[&<>"']/g, character => "&#" + character.charCodeAt(0) + ";");
}

function page(title: string, body: string, status = 200, headers = new Headers()): Response {
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  return new Response("<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>"
    + escape(title) + "</title><main><h1>" + escape(title) + "</h1>" + body + "</main></html>", { status, headers });
}

function sameOriginForm(request: Request): boolean {
  return request.headers.get("Origin") === origin &&
    (request.headers.get("Content-Type") || "").split(";")[0].trim() === "application/x-www-form-urlencoded";
}

async function handleConsent(request: Request, env: OAuthEnv): Promise<Response> {
  const url = new URL(request.url);
  const oauth = env.OAUTH_PROVIDER;
  if (!oauth) return new Response("Store254 agent authorization unavailable.", { status: 503 });

  if (!["GET", "POST"].includes(request.method))
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  if (request.method === "POST" && !sameOriginForm(request))
    return new Response("Invalid origin or form.", { status: 403 });

  const session = await readPlatformAdminSession(request, env);
  if (!session) {
    if (request.method === "POST") return page("Store254 sign-in expired", "<p>Sign in and start authorization again.</p>", 401);
    // The Super Admin cookie is SameSite=Strict. A same-origin continuation handles first
    // navigation from an MCP client without weakening the existing admin cookie.
    return page("Connect a Store254 agent",
      '<p>Sign in to Super Admin if needed, then return here and continue.</p>'
      + '<p><a href="/super-admin-login.html" target="_blank" rel="noopener noreferrer">Sign in to Super Admin</a></p>'
      + '<p><a href="' + escape(url.pathname + url.search) + '">Continue on Store254</a></p>');
  }

  try {
    if (url.pathname === connectionsPath) {
      if (request.method === "POST") {
        const grant = (await request.formData()).get("grant");
        if (typeof grant !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(grant))
          return page("Invalid connection", "<p>Reload the connections page and try again.</p>", 400);
        await oauth.revokeGrant(grant, session.id);
        return Response.redirect(origin + connectionsPath, 303);
      }
      const cursor = url.searchParams.get("cursor") || undefined;
      const grants = await oauth.listUserGrants(session.id, { limit: 25, cursor });
      const entries = grants.items.map(grant => {
        const name = typeof grant.metadata?.name === "string" ? grant.metadata.name : grant.clientId;
        const destination = typeof grant.metadata?.destination === "string" ? grant.metadata.destination : "unavailable";
        const permission = grant.metadata?.canPublish === true ? "Drafts, images and publishing" : "Drafts and price review";
        return '<li><strong>' + escape(name) + '</strong> &middot; ' + escape(destination)
          + ' &middot; ' + permission + '<form method="post" action="' + connectionsPath + '"><input type="hidden" name="grant" value="'
          + escape(grant.id) + '"><button type="submit">Revoke access</button></form></li>';
      }).join("");
      const next = grants.cursor
        ? '<p><a href="' + connectionsPath + '?cursor=' + encodeURIComponent(grants.cursor) + '">Next page</a></p>' : "";
      return page("Store254 agent connections", "<p>Publishing access is listed separately and can be revoked.</p>"
        + (entries ? "<ul>" + entries + "</ul>" : "<p>No agent connections yet.</p>") + next);
    }
    if (url.pathname !== authorizePath) return new Response(null, { status: 404 });

    if (request.method === "GET") {
      const auth = await oauth.parseAuthRequest(request);
      if (auth.codeChallengeMethod !== "S256" || !auth.codeChallenge)
        return page("Authorization could not start", "<p>This client must use PKCE with S256.</p>", 400);
      if (auth.resource === publisherResource && (!auth.scope.includes(scope) || !auth.scope.includes(publishScope)))
        return page("Publishing connection requires explicit publishing access", "<p>Start the publisher connection again and request both draft and publishing scopes.</p>", 400);
      if (!validScopes(auth.scope))
        return page("Authorization could not start", "<p>This client requested unsupported access.</p>", 400);
      const details = await oauth.describeConsent(auth);
      const wantsPublish = auth.scope.includes(publishScope);
      const consent = await oauth.beginConsent(auth);
      return page("Authorize a Store254 agent",
        "<p><strong>" + escape(details.clientName) + "</strong> requests access. "
        + (details.clientDomain ? "Verified client domain: <strong>" + escape(details.clientDomain) + "</strong>."
          : "The client name is self-reported.")
        + "</p><p>Access will be sent to <strong>" + escape(details.redirectHost) + "</strong>.</p>"
        + (details.redirectIsLoopback ? "<p>Continue only if you just started this connection in a local app.</p>" : "")
        + "<ul><li>Search comparison products and check submissions.</li><li>Create and update unpublished drafts.</li>"
        + "<li>Submit seller prices for manual review.</li></ul>"
        + (wantsPublish ? "<p><strong>Requested publishing access</strong>: attach approved manufacturer image links to drafts and put comparison products on the public Store254 website.</p>"
          : "<p>This connection cannot publish products or add images.</p>")
        + "<p>It cannot manage stores or change payments. Access can be renewed for up to 30 days or revoked in Super Admin.</p>"
        + '<form method="post" action="' + authorizePath + '"><input type="hidden" name="handle" value="'
        + escape(consent.handle) + '">'
        + (wantsPublish ? '<p><label><input type="checkbox" name="allowPublishing" value="yes"> I approve image and public publishing access for this agent.</label></p>' : "")
        + '<button name="decision" value="approve">' + (wantsPublish ? "Allow selected access" : "Allow draft and review access") + '</button> '
        + '<button name="decision" value="deny">Deny</button></form>', 200, consent.headers);
    }

    const form = await request.formData();
    const handle = form.get("handle");
    if (typeof handle !== "string" || !handle || handle.length > 512)
      return page("Invalid consent request", "<p>Start the connection again from your agent.</p>", 400);
    if (form.get("decision") === "deny") {
      const denied = await oauth.denyConsent(request, handle);
      return new Response(null, { status: 303, headers: denied.headers });
    }
    if (form.get("decision") !== "approve")
      return page("Invalid consent request", "<p>Start the connection again from your agent.</p>", 400);

    const approved = await oauth.approveConsent(request, handle);
    if (approved.request.resource === publisherResource && (!approved.request.scope.includes(scope) || !approved.request.scope.includes(publishScope)))
      return page("Invalid consent request", "<p>Request both draft and publishing access from the publisher connection.</p>", 400);
    if (!validScopes(approved.request.scope))
      return page("Invalid consent request", "<p>Start the connection again from your agent.</p>", 400);
    const canPublish = approved.request.scope.includes(publishScope);
    if (canPublish && form.get("allowPublishing") !== "yes")
      return page("Publishing access was not approved", "<p>Start authorization again and explicitly approve publishing if you want it enabled.</p>", 400);
    const details = await oauth.describeConsent(approved.request);
    const granted = [scope, ...(canPublish ? [publishScope] : []),
      ...(approved.request.scope.includes("offline_access") ? ["offline_access"] : [])];
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request, userId: session.id, scope: granted,
      props: { purpose: "comparison-agent" },
      metadata: { name: details.clientName, destination: details.redirectHost, canPublish },
    });
    approved.headers.set("Location", redirectTo);
    approved.headers.set("Cache-Control", "no-store");
    return new Response(null, { status: 303, headers: approved.headers });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      if (request.method === "GET" && error.redirectTo) return Response.redirect(error.redirectTo, 302);
      return page("Authorization could not continue", "<p>Start the connection again from your agent.</p>", 400);
    }
    throw error;
  }
}

const authorizationServer = new OAuthAuthorizationServer<OAuthEnv>({
  issuer: origin,
  resources: [resource, publisherResource],
  defaultResource: resource,
  legacyGrantResource: resource,
  authorizeEndpoint: authorizePath,
  tokenEndpoint: tokenPath,
  clientRegistrationEndpoint: registrationPath,
  clientIdMetadataDocumentEnabled: false,
  scopesSupported: supportedScopes,
  accessTokenTTL: 900,
  refreshTokenTTL: 30 * 24 * 60 * 60,
  cookiePrefix: "__Host-store254-agent-",
});

const validator = (env: OAuthEnv) => (audience: string, token: string) => authorizationServer.validateToken(audience, token, env);
function resourceServer(path: string, audience: string, publishingOnly: boolean) {
  const required = publishingOnly ? [scope, publishScope] : [scope];
  return new OAuthResourceServer<OAuthEnv>({
    resourceMetadata: { resource: audience, authorization_servers: [origin] },
    requiredScopes: required,
    validateToken: validator,
    handler: {
      fetch(request, env, ctx) {
        const auth = ctx.auth;
        if (!auth || auth.audience !== audience) return new Response(null, { status: 401 });
        if (required.some(s => !auth.scope.includes(s))) return insufficientScope(auth, required);
        if (new URL(request.url).pathname !== path) return new Response(null, { status: 404 });
        if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
        const requestOrigin = request.headers.get("Origin");
        if (requestOrigin && requestOrigin !== origin) return new Response(null, { status: 403 });
        if ((request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase() !== "application/json")
          return new Response(null, { status: 415 });
        const target = auth.scope.includes(publishScope) ? publisherRpc : rpc;
        return target.fetch(request, env, ctx);
      },
    },
  });
}
const draftServer = resourceServer(comparisonMcpPath, resource, false);
const publisherServer = resourceServer(comparisonPublisherMcpPath, publisherResource, true);

// One authorization server and two separately audience-bound resources. Existing
// draft grants continue using the original resource and cannot reach the publisher.
export const comparisonOAuth = {
  fetch(request: Request, env: OAuthEnv, ctx: ExecutionContext): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === authorizePath || path === connectionsPath)
      return handleConsent(request, { ...env, OAUTH_PROVIDER: authorizationServer.getOAuthApi(env) });
    if (path === comparisonPublisherMcpPath || path === "/.well-known/oauth-protected-resource" + comparisonPublisherMcpPath)
      return publisherServer.fetch(request, env, ctx);
    if (path === comparisonMcpPath || path === "/.well-known/oauth-protected-resource" + comparisonMcpPath)
      return draftServer.fetch(request, env, ctx);
    if (path === "/.well-known/oauth-protected-resource") {
      // Preserve the legacy root discovery document for existing research clients.
      const canonical = new URL("/.well-known/oauth-protected-resource" + comparisonMcpPath, request.url);
      return draftServer.fetch(new Request(canonical, request), env, ctx);
    }
    return authorizationServer.fetch(request, env, ctx);
  },
};



export function isComparisonOAuthOrigin(url: string): boolean {
  return new URL(url).origin === origin;
}
