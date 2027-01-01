/** @OnlyCurrentDoc */
// Runs inside the Google Sheet (Extensions > Apps Script). The app calls it after each change.
// It never trusts the caller: it reads the job from Firebase with the caller's own login, so
// without a valid login Firebase refuses and nothing is written.
const TESTS = ["Water soluble chloride", "Humus", "Acid soluble sulphate", "EDX (DXRF)", "Total sulphur content",
  "Water soluble sulphate", "Loss on ignition", "Potential alkali (chemical method)", "Acid soluble content", "pH meter test"];
const HEAD = ["Date", "Job number", "Job description", ...TESTS, "Scanned by"];
const JOBS = "https://firestore.googleapis.com/v1/projects/agg-scanner/databases/(default)/documents/jobs";

function doPost(e) {
  const reply = ok => ContentService.createTextOutput(JSON.stringify({ ok })).setMimeType(ContentService.MimeType.JSON);
  const { token, job, all } = JSON.parse(e.postData.contents);
  if (typeof token !== "string" || !/^T\d\d-\d{5}$/.test(job)) return reply(false);
  const ask = url => UrlFetchApp.fetch(url, { headers: { Authorization: "Bearer " + token }, muteHttpExceptions: true });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const one = ask(JOBS + "/" + job), code = one.getResponseCode();
    if (code !== 200 && code !== 404) return reply(false);
    if (all) {
      const docs = [];
      for (let page = ""; page !== undefined;) {
        const list = ask(JOBS + "?pageSize=300&orderBy=added" + (page && "&pageToken=" + encodeURIComponent(page)));
        if (list.getResponseCode() !== 200) return reply(false);
        const body = JSON.parse(list.getContentText());
        docs.push(...(body.documents || []));
        page = body.nextPageToken;
      }
      writeAll(docs);
    }
    if (code === 200) write(JSON.parse(one.getContentText()));
    else { const row = rowOf(job); if (row) tab().deleteRow(row); }
    return reply(true);
  } finally { lock.releaseLock(); }
}

function tab() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName("Jobs");
  if (!sheet) {
    sheet = book.insertSheet("Jobs", 0);
    sheet.setFrozenRows(1);
  }
  // Also adds a new column's heading to a sheet made before that column existed.
  if (sheet.getRange(1, HEAD.length).getValues().flat()[0] !== HEAD[HEAD.length - 1])
    sheet.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight("bold").setWrap(true);
  return sheet;
}

// The row a job is on, or 0 if it is not in the sheet yet.
function rowOf(job) {
  return tab().getRange(1, 2, tab().getLastRow()).getValues().findIndex(r => r[0] === job) + 1;
}

// One job as the sheet shows it: a tick for each test, with its result if it has one, on green once it is done.
function toRow(doc) {
  const job = doc.name.split("/").pop(), f = doc.fields;
  const list = name => ((f[name] && f[name].arrayValue.values) || []).map(v => v.stringValue);
  const tests = list("tests"), done = list("done"), results = (f.results && f.results.mapValue.fields) || {};
  return {
    job,
    values: [f.date.stringValue, job, f.desc ? f.desc.stringValue : "", ...TESTS.map(t => !tests.includes(t) ? "" : results[t] ? "✓ " + results[t].stringValue : "✓"), f.by ? f.by.stringValue : ""],
    colours: [null, null, null, ...TESTS.map(t => tests.includes(t) && done.includes(t) ? "#34C759" : null), null],
  };
}

function put(first, values, colours) {
  const sheet = tab(), last = first + values.length - 1, size = sheet.getMaxRows();
  if (last > size) sheet.insertRowsAfter(size, last - size + 500);  // a new tab only has 1000 rows
  sheet.getRange(first, 1, values.length, values[0].length).setNumberFormat("@").setValues(values).setBackgrounds(colours)
    .setHorizontalAlignments(values.map(row => row.map((_, i) => i < 2 ? "left" : "center")));
}

function write(doc) {
  const { job, values, colours } = toRow(doc);
  put(rowOf(job) || tab().getLastRow() + 1, [values], [colours]);
}

// Every job in one go, because writing thousands of rows one by one is too slow.
function writeAll(docs) {
  if (!docs.length) return;
  const range = tab().getRange(1, 1, tab().getLastRow(), HEAD.length);
  const values = range.getValues(), colours = range.getBackgrounds(), rows = new Map(values.map((r, i) => [r[1], i]));
  for (const row of docs.map(toRow)) {
    if (!rows.has(row.job)) rows.set(row.job, values.length);
    values[rows.get(row.job)] = row.values;
    colours[rows.get(row.job)] = row.colours;
  }
  put(1, values, colours);
}
