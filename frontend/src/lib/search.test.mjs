import assert from "node:assert/strict";
import test from "node:test";
import { editDistance, highlight, searchCompanies, searchSectors, splitName } from "./search.ts";

const C = (symbol, name, sector, market_cap = 1) => ({ symbol, name, sector, market_cap });
const LIST = [
  C("MEBL", "Meezan Bank Limited", "COMMERCIAL BANKS", 900), C("BAHL", "Bank AL Habib Limited", "COMMERCIAL BANKS", 300), C("UBL", "United Bank Limited", "COMMERCIAL BANKS", 800),
  C("LUCK", "Lucky Cement Limited", "CEMENT", 600), C("LCI", "Lucky Core Industries Limited", "CHEMICAL", 100), C("HUBC", "Hub Power Company Limited", "POWER GENERATION & DISTRIBUTION", 250),
  C("KEL", "K-Electric Limited", "POWER GENERATION & DISTRIBUTION", 150), C("SYS", "Systems Limited", "TECHNOLOGY & COMMUNICATION", 200), C("OGDC", "Oil & Gas Development Company Limited", "OIL & GAS EXPLORATION COMPANIES", 1000),
  C("AAL", "Agro Allianz Limited SUSPENDED WINDING-UP", "TEXTILE SPINNING", 0), C("AGL", "Agritech Limited", "FERTILIZER", 20),
];
const find = (q) => searchCompanies(LIST, q).map((c) => c.symbol);

test("by symbol, in any case", () => {
  assert.equal(find("ubl")[0], "UBL");
  assert.equal(find("LU")[0], "LUCK");
});
test("by name, biggest company first", () => {
  assert.deepEqual(find("lucky"), ["LUCK", "LCI"]);
  assert.equal(find("meezan bank")[0], "MEBL");
  assert.equal(find("bank meezan")[0], "MEBL"); // any word order
  assert.equal(find("al-habib")[0], "BAHL");
  assert.equal(find("oil and gas")[0], "OGDC");
});
test("ignores spaces, hyphens and words like Ltd", () => {
  for (const q of ["k electric", "kelectric", "K-Electric Ltd"]) assert.equal(find(q)[0], "KEL");
});
test("nicknames and initials", () => {
  assert.equal(find("hubco")[0], "HUBC");
  assert.equal(find("ogdcl")[0], "OGDC");
});
test("typing mistakes, only when nothing matches", () => {
  for (const q of ["mezan", "meezna", "meezaan"]) assert.equal(find(q)[0], "MEBL");
  assert.deepEqual(find("sistems"), ["SYS"]);
  assert.deepEqual(find("zzzz"), []);
});
test("by industry", () => {
  assert.deepEqual(find("banks"), ["MEBL", "UBL", "BAHL"]);
  assert.deepEqual(searchSectors(LIST, "bank"), [{ sector: "COMMERCIAL BANKS", count: 3 }]);
  assert.equal(searchSectors(LIST, "software")[0].sector, "TECHNOLOGY & COMMUNICATION");
  assert.deepEqual(searchSectors(LIST, "x"), []);
  const inv = [...LIST, C("AAA", "Alpha", "INV. BANKS / INV. COS.", 9999), C("AAB", "Alpha B", "INV. BANKS / INV. COS."), C("AAC", "Alpha C", "INV. BANKS / INV. COS."), C("AAD", "Alpha D", "INV. BANKS / INV. COS.")];
  assert.equal(searchSectors(inv, "banks")[0].sector, "COMMERCIAL BANKS");
  assert.equal(searchCompanies(inv, "banks")[0].symbol, "MEBL");
});
test("suspended companies go last and are labelled", () => {
  assert.equal(find("ag")[0], "AGL");
  assert.deepEqual(splitName("Agro Allianz Limited SUSPENDED WINDING-UP"), { name: "Agro Allianz Limited", warning: "Suspended" });
});
test("odd input is harmless", () => {
  for (const q of ["", "  ", "(", "a.*", "\\", "اردو"]) { assert.ok(Array.isArray(find(q))); assert.equal(highlight("Lucky", q).map((p) => p.text).join(""), "Lucky"); }
});
test("highlight and distance", () => {
  assert.deepEqual(highlight("Lucky Cement", "cem"), [{ text: "Lucky ", hit: false }, { text: "Cem", hit: true }, { text: "ent", hit: false }]);
  assert.equal(editDistance("mezan", "meezan"), 1);
  assert.equal(editDistance("meezna", "meezan"), 1);
});
