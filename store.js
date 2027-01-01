// Where approved jobs are kept: your Firebase project, or this device in preview mode.
import { firebaseConfig, sheetUrl } from "./config.js";

export const preview = !firebaseConfig;
const SDK = "https://www.gstatic.com/firebasejs/13.5.1/firebase-";

// Tests already done: kept when a form is scanned again, unless the test is no longer on it.
const kept = (old, tests) => (old.done ?? []).filter(t => tests.includes(t));
const marked = (old, test, done) => [...(old.done ?? []).filter(t => t !== test), ...(done ? [test] : [])];
const withResult = (old, test, result) => {
  const results = { ...old.results };
  if (result) results[test] = result; else delete results[test];
  return results;
};

export async function openStore(onUser, onJobs, onError, onSheetBehind) {
  if (preview) {
    const load = () => JSON.parse(localStorage.getItem("jobs") ?? "[]");
    const keep = jobs => { localStorage.setItem("jobs", JSON.stringify(jobs)); onJobs(jobs); };
    onUser(true);
    onJobs(load());
    return {
      async save(job, date, tests, desc) {
        const jobs = load(), old = jobs.find(j => j.job === job);
        if (old) Object.assign(old, { tests, desc, done: kept(old, tests) }); else jobs.push({ job, date, tests, desc, done: [], by: "preview" });
        keep(jobs);
        return Boolean(old);
      },
      async mark(job, test, done, result) {
        const jobs = load(), old = jobs.find(j => j.job === job);
        Object.assign(old, { done: marked(old, test, done), results: withResult(old, test, result) });
        keep(jobs);
      },
      async remove(job) { keep(load().filter(j => j.job !== job)); },
    };
  }
  const [{ initializeApp }, auth, fs] = await Promise.all(["app", "auth", "firestore"].map(m => import(`${SDK}${m}.js`)));
  const app = initializeApp(firebaseConfig), login = auth.getAuth(app), db = fs.getFirestore(app);
  let stop;
  // Copies one job to the Google Sheet. This phone's first copy, and the next one after a miss, sends every job.
  async function copy(job) {
    if (!sheetUrl) return;
    const all = localStorage.getItem("sheetUpToDate") !== sheetUrl;
    localStorage.removeItem("sheetUpToDate");
    try {
      const body = JSON.stringify({ token: await login.currentUser.getIdToken(), job, all });
      if (!(await (await fetch(sheetUrl, { method: "POST", body })).json()).ok) throw new Error("The Google Sheet refused the update");
      localStorage.setItem("sheetUpToDate", sheetUrl);
    } catch (err) { console.error(err); onSheetBehind(); }
  }
  const change = async (job, work) => { const result = await work; copy(job); return result; };
  auth.onAuthStateChanged(login, user => {
    stop?.();
    stop = undefined;
    onUser(Boolean(user));
    if (user) stop = fs.onSnapshot(fs.query(fs.collection(db, "jobs"), fs.orderBy("added")),
      snap => onJobs(snap.docs.map(d => ({ job: d.id, ...d.data() }))), onError);
    else onJobs([]);
  });
  return {
    // Firebase only knows emails, so the username "sam" is stored there as sam@agg.local.
    login: (name, password) => auth.signInWithEmailAndPassword(login, `${name.trim().toLowerCase()}@agg.local`, password),
    logout: () => auth.signOut(login),
    // Scanning a job again updates its tests and description but keeps its date, its place in the list and who scanned it first.
    save: (job, date, tests, desc) => change(job, fs.runTransaction(db, async t => {
      const ref = fs.doc(db, "jobs", job), old = await t.get(ref);
      if (old.exists()) t.update(ref, { tests, desc, done: kept(old.data(), tests) });
      else t.set(ref, { date, tests, desc, done: [], by: login.currentUser.email.split("@")[0], added: fs.serverTimestamp() });
      return old.exists();
    })),
    // A transaction, so a change made without internet fails openly instead of being lost later.
    mark: (job, test, done, result) => change(job, fs.runTransaction(db, async t => {
      const ref = fs.doc(db, "jobs", job), old = (await t.get(ref)).data();
      t.update(ref, { done: marked(old, test, done), results: withResult(old, test, result) });
    })),
    remove: job => change(job, fs.deleteDoc(fs.doc(db, "jobs", job))),
  };
}
