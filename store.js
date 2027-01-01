// Where approved jobs are kept: your Firebase project, or this device in preview mode.
import { firebaseConfig } from "./config.js";

export const preview = !firebaseConfig;
const SDK = "https://www.gstatic.com/firebasejs/13.5.1/firebase-";

export async function openStore(onUser, onJobs, onError) {
  if (preview) {
    const load = () => JSON.parse(localStorage.getItem("jobs") ?? "[]");
    const keep = jobs => { localStorage.setItem("jobs", JSON.stringify(jobs)); onJobs(jobs); };
    onUser(true);
    onJobs(load());
    return {
      async save(job, date, tests, desc) {
        const jobs = load(), old = jobs.find(j => j.job === job);
        if (old) Object.assign(old, { tests, desc }); else jobs.push({ job, date, tests, desc });
        keep(jobs);
        return Boolean(old);
      },
      async remove(job) { keep(load().filter(j => j.job !== job)); },
    };
  }
  const [{ initializeApp }, auth, fs] = await Promise.all(["app", "auth", "firestore"].map(m => import(`${SDK}${m}.js`)));
  const app = initializeApp(firebaseConfig), login = auth.getAuth(app), db = fs.getFirestore(app);
  let stop;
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
    // Scanning a job again updates its tests and description but keeps its date and place in the list.
    save: (job, date, tests, desc) => fs.runTransaction(db, async t => {
      const ref = fs.doc(db, "jobs", job), old = await t.get(ref);
      if (old.exists()) t.update(ref, { tests, desc });
      else t.set(ref, { date, tests, desc, added: fs.serverTimestamp() });
      return old.exists();
    }),
    remove: job => fs.deleteDoc(fs.doc(db, "jobs", job)),
  };
}
