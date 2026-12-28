import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../../types/context";
import { rateLimiter } from "../../security/rate-limiter";
import { AppError } from "../../security/error-handler";
import { assertAllowedPlatformOrigin } from "../../security/platform-origin";

const router = new Hono<AppEnv>();
const admin = new Hono<AppEnv>();
const PAGE_SIZE = 20;
const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const inputSchema = z.object({
  name: z.string().trim().min(2).max(60).regex(/^[^<>@\r\n]+$/),
  email: z.string().trim().email().max(254).transform(s => s.toLowerCase()),
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().min(10).max(1000),
}).strict();
const decisionSchema = z.object({ decision: z.enum(["APPROVE","REJECT"]) }).strict();
function db(c:Context<AppEnv>) {
  if (!c.env?.DB) throw new AppError("Database binding not initialized.",500);
  c.header("Cache-Control","no-store");
  return c.env.DB;
}
function productId(c: Context<AppEnv>) {
  const id = idSchema.safeParse(c.req.param("productId"));
  if (!id.success) throw new AppError("Product not found.",404);
  return id.data;
}
async function requirePublished(database:D1Database,id:string) {
  if (!(await database.prepare("SELECT id FROM comparison_products WHERE id=? AND status='PUBLISHED'").bind(id).all()).results.length)
    throw new AppError("Product not found.",404);
}
function offset(c:Context<AppEnv>) {
  const value = Number(c.req.query("page") ?? 1);
  if (!Number.isInteger(value) || value < 1 || value > 1000) throw new AppError("Invalid page.",400);
  return (value - 1) * PAGE_SIZE;
}
async function reviewerKey(email:string,secret:string,productId:string) {
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const hash = await crypto.subtle.sign("HMAC",key,new TextEncoder().encode("store254-review:"+productId+":"+email));
  return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
router.get("/:productId", rateLimiter({max:60}), async c=>{
  const database=db(c), id=productId(c), skip=offset(c);
  await requirePublished(database,id);
  const stats=await database.prepare("SELECT COUNT(*) AS count, AVG(rating) AS average FROM comparison_reviews WHERE product_id=? AND status='APPROVED'").bind(id).all<{count:number;average:number|null}>();
  const reviews=await database.prepare("SELECT id,display_name AS name,rating,body,created_at AS createdAt FROM comparison_reviews WHERE product_id=? AND status='APPROVED' ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?").bind(id,PAGE_SIZE+1,skip).all();
  const count=stats.results[0]?.count??0,average=stats.results[0]?.average??null;
  return c.json({success:true,data:{count,average,reviews:reviews.results.slice(0,PAGE_SIZE),hasMore:reviews.results.length>PAGE_SIZE}});
});
router.post("/:productId",
  bodyLimit({maxSize:8192}),
  rateLimiter({max:5,windowMs:60000,binding:"AUTH_STRICT_RATE_LIMITER",accountKeyFields:["email"]}),
  zValidator("json",inputSchema),
  async c=>{
    assertAllowedPlatformOrigin(c);
    const database=db(c),id=productId(c);
    await requirePublished(database,id);
    const { name,email,rating,body }=c.req.valid("json");
    if(!c.env.JWT_SECRET) throw new AppError("Review submissions are temporarily unavailable.",503);
    const key=await reviewerKey(email,c.env.JWT_SECRET,id);
    // Idempotent per email/product; duplicate responses reveal no existing review or status.
    const result=await database.prepare("INSERT INTO comparison_reviews(id,product_id,reviewer_key,display_name,rating,body,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(product_id,reviewer_key) DO NOTHING")
      .bind(crypto.randomUUID(),id,key,name,rating,body,Math.floor(Date.now()/1000)).run();
    return c.json({success:true,message:"Review received. It may appear after moderation."},result.meta.changes?201:200);
  });
admin.get("/",async c=>{
  const database=db(c),skip=offset(c);
  const status=z.enum(["PENDING","APPROVED","REJECTED"]).safeParse(c.req.query("status")||"PENDING");
  if(!status.success) throw new AppError("Invalid status.",400);
  const result=await database.prepare("SELECT r.id,r.product_id AS productId,p.title AS productTitle,p.status AS productStatus,r.display_name AS name,r.rating,r.body,r.status,r.created_at AS createdAt FROM comparison_reviews r JOIN comparison_products p ON p.id=r.product_id WHERE r.status=? ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?")
    .bind(status.data,PAGE_SIZE+1,skip).all();
  return c.json({success:true,data:{reviews:result.results.slice(0,PAGE_SIZE),hasMore:result.results.length>PAGE_SIZE}});
});
admin.post("/:reviewId/review",bodyLimit({maxSize:1024}),zValidator("json",decisionSchema),async c=>{
  assertAllowedPlatformOrigin(c);
  const database=db(c),id=idSchema.safeParse(c.req.param("reviewId"));
  if(!id.success) throw new AppError("Review not found.",404);
  const decision=c.req.valid("json").decision;
  // Pending moderation can approve/reject. Approved content can be removed.
  // Rejected content may not be re-approved without a new workflow.
  const status=decision==="APPROVE"?"APPROVED":"REJECTED";
  const result=await database.prepare("UPDATE comparison_reviews SET status=?,reviewed_at=? WHERE id=? AND (status='PENDING' OR (?='REJECTED' AND status='APPROVED')) AND (?='REJECTED' OR EXISTS(SELECT 1 FROM comparison_products p WHERE p.id=comparison_reviews.product_id AND p.status='PUBLISHED'))")
    .bind(status,Math.floor(Date.now()/1000),id.data,status,status).run();
  if(!result.meta.changes) throw new AppError("Review has already been moderated or the product is not published.",409);
  return c.json({success:true,data:{status}});
});
export { router as comparisonReviewsRouter,admin as adminComparisonReviewsRouter };
