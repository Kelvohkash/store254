import type { Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../types/context";
import { createDb } from "../../db";
import { agentTools, callAgentTool } from "./comparison-agent.service";

const string = (maxLength: number, minLength = 1) => ({ type: "string", minLength, maxLength });
const object = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object", properties, required, additionalProperties: false,
});
const array = (items: unknown, maxItems: number) => ({ type: "array", items, minItems: 1, maxItems });
const offer = object({
  sellerName: string(120), price: { type: "integer", minimum: 1, maximum: 100000000 },
  originalPrice: { type: "integer", minimum: 1, maximum: 100000000, description: "Higher original price shown for this exact listing by the same seller. Omit unless verified." },
  originalPriceCheckedOn: { type: "string", format: "date", description: "Date both the current and original price were verified on the seller's page, YYYY-MM-DD." },
  offerType: { type: "string", enum: ["ONLINE", "PHYSICAL", "BOTH"] },
  coverage: { type: "string", enum: ["GLOBAL", "LOCAL"] },
  countyName: string(80), locationName: string(100), productUrl: string(2048),
  address: string(240), contactPhone: string(32),
  delivery: { type: "string", enum: ["YES", "NO", "UNSPECIFIED"] },
  condition: { type: "string", enum: ["NEW", "REFURBISHED", "USED", "UNSPECIFIED"] },
}, ["sellerName", "price", "offerType", "coverage", "productUrl"]);
const draft = object({ title: string(160, 2), description: string(3000), offers: array(offer, 30),
  brand: { ...string(80), description: "Verified manufacturer brand; provide with exact model." },
  model: { ...string(100), description: "Verified full manufacturer model code, including its suffix; not a family name." },
  variant: { ...string(120), description: "Verified distinguishing configuration such as storage, size, region, or revision. Do not guess." },
},
  ["title", "description", "offers"]);
