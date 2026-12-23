import { createInterface } from "node:readline";

const base = (process.env.STORE254_URL || "https://store254.co.ke").replace(/\/+$/, "");
const username = process.env.STORE254_ADMIN_USERNAME;
const password = process.env.STORE254_ADMIN_PASSWORD;
const origin = new URL(base).origin;
let session = "";

async function login() {
  if (!username || !password) throw new Error("Set STORE254_ADMIN_USERNAME and STORE254_ADMIN_PASSWORD in the MCP client environment.");
  const response = await fetch(base + "/api/platform/admin/login", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ username, password }), signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("Store254 admin login failed (" + response.status + ").");
  const cookies = response.headers.getSetCookie();
  const cookie = cookies.find(value => value.startsWith("__Host-store254_admin_session="));
  if (!cookie) throw new Error("Store254 did not return an admin session.");
  session = cookie.split(";")[0];
}

async function send(message) {
  if (!session) await login();
  const request = () => fetch(base + "/api/platform/admin/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      Origin: origin, Cookie: session },
    body: JSON.stringify(message), signal: AbortSignal.timeout(90000),
  });
  let response = await request();
  if (response.status === 401) {
    await login();
    response = await request();
  }
  if (response.status === 202) return null;
  if (!response.ok) throw new Error("Store254 MCP request failed (" + response.status + ").");
  return await response.json();
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  let message;
  try {
    message = JSON.parse(line);
    const response = await send(message);
    if (response) process.stdout.write(JSON.stringify(response) + "\n");
  } catch (error) {
    if (message && Object.hasOwn(message, "id")) {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: message.id,
        error: { code: -32000, message: error.message || "Store254 connection failed." } }) + "\n");
    } else if (!message) {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null,
        error: { code: -32700, message: "Invalid JSON." } }) + "\n");
    }
  }
}
