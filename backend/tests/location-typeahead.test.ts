import { describe, expect, it } from "vitest";
import backendApp from "../src/index";
import { getMappedWard, getWardByLocationId, normalizePlace, searchLocationSuggestions, wardCoverage } from "../src/modules/platform/location-search";
import { searchStaticTowns } from "../src/modules/platform/kenya-static-data";
describe("intelligent Kenyan location suggestions",()=>{
 it("suggests Murang'a from Mu with normalized punctuation and capitalization",()=>{
  const mu=searchLocationSuggestions("mu");
  expect(mu.find(x=>x.type==="COUNTY"&&x.countyId==="county-021")).toMatchObject({name:"Murang'a",type:"COUNTY"});
  expect(normalizePlace("Murang’a")).toBe(normalizePlace("MURANG'A"));
  expect(searchLocationSuggestions("muranga").find(x=>x.type==="COUNTY")?.id).toBe("county-021");
  expect(searchLocationSuggestions("murangx").find(x=>x.type==="COUNTY")?.id).toBe("county-021");
 });
 it("finds actual wards without treating them as centres; retains county and constituency context",()=>{
  expect(wardCoverage.wards).toBeGreaterThan(1400);expect(wardCoverage.mappedCentres).toBeGreaterThan(21000);
  const ward=searchLocationSuggestions("Kipevu").find(x=>x.type==="WARD");
  expect(ward).toMatchObject({name:"Kipevu",countyId:"county-001",countyName:"Mombasa",constituencyName:"Changamwe"});
  expect(getMappedWard(ward!.id)?.constituencyId).toBe(ward!.constituencyId);
  const kipevu=searchStaticTowns({countyId:"county-001",q:"Kipevu",limit:15}).find(t=>t.id==="loc-gn-191679")!;
  expect(kipevu).toBeDefined();
  expect(getWardByLocationId(kipevu.id)).toMatchObject({countyId:kipevu.countyId,constituencyId:kipevu.constituencyId});
  expect(getWardByLocationId("loc-osm-6346921339")).toBeUndefined(); // source conflict: Kenol is not assigned by guesswork
  expect(getWardByLocationId("unverified-centre")).toBeUndefined();
 });
 it("shows distinct identically named mapped locations with their ancestor context",()=>{
  const results=searchLocationSuggestions("Fixture Point",[
   {id:"a",name:"Fixture Point",type:"TOWN",countyId:"county-047",countyName:"Nairobi",constituencyId:"const-a",constituencyName:"Starehe"},
   {id:"b",name:"Fixture Point",type:"SHOPPING_CENTRE",countyId:"county-022",countyName:"Kiambu",constituencyId:"const-b",constituencyName:"Thika"},
  ]);
  expect(results.filter(x=>x.name==="Fixture Point")).toEqual(expect.arrayContaining([expect.objectContaining({id:"a",countyName:"Nairobi",constituencyName:"Starehe"}),expect.objectContaining({id:"b",countyName:"Kiambu",constituencyName:"Thika"})]));
 });
 it("provides a public API without a location sensor or live DB when using static suggestions",async()=>{
  const app=backendApp;
  const response=await app.request("https://store254.co.ke/api/platform/locations/search?q=mu",{}, {ENVIRONMENT:"development"} as never);expect(response.status).toBe(200);
  expect((await response.json() as any).results).toEqual(expect.arrayContaining([expect.objectContaining({id:"county-021",type:"COUNTY"})]));
  expect((await (await app.request("https://store254.co.ke/api/platform/locations/search?q=m",{}, {ENVIRONMENT:"development"} as never)).json() as any).results).toEqual([]);
 });
});