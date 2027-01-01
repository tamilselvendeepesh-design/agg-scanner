// Run: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NAMES } from "./forms.js";

// Runs sheet.gs against a pretend Google Sheet and a pretend Firebase.
function open(docs) {
  const rows = [], colours = [];
  const sheet = {
    getLastRow: () => rows.length, setFrozenRows() {}, deleteRow: n => { rows.splice(n - 1, 1); colours.splice(n - 1, 1); },
    getRange: (r, c, n = 1) => {
      const range = { getValues: () => rows.slice(r - 1, r - 1 + n).map(x => [x[c - 1]]), setValues: v => { rows[r - 1] = v[0]; return range; },
        setBackgrounds: v => { colours[r - 1] = v[0]; return range; } };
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
const doc = (job, tests, done) => ({ name: `x/jobs/${job}`, fields: { date: { stringValue: "01/01/2027" }, desc: { stringValue: "S" }, tests: list(tests), done: list(done) } });

test("the Google Sheet follows the jobs", () => {
  const docs = { "T26-00001": doc("T26-00001", ["Humus"], []) }, s = open(docs);
  assert.deepEqual(s.TESTS, NAMES);
  assert.equal(s.post({ token: "bad", job: "T26-00001" }), false);
  assert.equal(s.post({ token: "good", job: "../x" }), false);
  assert.equal(s.rows.length, 0);
  assert.equal(s.post({ token: "good", job: "T26-00001" }), true);
  assert.deepEqual(s.rows[1].slice(0, 6), ["01/01/2027", "T26-00001", "S", "", "✓", ""]);
  assert.equal(s.colours[1][4], null);
  docs["T26-00001"] = doc("T26-00001", ["Humus"], ["Humus"]);
  docs["T26-00002"] = doc("T26-00002", [], []);
  s.post({ token: "good", job: "T26-00001", all: true });
  assert.equal(s.rows.length, 3);
  assert.equal(s.colours[1][4], "#34C759");
  delete docs["T26-00001"];
  s.post({ token: "good", job: "T26-00001" });
  assert.deepEqual(s.rows.map(r => r[1]), ["Job number", "T26-00002"]);
});
