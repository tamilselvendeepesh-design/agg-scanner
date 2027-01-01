// Run: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "./forms.js";

test("finds the job and only this department's tests", () => {
  const r = parse([["Job No: T26-00001", "3 ASO033 Drying Shrinkage", "4 ASO049 Potential Alkali Reactivity(Mortar-Bar Method)",
    "1 T00051 Watr Soluble Chloride", "2 WWW378 Acid Sulphate Content]", "7 T00119 Elemental Analysis [ + Loss on Ignition"]]);
  assert.deepEqual(r, { job: "T26-00001", warnings: [], tests: ["Water soluble chloride", "Acid soluble sulphate", "EDX (DXRF)", "Loss on ignition"] });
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
test("warns about unclear readings", () => {
  const w = (...readings) => parse(readings).warnings.join(" ");
  assert.match(w(["T26-00001 T00051"], ["T26-00007 T00051"]), /read two ways/);
  assert.match(w(["T26-00001 T09999"], ["T26-00001 T09999"]), /T09999 is new/);
  assert.equal(w(["T26-00001 T00938"], ["T26-00001 T00939"]), "");
  assert.match(w(["blur"]), /job number.*test table/);
});
