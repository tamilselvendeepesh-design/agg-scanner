// Run: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { NAMES, RESULTS, parse, pick, toResult } from "./forms.js";

test("finds the job and only this department's tests", () => {
  const r = parse([["Job No: T26-00001", "Job Description: SAND (FINE AGGREGATE)", "3 ASO033 Drying Shrinkage", "4 ASO049 Potential Alkali Reactivity(Mortar-Bar Method)",
    "1 T00051 Watr Soluble Chloride", "2 WWW378 Acid Sulphate Content]", "7 T00119 Elemental Analysis [ + Loss on Ignition"]]);
  assert.deepEqual(r, { job: "T26-00001", desc: "S", warnings: [], tests: ["Water soluble chloride", "Acid soluble sulphate", "EDX (DXRF)", "Loss on ignition"] });
});
test("tells similar tests apart", () => {
  const only = line => parse([[line]]).tests;
  assert.deepEqual(only("Water-soluble Sulphate"), ["Water soluble sulphate"]);
  assert.deepEqual(only("Acid-soluble Content"), ["Acid soluble content"]);
  assert.deepEqual(only("Acid-soluble Chloride"), []);
  assert.deepEqual(only("Potential Alkali Reactivity (Chemical Method)"), ["Potential alkali (chemical method)"]);
  assert.deepEqual(only("Total Sulphur Content"), ["Total sulphur content"]);
  assert.deepEqual(only("pH Value"), ["pH meter test"]);
  assert.deepEqual(only("-Sulphate Oxide SO4"), []);
});
test("reads the job description", () => {
  const desc = (...readings) => parse(readings).desc;
  assert.equal(desc(["Job Description: 20MM (COARSE AGGREGATE), SUPPLIER: X", "Thank you", "[Fine Aggregates"]), "O");
  assert.equal(desc(["Job Description:", "Invoice Remarks: Fine Aggregate(M.S:"], ["Job Description:", "Fine Aggregate(Sand)"]), "MS");
  assert.equal(desc(["Job Description:", "Fine Aggregate(M.Sand) ; X"]), "MS");
  assert.equal(desc(["Job Description: NATURAL SAND (FINE AGGREGATE)"]), "NS");
  assert.equal(desc(["Job Description:", "Fine Aggregate(N.Sand)"]), "NS");
  assert.equal(desc(["Job Description:", "Thank you", "Package Price [Fine Aggregates"]), "");
});
test("lists one month, and searches every month", () => {
  const jobs = [{ job: "T26-81252", date: "30/12/2026" }, { job: "T26-76937", date: "01/01/2027" }];
  const found = (...a) => pick(jobs, ...a).map(j => j.job);
  assert.deepEqual(found("2027-01", ""), ["T26-76937"]);
  assert.deepEqual(found("2026-12", " "), ["T26-81252"]);
  assert.deepEqual(found("2027-01", "81252"), ["T26-81252"]);
  assert.deepEqual(found("2027-01", "t26 812"), ["T26-81252"]);
  assert.deepEqual(found("2027-01", "99999"), []);
});
test("checks a typed result", () => {
  assert.ok(RESULTS.every(t => NAMES.includes(t)));
  assert.deepEqual(["0.010", " 0,05 ", "12", ""].map(toResult), ["0.010", "0.05", "12", ""]);
  assert.deepEqual(["abc", "1.2.3", "-1", ".", "1e5", "1234567"].map(toResult), Array(6).fill(null));
});
test("warns about unclear readings", () => {
  const w = (...readings) => parse(readings).warnings.join(" ");
  assert.match(w(["T26-00001 T00051"], ["T26-00007 T00051"]), /read two ways/);
  assert.match(w(["T26-00001 T09999"], ["T26-00001 T09999"]), /T09999 is new/);
  assert.equal(w(["T26-00001 T00938", "Job Description: sand"], ["T26-00001 T00939"]), "");
  assert.match(w(["blur"]), /job number.*test table/);
});
