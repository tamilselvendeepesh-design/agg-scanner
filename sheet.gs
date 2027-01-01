// Runs inside the Google Sheet (Extensions > Apps Script). The app calls it after each change.
// It never trusts the caller: it reads the job from Firebase with the caller's own login, so
// without a valid login Firebase refuses and nothing is written.
const TESTS = ["Water soluble chloride", "Humus", "Acid soluble sulphate", "EDX (DXRF)", "Total sulphur content",
  "Water soluble sulphate", "Loss on ignition", "Potential alkali (chemical method)", "Acid soluble content", "pH meter test"];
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
    if (all) for (let page = ""; page !== undefined;) {
      const list = ask(JOBS + "?pageSize=300&orderBy=added" + (page && "&pageToken=" + encodeURIComponent(page)));
      if (list.getResponseCode() !== 200) return reply(false);
      const body = JSON.parse(list.getContentText());
      (body.documents || []).forEach(write);
      page = body.nextPageToken;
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
    sheet.getRange(1, 1, 1, TESTS.length + 3).setValues([["Date", "Job number", "Job description", ...TESTS]]).setFontWeight("bold").setWrap(true);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// The row a job is on, or 0 if it is not in the sheet yet.
function rowOf(job) {
  return tab().getRange(1, 2, tab().getLastRow()).getValues().findIndex(r => r[0] === job) + 1;
}

function write(doc) {
  const job = doc.name.split("/").pop(), f = doc.fields;
  const list = name => ((f[name] && f[name].arrayValue.values) || []).map(v => v.stringValue);
  const tests = list("tests"), done = list("done");
  const row = [f.date.stringValue, job, f.desc ? f.desc.stringValue : "", ...TESTS.map(t => tests.includes(t) ? "✓" : "")];
  const green = ["", "", "", ...TESTS.map(t => tests.includes(t) && done.includes(t) ? "#34C759" : "")].map(c => c || null);
  tab().getRange(rowOf(job) || tab().getLastRow() + 1, 1, 1, row.length).setNumberFormat("@").setValues([row]).setBackgrounds([green])
    .setHorizontalAlignments([row.map((_, i) => i < 2 ? "left" : "center")]);
}
