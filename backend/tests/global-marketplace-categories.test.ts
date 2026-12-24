import { describe, expect, it } from "vitest";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { marketplaceCategoryCondition } from "../src/modules/platform/search.service";
describe("nationwide marketplace categories", () => {
  it("binds category terms using exact word boundaries before search candidates are limited", () => {
    const dialect = new SQLiteSyncDialect();
    const tv = dialect.sqlToQuery(marketplaceCategoryCondition("tvs")!);
    expect(tv.params).toContain("% tv %");
    expect(tv.params).toContain("% televisions %");
    const electronics = dialect.sqlToQuery(marketplaceCategoryCondition("electronics")!);
    expect(electronics.params).toContain("% woofer %");
    expect(electronics.params).toContain("% phone %");
    expect(electronics.params).toContain("% tv %");
    expect(electronics.params.length).toBeLessThan(75);
    const housing = dialect.sqlToQuery(marketplaceCategoryCondition("vacant-houses")!);
    expect(housing.params).toContain("% apartment %");
    expect(housing.params).not.toContain("% housing %");
    expect(housing.params.length).toBeLessThan(30);
    expect(dialect.sqlToQuery(marketplaceCategoryCondition("services")!).params).toContain("SERVICE");
    for (const id of ["home","appliances"]) {
      const params = dialect.sqlToQuery(marketplaceCategoryCondition(id)!).params;
      expect(params).toContain("% blender %");
      expect(params).toContain("% water dispenser %");
    }
    expect(marketplaceCategoryCondition("not-a-category")).toBeUndefined();
  });

});
