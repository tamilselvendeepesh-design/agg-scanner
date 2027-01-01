// Run: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NAMES } from "./forms.js";

// Runs sheet.gs against a pretend Google Sheet and a pretend Firebase.
function open(docs) {
  const rows = [], colours = [];
  let size = 1000;
  const sheet = {
    getLastRow: () => rows.length, getMaxRows: () => size, insertRowsAfter: (_, n) => { size += n; }, setFrozenRows() {}, deleteRow: n => { rows.splice(n - 1, 1); colours.splice(n - 1, 1); },
    getRange: (r, c, n = 1, width = 1) => {
      if (r + n - 1 > size) throw new Error("outside the sheet");
      const range = { getValues: () => rows.slice(r - 1, r - 1 + n).map(x => x.slice(c - 1, c - 1 + width)), getBackgrounds: () => rows.slice(r - 1, r - 1 + n).map((x, i) => colours[r - 1 + i] ?? x.map(() => "#ffffff")),
        setValues: v => { assert.equal(v.length, n); v.forEach((x, i) => { rows[r - 1 + i] = x; }); return range; },
        setBackgrounds: v => { v.forEach((x, i) => { colours[r - 1 + i] = x; }); return range; } };
      for (const f of ["setFontWeight", "setWrap", "setNumberFormat", "setHorizontalAlignments"]) range[f] = () => range;
      return range;
    },
  };
  let made = false;
  const reply = (code, body) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(body) });
  const google = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => made ? sheet : null, insertSheet: () => { made = true; return sheet; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: text => ({ setMimeType: () => JSON.parse(text).ok }) },
    UrlFetchApp: { fetch: (url, { headers }) => {
      if (headers.Authorization !== "Bearer good") return reply(401, {});
      if (url.includes("?")) return reply(200, { documents: Object.values(docs) });
      const doc = docs[url.split("/").pop()];
      return doc ? reply(200, doc) : reply(404, {});
    } },
  };
  const { doPost, TESTS } = new Function(...Object.keys(google), readFileSync(new URL("sheet.gs", import.meta.url), "utf8") + "\nreturn { doPost, TESTS };")(...Object.values(google));
  return { rows, colours, TESTS, post: body => doPost({ postData: { contents: JSON.stringify(body) } }) };
}
const list = a => ({ arrayValue: a.length ? { values: a.map(stringValue => ({ stringValue })) } : {} });
const doc = (job, tests, done, results) => ({ name: `x/jobs/${job}`, fields: { by: { stringValue: "sam" }, date: { stringValue: "01/01/2027" }, desc: { stringValue: "S" }, tests: list(tests), done: list(done), ...(results && { results: { mapValue: { fields: Object.fromEntries(Object.entries(results).map(([k, stringValue]) => [k, { stringValue }])) } } }) } });

test("the Google Sheet follows the jobs", () => {
  const docs = { "T26-00001": doc("T26-00001", ["Humus"], []) }, s = open(docs);
  assert.deepEqual(s.TESTS, NAMES);
  assert.equal(s.post({ token: "bad", job: "T26-00001" }), false);
  assert.equal(s.post({ token: "good", job: "../x" }), false);
  assert.equal(s.rows.length, 0);
  assert.equal(s.post({ token: "good", job: "T26-00001" }), true);
  assert.deepEqual(s.rows[1].slice(0, 6), ["01/01/2027", "T26-00001", "S", "", "✓", ""]);
  assert.equal(s.colours[1][4], null);
  docs["T26-00001"] = doc("T26-00001", ["Humus", "EDX (DXRF)"], ["Humus"], { Humus: "0.010" });
  s.post({ token: "good", job: "T26-00001" });
  assert.deepEqual(s.rows[1].slice(3, 8), ["", "✓ 0.010", "", "✓", ""]);
  docs["T26-00001"] = { ...docs["T26-00001"], fields: { ...docs["T26-00001"].fields, results: { mapValue: {} } } };
  s.post({ token: "good", job: "T26-00001" });
  assert.equal(s.rows[1][4], "✓");
  assert.equal(s.rows[1][13], "sam");
  s.rows[0] = s.rows[0].slice(0, 13);  // a sheet made before "Scanned by"
  delete docs["T26-00001"].fields.by;  // a job saved before "Scanned by"
  docs["T26-00002"] = doc("T26-00002", [], []);
  s.post({ token: "good", job: "T26-00001", all: true });
  assert.equal(s.rows.length, 3);
  assert.deepEqual(s.rows.map(r => r[13]), ["Scanned by", "", "sam"]);
  assert.equal(s.colours[1][4], "#34C759");
  delete docs["T26-00001"];
  s.post({ token: "good", job: "T26-00001" });
  assert.deepEqual(s.rows.map(r => r[1]), ["Job number", "T26-00002"]);
  for (let i = 3; i < 2500; i++) { const job = `T26-${String(i).padStart(5, "0")}`; docs[job] = doc(job, ["Humus"], []); }
  assert.equal(s.post({ token: "good", job: "T26-00002", all: true }), true);
  assert.equal(s.rows.length, 2499);
  docs["T26-09999"] = doc("T26-09999", ["Humus"], ["Humus"]);
  s.post({ token: "good", job: "T26-09999" });
  assert.equal(s.rows[2499][1], "T26-09999");
  assert.equal(s.colours[2499][4], "#34C759");
});