const schemas: Record<string, unknown> = {
  search_products: object({ query: string(160), limit: { type: "integer", minimum: 1, maximum: 50 } }, ["query"]),
  get_product: object({ productId: string(64) }, ["productId"]),
  create_product_drafts: object({ products: array(draft, 20) }, ["products"]),
  update_product_draft: object({ productId: string(64), title: string(160, 2), description: string(3000) }, ["productId"]),
  submit_seller_prices: object({ productId: string(64), contactEmail: { type: "string", format: "email" },
    offers: array(offer, 30) }, ["productId", "contactEmail", "offers"]),
  get_review_status: object({ submissionId: string(64) }, ["submissionId"]),
  add_draft_seller_offers: object({ productId: string(64), offers: array(offer, 30) }, ["productId", "offers"]),
  add_draft_images: object({ productId: string(64), images: array(object({
    imageUrl: string(2048), manufacturerPage: string(2048), rightsUrl: string(2048),
    licenseBasis: { type: "string", enum: ["MANUFACTURER_REUSE_TERMS", "WRITTEN_PERMISSION", "OPEN_LICENSE"] },
  }, ["imageUrl", "manufacturerPage", "rightsUrl", "licenseBasis"]), 5) }, ["productId", "images"]),
  attach_icecat_gallery: object({ productId: string(64), brand: string(80), mpn: string(100, 2),
    confirmDisplayRights: { type: "boolean", const: true } }, ["productId", "brand", "mpn", "confirmDisplayRights"]),
  import_ailyons_catalog_drafts: object({products:array(object({model:string(41,2),manufacturerTitle:string(160,3),
    manufacturerPage:string(512),imageUrls:array(string(2048),5), stagedArchiveKey:string(128),confirmWrittenDisplayRights:{type:"boolean",const:true}},
    ["model","manufacturerTitle","manufacturerPage","imageUrls","confirmWrittenDisplayRights"]),5),confirmCreateDrafts:{type:"boolean",const:true}},["products","confirmCreateDrafts"]),
  apply_verified_catalog_batch: object({ products: array(object({
    productId: string(64), expectedTitle: string(160, 2), offers: array(offer, 10),
    icecat: object({ brand: string(80), mpn: string(100, 2), confirmDisplayRights: { type: "boolean", const: true } }, ["brand","mpn","confirmDisplayRights"]),
    ailyons: object({ model: string(41,3), manufacturerPage: string(512), imageUrls: array(string(2048), 5), stagedArchiveKey:string(128),
      confirmWrittenDisplayRights: { type: "boolean", const: true } }, ["model","manufacturerPage","imageUrls","confirmWrittenDisplayRights"]),
    manufacturerImages: array(object({ imageUrl:string(2048), manufacturerPage:string(2048), rightsUrl:string(2048),
      licenseBasis:{ type:"string", enum:["MANUFACTURER_REUSE_TERMS","WRITTEN_PERMISSION","OPEN_LICENSE"] } },["imageUrl","manufacturerPage","rightsUrl","licenseBasis"]),5),
    confirmPublish: { type: "boolean", const: true },
  }, ["productId","expectedTitle"]), 10) }, ["products"]),
  publish_comparison_product: object({ productId: string(64), confirmPublish: { type: "boolean", const: true } }, ["productId", "confirmPublish"]),
};
const toolPresentation: Record<string, { title: string; readOnlyHint: boolean; destructiveHint?: boolean }> = {
  search_products: { title: "Search comparison products", readOnlyHint: true },
  get_product: { title: "Get comparison product", readOnlyHint: true },
  create_product_drafts: { title: "Create product drafts", readOnlyHint: false },
  update_product_draft: { title: "Update product draft", readOnlyHint: false },
  submit_seller_prices: { title: "Submit seller prices for review", readOnlyHint: false },
  get_review_status: { title: "Check price review status", readOnlyHint: true },
  add_draft_seller_offers: { title: "Add seller offers to an existing draft", readOnlyHint: false },
  add_draft_images: { title: "Add approved manufacturer images to a draft", readOnlyHint: false },
  attach_icecat_gallery: { title: "Attach licensed staged Open Icecat photos", readOnlyHint: false, destructiveHint: true },
  import_ailyons_catalog_drafts: { title: "Import licensed exact Ailyons product drafts", readOnlyHint: false, destructiveHint: true },
  apply_verified_catalog_batch: { title: "Apply owner-authorized verified catalog batch", readOnlyHint: false, destructiveHint: true },
  publish_comparison_product: { title: "Publish one Store254 comparison", readOnlyHint: false, destructiveHint: true },
};
const requestSchema = z.object({
  jsonrpc: z.literal("2.0"), id: z.union([z.string(), z.number()]).optional(),
  method: z.string(), params: z.record(z.unknown()).optional(),
});
const researchPrompt = `Research the requested exact product models and variants using current public retailer listings or retailer feeds. Use Store254 search_products first to avoid duplicates. Record the displayed KES price, direct product URL, seller, condition, delivery and verified county/area when available. Record an original price and verification date only if that exact seller page displays a higher original price alongside the current sale price; never infer it from benchmarks or another seller. Mark unknown condition or delivery UNSPECIFIED. Never invent facts or include images or image URLs. Create one concise title and description per product. When verified, provide brand, full manufacturer model code, and exact variant; do not infer them from a retailer's generic title. If an existing product matches, add to that product rather than creating a new draft. Submit new products as drafts with create_product_drafts. Append verified missing offers to existing drafts with add_draft_seller_offers. For existing published products, use submit_seller_prices only with an approved contact email. Ask before submitting if the user has not requested submission. No images or publishing as part of this research workflow.`;

function rpcError(id: string | number | undefined, code: number, message: string) {
  return { jsonrpc: "2.0", ...(id === undefined ? {} : { id }), error: { code, message } };
}

const publisherTools = new Set(["add_draft_images", "attach_icecat_gallery", "publish_comparison_product", "apply_verified_catalog_batch", "import_ailyons_catalog_drafts"]);

