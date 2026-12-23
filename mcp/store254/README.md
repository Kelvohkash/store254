# Store254 comparison MCP

The MCP endpoint is /api/platform/admin/mcp on the Store254 site. It uses the existing Super Admin session. The included local stdio connector lets MCP clients use the endpoint through the existing admin login.

## Connect a local MCP client

Install Node.js 20 or newer. Add this server to your MCP client's configuration, replacing the path with the absolute path to bridge.mjs.

~~~json
{
  "mcpServers": {
    "store254": {
      "command": "node",
      "args": ["C:\\path\\to\\store254\\mcp\\store254\\bridge.mjs"],
      "env": {
        "STORE254_URL": "https://store254.co.ke",
        "STORE254_ADMIN_USERNAME": "<your admin username>",
        "STORE254_ADMIN_PASSWORD": "<your admin password>"
      }
    }
  }
}
~~~

Use your client's private environment settings for the credentials. Do not share a configuration containing credentials. The connector keeps the resulting session in memory. If your client supports an authenticated HTTP session directly, use the MCP endpoint with your existing admin session.

## Use

Ask the agent to use the research_products prompt with the exact models and variants. The agent needs its own web browsing or retailer-feed access to research prices. Store254 does not fetch external listings on the agent's behalf.

Available tools are search_products, get_product, create_product_drafts, update_product_draft, submit_seller_prices and get_review_status. New products are always drafts. Prices submitted for a published product enter the existing review queue and require a contact email. Publishing, approval and photo uploads remain in Super Admin. Image fields are rejected.

For local development, set STORE254_URL to the local frontend origin and run the app in its local environment. The connector uses the same admin login flow.
