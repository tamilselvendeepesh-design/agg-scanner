// The ?v= numbers match index.html: raise them together, so a phone never mixes old and new files.
import { DESCS, NAMES, RESULTS, monthOf, parse, pick, toResult } from "./forms.js?v=2";
import { readPhoto, startReader } from "./reader.js";
import { enter, hero, pop, sweep, toTop } from "./motion.js";
import { openStore, preview } from "./store.js?v=2";

const $ = id => document.getElementById(id);
const say = (text, bad = false) => { $("status").textContent = text; $("status").className = bad ? "bad" : ""; };
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const today = () => new Date().toLocaleDateString("en-GB");
const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19z"/></svg>';
let jobs = [], store, justSaved;

function el(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// What to tell the person when Firebase refuses something.
function explain(err) {
  console.error(err);
  return {
    "auth/invalid-credential": "Wrong username or password.",
    "auth/invalid-email": "Wrong username or password.",
    "auth/too-many-requests": "Too many wrong tries. Wait a few minutes.",
    "auth/network-request-failed": "No internet connection.",
    "unavailable": "No internet connection. Nothing was saved.",
    "permission-denied": "This login can't open the jobs. Check the Firestore rules.",
  }[err.code] ?? "Something went wrong. Please try again.";
}

function showJobs(list) {
  jobs = list;
  const now = monthOf(today()), months = [...new Set([now, ...jobs.map(j => monthOf(j.date))])].sort().reverse();
  const chosen = months.includes($("month").value) ? $("month").value : now;
  $("month").replaceChildren(...months.map(m => el("option", { value: m, selected: m === chosen },
    new Date(`${m}-01T00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" }))));
  $("excel").hidden = !jobs.length;
  listJobs();
}

// Fills the table with the chosen month, or with what the search finds in any month.
function listJobs() {
  const search = $("search").value.trim(), shown = pick(jobs, $("month").value, search);
  $("month").disabled = Boolean(search);
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = search ? `No job matches “${search}”.` : jobs.length ? "No jobs in this month." : "No jobs yet. Scan a form to add the first one.";
  $("count").textContent = shown.length || "";
  $("scroll").hidden = $("hint").hidden = !shown.length;
  document.querySelector("thead").replaceChildren(el("tr", {},
    el("th", { scope: "col" }, "Date"), el("th", { scope: "col" }, "Job number"),
    el("th", { scope: "col" }, el("span", {}, "Job description")),
    ...NAMES.map(t => el("th", { scope: "col" }, el("span", {}, t))), el("th", { scope: "col" }, "Scanned by"), el("th", { ariaLabel: "Remove" })));
  document.querySelector("tbody").replaceChildren(...shown.map(j => el("tr", { id: j.job },
    el("td", {}, j.date), el("td", {}, editButton(j)), el("td", {}, j.desc ?? ""),
    ...NAMES.map(n => j.tests.includes(n) ? tickBox(j, n) : el("td")),
    el("td", { className: "by" }, j.by ?? ""),
    el("td", {}, el("button", { ariaLabel: `Remove ${j.job}`, onclick: () => remove(j.job) }, "×")))));
  showSaved();
}

function editButton(j) {
  const button = el("button", { className: "edit", innerHTML: PENCIL, ariaLabel: `Edit ${j.job}`, onclick: () => { review(j, true); say("Change the tests, then save."); toTop(); } });
  button.prepend(j.job);
  return button;
}

function tickBox(j, test) {
  const done = Boolean(j.done?.includes(test)), result = j.results?.[test] ?? "";
  const box = el("button", { innerHTML: TICK, ariaPressed: String(done), ariaLabel: `${test} done${result && `, result ${result}`}, ${j.job}`,
    onclick: async e => {
      if (RESULTS.includes(test)) return askResult(j.job, test, done, result);
      const button = e.currentTarget;
      button.disabled = true;
      try { await store.mark(j.job, test, !done); }
      catch (err) { button.disabled = false; say(explain(err), true); toTop(); }
    } });
  if (result) { box.className = "result"; box.append(result); }
  return el("td", { className: done ? "done" : "" }, box);
}

// Asks for the number when a test that has one is ticked.
let asked;
function askResult(job, test, done, result) {
  asked = { job, test };
  $("resultTest").textContent = test;
  $("resultJob").textContent = job;
  $("result").value = result;
  $("resultBad").textContent = "";
  $("undo").hidden = !done;
  $("ask").showModal();
  $("result").select();
}
async function saveResult(done, result) {
  const buttons = $("ask").querySelectorAll("button");
  buttons.forEach(b => { b.disabled = true; });
  try { await store.mark(asked.job, asked.test, done, result); $("ask").close(); }
  catch (err) { $("resultBad").textContent = explain(err); }  // stays open, so the number is not lost
  buttons.forEach(b => { b.disabled = false; });
}
$("ask").querySelector("form").onsubmit = e => {
  e.preventDefault();
  const result = toResult($("result").value);
  if (result === null) { $("resultBad").textContent = "Type a number, like 0.012."; return $("result").focus(); }
  saveResult(true, result);
};
$("undo").onclick = () => saveResult(false, "");
$("cancel").onclick = () => $("ask").close();
$("month").onchange = $("search").oninput = listJobs;

// Brings the job that was just approved into view and draws its ticks.
function showSaved() {
  const saved = justSaved && !$("saved").hidden && jobs.find(j => j.job === justSaved);
  if (saved && !document.getElementById(justSaved)) { $("search").value = ""; $("month").value = monthOf(saved.date); return listJobs(); }
  const row = justSaved && document.getElementById(justSaved);
  if (!row || $("saved").hidden) return;
  justSaved = undefined;
  row.scrollIntoView({ block: "center", inline: "nearest" });
  pop(row.querySelectorAll("svg"));
}

async function remove(job) {
  if (!confirm(`Remove ${job}? This can't be undone.`)) return;
  try { await store.remove(job); say(`Removed ${job}.`); } catch (err) { say(explain(err), true); }
}

function reviewing(on) {
  $("review").hidden = !on;
  $("pick").hidden = $("saved").hidden = on;
  $("reading").hidden = true;
  sweep(false);
  if (!on) {
    URL.revokeObjectURL($("photo").src);
    for (const id of ["photo", "shot"]) $(id).removeAttribute("src");
    $("review").querySelector("details").open = false;
  }
}

// Opens the form for a new scan, or to edit a job already in the table.
function review(form, editing = false) {
  $("job").value = form.job;
  $("job").readOnly = editing;
  $("descs").replaceChildren(...DESCS.map(([code, meaning]) => el("label", {},
    el("input", { type: "radio", name: "desc", value: code, checked: code === form.desc }), el("b", {}, code), meaning)));
  $("checks").replaceChildren(...NAMES.map(n => el("label", { className: "check" },
    el("input", { type: "checkbox", value: n, checked: form.tests.includes(n) }), n)));
  const warnings = form.warnings ?? [];
  $("warnings").replaceChildren(...warnings.map(w => el("li", {}, w)));
  $("warnings").hidden = !warnings.length;
  $("job").ariaInvalid = null;
  $("review").querySelector("details").hidden = editing;
  $("deny").textContent = editing ? "Cancel" : "Deny";
  $("approve").textContent = editing ? "Save" : "Approve";
  reviewing(true);
  enter("#review > label, #job, #descs, #checks");
}

for (const input of document.querySelectorAll("input[type=file]")) input.onchange = async () => {
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  $("photo").src = $("shot").src = URL.createObjectURL(file);
  $("pick").hidden = $("saved").hidden = true;
  $("reading").hidden = false;
  sweep(true);
  toTop();
  say("The first scan can take a little longer.");
  try {
    const form = parse(await readPhoto(file));
    review(form);
    say(form.tests.length ? "Check this against the photo." : "None of your tests were found on this form.");
  } catch (err) {
    console.error(err);
    reviewing(false);
    say("That photo could not be read. Please try again.", true);
  }
  toTop();
};

$("deny").onclick = () => { reviewing(false); say($("job").readOnly ? "Nothing was changed." : "Denied. Nothing was saved."); toTop(); };

$("review").onsubmit = async e => {
  e.preventDefault();
  const job = $("job").value.trim().toUpperCase();
  const tests = [...$("checks").querySelectorAll(":checked")].map(i => i.value);
  const desc = $("descs").querySelector(":checked")?.value ?? "";
  if (!/^T\d\d-\d{5}$/.test(job)) { $("job").ariaInvalid = "true"; say("The job number should look like T26-12345.", true); toTop(); return $("job").focus(); }
  $("approve").disabled = true;
  try {
    const updated = await store.save(job, today(), tests, desc);
    justSaved = job;
    reviewing(false);
    toTop();
    showSaved();
    say(`${updated ? "Updated" : "Saved"} ${job}.`);
  } catch (err) { say(explain(err), true); toTop(); }
  $("approve").disabled = false;
};

$("excel").onclick = async () => {
  const head = ["Date", "Job number", "Job description", ...NAMES, "Scanned by"].map(value => ({ value, fontWeight: "bold", wrap: true }));
  const rows = jobs.map(j => [{ value: j.date }, { value: j.job }, { value: j.desc ?? "", align: "center" },
    ...NAMES.map(n => j.tests.includes(n) ? { value: ["✓", j.results?.[n]].filter(Boolean).join(" "), align: "center", ...(j.done?.includes(n) && { backgroundColor: "#34C759" }) } : null), { value: j.by ?? "", align: "center" }]);
  try {
    await writeXlsxFile([head, ...rows], { columns: [{ width: 12 }, { width: 13 }, { width: 12 }, ...NAMES.map(() => ({ width: 16 })), { width: 14 }], stickyRowsCount: 1 })
      .toFile("AGG jobs.xlsx");
  } catch (err) { console.error(err); say("The Excel file could not be made. Please try again.", true); }
};

$("login").onsubmit = async e => {
  e.preventDefault();
  say("Logging in…");
  try { await store.login($("username").value, $("password").value); $("password").value = ""; say(""); }
  catch (err) { say(explain(err), true); }
};
$("logout").onclick = () => store.logout();

$("preview").hidden = !preview;
try {
  store = await openStore(loggedIn => {
    $("login").hidden = loggedIn;
    $("app").hidden = !loggedIn;
    $("logout").hidden = !loggedIn || preview;
    reviewing(false);
    if (!loggedIn) return enter("#login > *");
    hero();
    startReader().catch(console.error);  // load the reader early so the first scan is quicker
  }, showJobs, err => say(explain(err), true),
    () => say("Saved in the app. The Google Sheet will catch up after your next change.", true));
} catch (err) { say("Could not connect. Check your internet and reopen the app.", true); console.error(err); }