export function comparisonMcpHandler(canPublish = false) {
  return (c: Context<AppEnv>) => handleRpc(c, canPublish);
}
export const handleComparisonMcp = comparisonMcpHandler();

async function handleRpc(c: Context<AppEnv>, canPublish: boolean): Promise<Response> {
  if (!c.env?.DB) return c.json(rpcError(undefined, -32603, "Database unavailable."), 503);
  let raw: unknown;
  try { raw = await c.req.json(); } catch { return c.json(rpcError(undefined, -32700, "Parse error."), 400); }
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return c.json(rpcError(undefined, -32600, "Invalid request."), 400);
  const { id, method, params = {} } = parsed.data;
  if (id === undefined) {
    if (method.startsWith("notifications/")) return new Response(null, { status: 202 });
    return c.json(rpcError(undefined, -32600, "Request ID required."), 400);
  }
  let result: unknown;
  switch (method) {
    case "initialize": {
      const supported = ["2025-11-25", "2025-06-18", "2025-03-26"];
      const version = String(params.protocolVersion || "");
      result = { protocolVersion: supported.includes(version) ? version : supported[0],
        capabilities: { tools: {}, prompts: {} }, serverInfo: { name: "store254-comparisons", version: "1.0.0" },
        instructions: "Research with your own browsing tools and check the exact model and existing sellers. Seller prices for live products are queued for review. Only a separate publishing connection can add explicitly reusable manufacturer images to drafts or publish a specifically authorized item." };
      break;
    }
    case "ping": result = {}; break;
    case "tools/list":
      result = { tools: agentTools.filter(tool => canPublish || !publisherTools.has(tool.name))
        .map(tool => ({ name: tool.name, title: toolPresentation[tool.name].title,
          description: tool.description, inputSchema: schemas[tool.name],
          annotations: { ...toolPresentation[tool.name] } })) };
      break;
    case "tools/call": {
      const name = String(params.name || "");
      if (!agentTools.some(tool => tool.name === name)) return c.json(rpcError(id, -32602, "Unknown tool."));
      if (publisherTools.has(name) && !canPublish)
        return c.json(rpcError(id, -32003, "This connection does not have Store254 publishing access."));
      try {
        const data = await callAgentTool(createDb(c.env.DB), name, params.arguments ?? {}, canPublish, c.env.MEDIA_BUCKET);
        result = { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
      } catch (error) {
        const message = error instanceof z.ZodError
          ? error.issues.map(issue => (issue.path.join(".") || "input") + ": " + issue.message).join("; ")
          : error instanceof Error && ["Product not found.", "Draft not found or product is no longer a draft.",
              "A published product is required for price review.", "Submission not found.",
              "The exact stored brand and manufacturer part number are required.", "Staged image storage is unavailable.",
              "No eligible Open Icecat gallery is staged for this exact model.", "A product can contain at most five images.", "The product images changed. Read the draft and retry.",
              "Only an unpublished draft with a public link and at least one seller offer can be published."].includes(error.message)
            ? error.message : "Could not complete the comparison operation.";
        result = { isError: true, content: [{ type: "text", text: message }] };
      }
      break;
    }
    case "prompts/list":
      result = { prompts: [{ name: "research_products", description: "Research Kenyan product prices for Store254.",
        arguments: [{ name: "products", description: "Product models and variants to research", required: true }] }] };
      break;
    case "prompts/get":
      if (params.name !== "research_products") return c.json(rpcError(id, -32602, "Unknown prompt."));
      const args = params.arguments as Record<string, unknown> | undefined;
      if (typeof args?.products !== "string" || !args.products.trim() || args.products.length > 4000)
        return c.json(rpcError(id, -32602, "Provide product names."));
      result = { description: "Store254 product research", messages: [{ role: "user",
        content: { type: "text", text: researchPrompt + "\nProducts: " + args.products } }] };
      break;
    default: return c.json(rpcError(id, -32601, "Method not found."));
  }
  return c.json({ jsonrpc: "2.0", id, result });
}
