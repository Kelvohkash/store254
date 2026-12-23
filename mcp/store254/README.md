# Store254 comparison MCP

Use the remote endpoint https://store254.co.ke/api/platform/mcp with OAuth.
It grants only comparison draft and price-review access, never Store254
administration. Drafts are not public. Price submissions go to Super Admin
for review. Publishing, approving prices and uploading photos are manual.

## Connect an agent

1. In your MCP client, add a remote Streamable HTTP server with the endpoint
   above and choose OAuth. In ChatGPT web, an eligible workspace owner or
   admin can use Plugins > Add custom MCP server.
2. When Store254 opens, sign in to Super Admin if needed and use the Continue
   on Store254 link. Verify the client's name and destination, then approve the
   specific draft/review access. Do not share an admin password with an agent.
3. Check that the client lists the Store254 tools before asking it to submit.
   To revoke a client, use Manage agent connections in Super Admin.

For Codex, a compatible setup is:

    codex mcp add store254 --url https://store254.co.ke/api/platform/mcp
    codex mcp login store254

## What agents can do

- Search existing comparison products and retrieve product details.
- Create or update unpublished comparison product drafts.
- Submit seller prices for an existing published item and check review status.
- Use the research_products prompt to gather verified retailer URLs, KES
  prices, condition, delivery and location. Store254 does not browse on behalf
  of the client, and no tool accepts images.

The old local stdio bridge and /api/platform/admin/mcp remain available for
trusted legacy installations. Prefer the remote OAuth endpoint for new clients.
The legacy connector requires full Super Admin credentials; do not give those
credentials to third-party or hosted agents.

The backend uses a dedicated OAUTH_KV binding for OAuth registrations and
grants. OAuth tokens are scoped to the remote MCP resource, expire, and can be
revoked independently of the Super Admin session.

### Seller matching and editorial skills

- `skills/store254-find-seller-offers`: append verified offers to an exact existing draft, or submit prices for review on published comparisons. Existing offers are retained.
- `skills/store254-manufacturer-images-and-publishing`: append up to five verified, permitted manufacturer links to a draft, and publish an explicitly authorized product by ID.

Existing agent connections keep their draft permissions. Image linking and publishing require a fresh OAuth grant requesting both `store254:comparisons:draft` and `store254:comparisons:publish` and explicit publisher consent in Store254. Rescan the connected tools after authorization. Neither installing a skill nor enabling publishing changes any catalog records.
