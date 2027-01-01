// Turns the words read from a form into a job number and your department's tests.
// Each test: [name shown, pattern for its name, item code or standard].
export const TESTS = [
  ["Water soluble chloride", /wate?r[- ]soluble chloride|T00051|T00997/i],
  ["Humus", /humus|T00939/i],
  ["Acid soluble sulphate", /acid[- ](soluble )?sul(ph|f)ate|WWW378/i],
  ["EDX (DXRF)", /elemental analysis|\bD?XRF|\bEDX|T00119/i],
  ["Total sulphur content", /total sul(ph|f)ur/i],
  ["Water soluble sulphate", /wate?r[- ]soluble sul(ph|f)ate/i],
  ["Loss on ignition", /loss o[nf] ignition|\bLOI\b/i],
  ["Potential alkali (chemical method)", /alkali[^\n]*chemical|C ?289\b/i],
  ["Acid soluble content", /acid[- ]soluble content/i],
  ["pH meter test", /\bpH\b/i],
];
export const NAMES = TESTS.map(t => t[0]);
// Tests whose result is a number, typed in when the test is done. firestore.rules lists them too.
export const RESULTS = ["Water soluble chloride", "Humus"];
// The number as it is saved, "" if left blank, or null if it is not a number. Kept as text so 0.010 stays 0.010.
export const toResult = typed => {
  const value = typed.trim().replace(",", ".");
  return value === "" || /^\d{1,6}(\.\d{1,6})?$/.test(value) ? value : null;
};
// Job descriptions: [code saved, meaning, pattern]. The first match wins, because
// "Fine Aggregate(M.Sand)" is manufactured sand, not plain fine aggregate.
export const DESCS = [
  ["MS", "Manufactured sand", /\bM[.\s-]*Sand\b|manufactured sand|aggregates?\s*\(M\.?\s?S\b/i],
  ["NS", "Natural sand", /\bN[.\s-]*Sand\b|natural sand|aggregates?\s*\(N\.?\s?S\b/i],
  ["O", "Coarse aggregate", /coarse aggregate/i],
  ["S", "Fine aggregate", /fine aggregate|\bsand\b/i],
];
// Only the lines from "Job Description" to "Thank you": the test table also mentions aggregates.
const described = lines => {
  const from = lines.findIndex(l => /job desc/i.test(l));
  if (from < 0) return "";
  const to = lines.findIndex((l, i) => i > from && /thank you|recent order/i.test(l));
  return lines.slice(from, to < 0 ? from + 4 : to).join("\n");
};
// Jobs to list: a search looks through every job, otherwise only the chosen month ("2027-01").
export const monthOf = date => date.split("/").reverse().slice(0, 2).join("-");
export function pick(jobs, month, search) {
  const key = s => s.toUpperCase().replace(/[^A-Z\d]/g, "");
  return key(search) ? jobs.filter(j => key(j.job).includes(key(search))) : jobs.filter(j => monthOf(j.date) === month);
}
// Item codes that belong to other departments, so they need no warning.
const OTHERS = /T01254|T01448|AS0033|AS0048|AS0049|AS0051|AS0256/;
const CODE = /^(T0\d{4}|AS0\d{3}|WWW\d{3})$/;

// The reader mixes up letter O and zero inside item codes.
const cleanCode = s => {
  s = s.toUpperCase().replace(/[.,:;|]/g, "");
  return /^(T|AS)[O\d]/.test(s) ? s.replace(/(?<=[A-Z\d])O/g, "0") : s;
};

// readings: one list of text lines per reading pass over the same photo.
export function parse(readings) {
  const jobs = new Set(), tests = new Set(), unknown = new Map();
  let codes = 0;
  for (const lines of readings) {
    const words = lines.flatMap(l => l.split(/\s+/)).map(cleanCode);
    const text = lines.join("\n") + "\n" + words.join("\n");
    const job = text.match(/\bT\d\d-\d{5}\b/);
    if (job) jobs.add(job[0]);
    for (const [name, pattern] of TESTS) if (pattern.test(text)) tests.add(name);
    for (const w of new Set(words.filter(w => CODE.test(w)))) {
      codes++;
      if (!OTHERS.test(w) && !TESTS.some(t => t[1].test(w))) unknown.set(w, (unknown.get(w) ?? 0) + 1);
    }
  }
  const about = readings.map(described).join("\n");
  const desc = DESCS.find(d => d[2].test(about))?.[0] ?? "";
  const warnings = [];
  if (!jobs.size) warnings.push("Could not read the job number. Please type it in.");
  if (jobs.size > 1) warnings.push(`The job number was read two ways: ${[...jobs].join(" and ")}. Please check it.`);
  if (!desc) warnings.push("Could not read the job description. Please choose it.");
  if (!codes) warnings.push("Could not read the test table. Deny and retake the photo, or tick the tests yourself.");
  // One pass often misreads a digit, so only a code every pass agrees on is really new.
  for (const [w, seen] of unknown) if (seen === readings.length) warnings.push(`Item code ${w} is new to the app. Check whether it is one of your tests.`);
  return { job: [...jobs][0] ?? "", desc, tests: NAMES.filter(n => tests.has(n)), warnings };
}
