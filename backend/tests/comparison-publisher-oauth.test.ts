import { describe, expect, it } from "vitest";
import { sign } from "hono/jwt";
import { comparisonOAuth } from "../src/modules/platform/comparison-oauth";

const origin = "https://store254.co.ke";
const draft = origin+"/api/platform/mcp";
const publisher = origin+"/api/platform/publisher-mcp";
const scope = "store254:comparisons:draft";
const publish = "store254:comparisons:publish";
const authorize = origin+"/api/platform/agent-oauth/authorize";
const tokenEndpoint = origin+"/api/platform/agent-oauth/token";
const redirectUri = "https://client.example/oauth/callback";
const secret = "fixture-only-publisher-test-secret-123456789";
const b64url = (value: Uint8Array) => btoa(String.fromCharCode(...value)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
function setup() {
  const memory = new Map<string,{value:string;metadata?:unknown}>();
  const value = (key:string, options?:string|{type?:string}) => {
    const raw=memory.get(key)?.value??null;
    return raw !== null && (options==="json" || (typeof options==="object" && options?.type==="json"))?JSON.parse(raw):raw;
  };
  const kv = {
    async get(key:string, options?:string|{type?:string}) {return value(key,options)},
    async getWithMetadata(key:string, options?:string|{type?:string}) {return {value:value(key,options),metadata:memory.get(key)?.metadata??null}},
    async put(key:string, raw:string, options?:{metadata?:unknown}) {memory.set(key,{value:raw,metadata:options?.metadata})},
    async delete(key:string){memory.delete(key)},
    async list(options?:{prefix?:string}){return {list_complete:true,keys:[...memory].filter(([key])=>key.startsWith(options?.prefix??"")).map(([name,r])=>({name,metadata:r.metadata}))}}
  } as unknown as KVNamespace;
  const env={OAUTH_KV:kv,PLATFORM_ADMIN_JWT_SECRET:secret,DB:{} as D1Database};
  const ctx={waitUntil(p:Promise<unknown>){void p.catch(()=>undefined)},passThroughOnException(){}};
  const send=(url:string,init?:RequestInit)=>comparisonOAuth.fetch(new Request(url,init),env as never,ctx as unknown as ExecutionContext);
  const form=(params:Record<string,string>,cookie?:string)=>({method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Origin:origin,...(cookie?{Cookie:cookie}:{})},body:new URLSearchParams(params)});
  const list=(url:string,token?:string)=>send(url,{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list"})});
  return {send,form,list};
}

describe("Dedicated Store254 publisher resource",()=>{
  it("advertises only the required scopes for each resource and rejects a draft token at the publisher",async()=>{
    const {send,form,list}=setup();
    const unauth = await list(publisher);
    expect(unauth.status).toBe(401);
    const challenge = unauth.headers.get("WWW-Authenticate");
    expect(challenge).toContain(publish);
    expect(challenge).toContain("/.well-known/oauth-protected-resource/api/platform/publisher-mcp");
    const metadata=await (await send(origin+"/.well-known/oauth-protected-resource/api/platform/publisher-mcp")).json();
    expect(metadata).toMatchObject({resource:publisher,authorization_servers:[origin],scopes_supported:[scope,publish]});
    const oldMetadata=await (await send(origin+"/.well-known/oauth-protected-resource/api/platform/mcp")).json();
    expect(oldMetadata).toMatchObject({resource:draft,scopes_supported:[scope]});
    expect(await (await send(origin+"/.well-known/oauth-protected-resource")).json()).toMatchObject({resource:draft});
    const register=await send(origin+"/api/platform/agent-oauth/register",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({client_name:"Publisher test",redirect_uris:[redirectUri],token_endpoint_auth_method:"none",grant_types:["authorization_code","refresh_token"],response_types:["code"]})});
    expect(register.status).toBe(201);
    const {client_id}=await register.json() as {client_id:string};
    const verifier="publisher-fixture-verifier-123456789012345678901234567";
    const code_challenge=b64url(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))));
    const cookie="__Host-store254_admin_session="+await sign({sub:"super-admin",role:"SUPER_ADMIN",iss:"store254-platform",aud:"store254-platform-admin",iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+300},secret,"HS256");
    async function consent(resource:string,scopes:string) {
      const q=new URLSearchParams({client_id,redirect_uri:redirectUri,response_type:"code",scope:scopes,state:"fixture",resource,code_challenge,code_challenge_method:"S256"});
      return send(authorize+"?"+q,{headers:{Cookie:cookie}});
    }
    expect((await consent(publisher,scope)).status).toBe(400);
    async function exchange(resource:string,scopes:string,approvePublish:boolean) {
      const page=await consent(resource,scopes);
      expect(page.status).toBe(200);
      const html=await page.text();
      if (resource===publisher) expect(html).toContain('name="allowPublishing"');
      const handle=html.match(/name="handle" value="([^"]+)"/)?.[1]!;
      const bound=page.headers.getSetCookie().map(v=>v.split(";")[0]).join("; ");
      const approved=await send(authorize,form({handle,decision:"approve",...(approvePublish?{allowPublishing:"yes"}:{})},cookie+"; "+bound));
      if(resource===publisher&&!approvePublish) {expect(approved.status).toBe(400);return null}
      expect(approved.status).toBe(303);
      const code=new URL(approved.headers.get("Location")!).searchParams.get("code")!;
      const res=await send(tokenEndpoint,form({client_id,grant_type:"authorization_code",redirect_uri:redirectUri,resource,code_verifier:verifier,code}));
      expect(res.status).toBe(200);
      return await res.json() as {access_token:string;refresh_token:string};
    }
    const draftToken=await exchange(draft,scope+" offline_access",false);
    expect((await list(publisher,draftToken!.access_token)).status).toBe(401);
    const draftList=await (await list(draft,draftToken!.access_token)).json() as any;
    expect(draftList.result.tools.some((t:any)=>t.name==="publish_comparison_product")).toBe(false);
    expect(await exchange(publisher,scope+" "+publish,false)).toBeNull();
    const pub=await exchange(publisher,scope+" "+publish+" offline_access",true);
    expect((await list(draft,pub!.access_token)).status).toBe(401);
    const pubList=await (await list(publisher,pub!.access_token)).json() as any;
    expect(pubList.result.tools.some((t:any)=>t.name==="publish_comparison_product")).toBe(true);
    // Refresh action cannot move an original draft grant to the publisher resource.
    const denied=await send(tokenEndpoint,form({client_id,grant_type:"refresh_token",refresh_token:draftToken!.refresh_token,resource:publisher}));
    expect(denied.status).toBe(400);
  });
});
