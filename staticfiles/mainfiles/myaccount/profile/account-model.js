// ============================================================
// My Account profile: reading, checking and saving user_profile/{email}.
//
// Field names stay the same as the older pages wrote them, because the
// recruiter page, the admin users page and Findme read them:
//   about.{firstName,lastName,email,phoneNo,dob,gender,image,cv}
//   social.{github,linkedin,leetcode,instagram}
//   skills[{id,skillName}]  education[{id,degree,institution,year}]
//   experience[{id,jobTitle,companyName,startDate,endDate,jobDescription}]
//   address.{present,permanent}.{address,city,state,zip}  preferences[]
// New fields are only added next to them:
//   about.{headline,summary,cvName,cvUpdatedAt}  social.{twitter,portfolio}
//   education[].{field,score}  experience[].{employmentType,current,location}
//   projects[{id,title,description,techStack[],link,repoUrl,startDate,endDate}]
//   address.sameAsPresent
//
// Saves are "patches": a map of field paths ("about.firstName") or whole
// arrays, given to Firestore updateDoc, so a save never wipes other fields.
// Pure ES module: no DOM, no network.
// ============================================================

export const GENDERS = ["Male", "Female", "Other"];
export const EMPLOYMENT_TYPES = ["Full-time", "Internship", "Part-time", "Freelance", "Apprenticeship", "Contract"];
export const PREFERENCES = [
  { value: "internship", label: "Looking for an internship" },
  { value: "job", label: "Looking for a job" },
];
export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

// Profile links, in the order they are shown.
export const LINKS = [
  { key: "linkedin", label: "LinkedIn", icon: "fa-brands fa-linkedin", hosts: ["linkedin.com"], example: "https://www.linkedin.com/in/your-name" },
  { key: "github", label: "GitHub", icon: "fa-brands fa-github", hosts: ["github.com"], example: "https://github.com/your-username" },
  { key: "twitter", label: "Twitter / X", icon: "fa-brands fa-x-twitter", hosts: ["twitter.com", "x.com"], example: "https://x.com/your-handle" },
  { key: "leetcode", label: "LeetCode", icon: "fa-solid fa-code", hosts: ["leetcode.com"], example: "https://leetcode.com/u/your-username" },
  { key: "portfolio", label: "Portfolio / website", icon: "fa-solid fa-globe", hosts: null, example: "https://your-site.com" },
  { key: "instagram", label: "Instagram", icon: "fa-brands fa-instagram", hosts: ["instagram.com"], example: "https://www.instagram.com/your-handle" },
];

export const LIMITS = {
  name: 60, headline: 100, summary: 1000, degree: 100, institution: 150, field: 80, score: 30,
  jobTitle: 100, companyName: 120, location: 80, description: 2000, projectTitle: 100,
  tech: 40, techItems: 15, skill: 40, skills: 60, addressLine: 200, city: 60, state: 60,
};
export const CV_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_MAX_BYTES = 3 * 1024 * 1024;
export const CV_TYPES = [".pdf", ".docx", ".doc"];

// ---- small helpers ------------------------------------------------------------
const str = (v) => (v === undefined || v === null ? "" : String(v));
const clean = (v) => str(v).replace(/\s+/g, " ").trim();
const cleanText = (v) => str(v).replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
const lower = (v) => clean(v).toLowerCase();

export function nowIso(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z"); // same format as window.getCurrentDateTime
}

let seq = 0;
export function newId(now = Date.now()) {
  seq = (seq + 1) % 1000;
  return String(now) + String(seq).padStart(3, "0");
}

export function splitName(full) {
  const parts = clean(full).split(" ").filter(Boolean);
  return { firstName: parts[0] || "", lastName: parts.slice(1).join(" ") };
}

export function fullName(about = {}) {
  const n = clean(`${str(about.firstName)} ${str(about.lastName)}`);
  return n || clean(about.full_name) || "";
}

// Adds https:// when missing. Returns "" for anything that isn't an http(s) URL.
export function normalizeUrl(input) {
  let s = clean(input).replace(/[)\].,;]+$/, "");
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s.replace(/^\/+/, "");
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (!u.hostname.includes(".")) return "";
    const href = u.href;
    return u.pathname === "/" && !u.search && !u.hash ? href.slice(0, -1) : href.replace(/\/$/, "");
  } catch (_) {
    return "";
  }
}

// Safe href for links shown on the page (only http/https).
export function safeHref(url) {
  return normalizeUrl(url) || "";
}

const hostOf = (url) => {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch (_) { return ""; }
};
const pathOf = (url) => {
  try { return new URL(url).pathname.replace(/\/+$/, ""); } catch (_) { return ""; }
};

// "" when fine, otherwise a message.
export function linkError(key, value) {
  if (!clean(value)) return "";
  const def = LINKS.find((l) => l.key === key);
  const url = normalizeUrl(value);
  if (!url) return "Enter a full link, for example " + (def ? def.example : "https://example.com");
  if (!def || !def.hosts) return "";
  const host = hostOf(url);
  if (!def.hosts.some((h) => host === h || host.endsWith("." + h))) return `This isn't a ${def.label} link. Example: ${def.example}`;
  if (!pathOf(url)) return `Add your profile name to the link. Example: ${def.example}`;
  return "";
}

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
const isMonth = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

export function yearsBetween(dob, today = new Date()) {
  const d = new Date(dob + "T00:00:00Z");
  let years = today.getUTCFullYear() - d.getUTCFullYear();
  const m = today.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < d.getUTCDate())) years--;
  return years;
}

export function normalizePhone(input) {
  const digits = str(input).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

const tooLong = (v, max) => str(v).length > max;

// ---- reading a profile document ---------------------------------------------
const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

export function skillNames(profile) {
  const raw = Array.isArray(profile && profile.skills) ? profile.skills : [];
  const out = [];
  const seen = new Set();
  for (const s of raw) {
    const name = clean(typeof s === "string" ? s : s && (s.skillName || s.name));
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  return out;
}

const emptyAddress = () => ({ address: "", city: "", state: "", zip: "" });
const addressOf = (a) => ({ address: str(a && a.address), city: str(a && a.city), state: str(a && a.state), zip: str(a && a.zip) });
const addressFilled = (a) => !!(clean(a.address) && clean(a.city) && clean(a.state) && clean(a.zip));
const addressEmpty = (a) => !clean(a.address) && !clean(a.city) && !clean(a.state) && !clean(a.zip);
const sameAddress = (a, b) => ["address", "city", "state", "zip"].every((k) => lower(a[k]) === lower(b[k]));

// A complete, defaulted view of the profile for the page.
export function readProfile(doc = {}, { email = "" } = {}) {
  const about = (doc && doc.about) || {};
  const social = (doc && doc.social) || {};
  const address = (doc && doc.address) || {};
  const present = addressOf(address.present);
  const permanent = addressOf(address.permanent);
  return {
    about: {
      name: fullName(about),
      email: str(about.email) || email,
      phoneNo: str(about.phoneNo || about.phonenumber || about.phone),
      dob: str(about.dob),
      gender: str(about.gender),
      headline: str(about.headline),
      summary: str(about.summary),
      image: str(about.image),
      cv: str(about.cv),
      cvName: str(about.cvName),
      cvUpdatedAt: str(about.cvUpdatedAt),
    },
    social: Object.fromEntries(LINKS.map((l) => [l.key, str(social[l.key])])),
    skills: skillNames(doc),
    education: listOf(doc && doc.education),
    experience: listOf(doc && doc.experience),
    projects: listOf(doc && doc.projects),
    address: {
      present,
      permanent,
      sameAsPresent: address.sameAsPresent === true || (!addressEmpty(present) && sameAddress(present, permanent)),
    },
    preferences: Array.isArray(doc && doc.preferences) ? doc.preferences.filter((p) => PREFERENCES.some((x) => x.value === p)) : [],
  };
}

// ---- profile strength ----------------------------------------------------------
// Weights add up to 100. Each item scores 0..1.
export function completion(view) {
  const a = view.about;
  const personalParts = [a.name, a.phoneNo, a.dob, a.gender].filter((x) => clean(x)).length;
  const links = LINKS.filter((l) => clean(view.social[l.key])).length;
  const items = [
    { key: "cv", section: "cv", label: "CV uploaded", weight: 15, score: a.cv ? 1 : 0, hint: "Upload your CV" },
    { key: "personal", section: "personal", label: "Personal details", weight: 15, score: personalParts / 4, hint: "Complete your personal details" },
    { key: "photo", section: "personal", label: "Profile photo", weight: 5, score: a.image ? 1 : 0, hint: "Add a profile photo" },
    { key: "about", section: "about", label: "About you", weight: 5, score: clean(a.summary) ? 1 : clean(a.headline) ? 0.5 : 0, hint: "Write a short summary about you" },
    { key: "links", section: "links", label: "Profile links", weight: 10, score: Math.min(1, links / 2), hint: "Add your LinkedIn and GitHub links" },
    { key: "skills", section: "skills", label: "Skills", weight: 10, score: Math.min(1, view.skills.length / 5), hint: "Add at least 5 skills" },
    { key: "education", section: "education", label: "Education", weight: 15, score: view.education.length ? 1 : 0, hint: "Add your education" },
    { key: "experience", section: "experience", label: "Experience", weight: 10, score: view.experience.length ? 1 : 0, hint: "Add an internship or job" },
    { key: "projects", section: "projects", label: "Projects", weight: 10, score: view.projects.length ? 1 : 0, hint: "Add a project you've built" },
    { key: "address", section: "address", label: "Address", weight: 5, score: addressFilled(view.address.present) ? 1 : 0, hint: "Add your current address" },
  ];
  const percent = Math.round(items.reduce((s, i) => s + i.weight * i.score, 0));
  const todo = items.filter((i) => i.score < 1).sort((x, y) => y.weight * (1 - y.score) - x.weight * (1 - x.score));
  const sections = {};
  for (const i of items) {
    const s = (sections[i.section] ||= { weight: 0, got: 0 });
    s.weight += i.weight;
    s.got += i.weight * i.score;
  }
  const done = Object.fromEntries(Object.entries(sections).map(([k, s]) => [k, s.got >= s.weight - 0.001]));
  done.preferences = view.preferences.length > 0;
  return { percent, items, todo, done };
}

// ---- checking forms ---------------------------------------------------------------
const result = (errors, value) => ({ ok: !Object.keys(errors).length, errors, value });

export function checkPersonal(form, { today = new Date() } = {}) {
  const errors = {};
  const name = clean(form.name);
  if (!name) errors.name = "Enter your full name";
  else if (name.length > LIMITS.name) errors.name = `Keep it under ${LIMITS.name} characters`;
  else if (!/^[\p{L}][\p{L}\p{M} .'-]*$/u.test(name)) errors.name = "Use letters only";
  const phone = normalizePhone(form.phoneNo);
  if (clean(form.phoneNo) && !/^[6-9]\d{9}$/.test(phone)) errors.phoneNo = "Enter a 10-digit mobile number";
  const dob = clean(form.dob);
  if (dob) {
    if (!isDate(dob)) errors.dob = "Pick a valid date";
    else {
      const age = yearsBetween(dob, today);
      if (age < 10 || age > 100) errors.dob = "Check the year of birth";
    }
  }
  const gender = clean(form.gender);
  if (gender && !GENDERS.includes(gender)) errors.gender = "Pick one of the options";
  const headline = clean(form.headline);
  if (tooLong(headline, LIMITS.headline)) errors.headline = `Keep it under ${LIMITS.headline} characters`;
  return result(errors, { name, phoneNo: clean(form.phoneNo) ? phone : "", dob, gender, headline });
}

export function checkAbout(form) {
  const errors = {};
  const summary = cleanText(form.summary);
  if (tooLong(summary, LIMITS.summary)) errors.summary = `Keep it under ${LIMITS.summary} characters`;
  return result(errors, { summary });
}

export function checkLinks(form) {
  const errors = {};
  const value = {};
  for (const l of LINKS) {
    const raw = clean(form[l.key]);
    const err = linkError(l.key, raw);
    if (err) errors[l.key] = err;
    value[l.key] = raw && !err ? normalizeUrl(raw) : "";
  }
  return result(errors, value);
}

export function checkSkill(name, existing = []) {
  const n = clean(name).replace(/^[,;]+|[,;]+$/g, "");
  if (!n) return { ok: false, error: "Type a skill" };
  if (n.length > LIMITS.skill) return { ok: false, error: `Keep it under ${LIMITS.skill} characters` };
  if (existing.some((s) => s.toLowerCase() === n.toLowerCase())) return { ok: false, error: "Already added" };
  if (existing.length >= LIMITS.skills) return { ok: false, error: `You can add up to ${LIMITS.skills} skills` };
  return { ok: true, value: n };
}

export function checkEducation(form, { today = new Date() } = {}) {
  const errors = {};
  const v = {
    degree: clean(form.degree), field: clean(form.field), institution: clean(form.institution),
    year: clean(form.year), score: clean(form.score),
  };
  if (!v.degree) errors.degree = "Enter the degree or class, for example B.Tech or Class 12";
  else if (tooLong(v.degree, LIMITS.degree)) errors.degree = "Too long";
  if (!v.institution) errors.institution = "Enter the college or school";
  else if (tooLong(v.institution, LIMITS.institution)) errors.institution = "Too long";
  const maxYear = today.getUTCFullYear() + 8;
  if (!v.year) errors.year = "Enter the year you finished (or will finish)";
  else if (!/^\d{4}$/.test(v.year) || +v.year < 1950 || +v.year > maxYear) errors.year = `Enter a year between 1950 and ${maxYear}`;
  if (tooLong(v.field, LIMITS.field)) errors.field = "Too long";
  if (tooLong(v.score, LIMITS.score)) errors.score = "Too long";
  return result(errors, v);
}

export function checkExperience(form, { today = new Date() } = {}) {
  const errors = {};
  const v = {
    jobTitle: clean(form.jobTitle), companyName: clean(form.companyName), employmentType: clean(form.employmentType),
    location: clean(form.location), startDate: clean(form.startDate), endDate: clean(form.endDate),
    current: form.current === true || form.current === "on" || form.current === "true",
    jobDescription: cleanText(form.jobDescription),
  };
  if (!v.jobTitle) errors.jobTitle = "Enter your role, for example Software Developer Intern";
  else if (tooLong(v.jobTitle, LIMITS.jobTitle)) errors.jobTitle = "Too long";
  if (!v.companyName) errors.companyName = "Enter the company or organisation";
  else if (tooLong(v.companyName, LIMITS.companyName)) errors.companyName = "Too long";
  if (v.employmentType && !EMPLOYMENT_TYPES.includes(v.employmentType)) errors.employmentType = "Pick one of the options";
  const limit = nowIso(new Date(today.getTime() + 366 * 864e5)).slice(0, 10);
  if (!v.startDate) errors.startDate = "Pick the start date";
  else if (!isDate(v.startDate)) errors.startDate = "Pick a valid date";
  else if (v.startDate > limit) errors.startDate = "This is too far in the future";
  if (v.current) v.endDate = "";
  else if (!v.endDate) errors.endDate = "Pick the end date, or tick 'I currently work here'";
  else if (!isDate(v.endDate)) errors.endDate = "Pick a valid date";
  else if (v.startDate && isDate(v.startDate) && v.endDate < v.startDate) errors.endDate = "The end date is before the start date";
  if (tooLong(v.location, LIMITS.location)) errors.location = "Too long";
  if (tooLong(v.jobDescription, LIMITS.description)) errors.jobDescription = `Keep it under ${LIMITS.description} characters`;
  return result(errors, v);
}

export function splitList(text) {
  const raw = Array.isArray(text) ? text : str(text).split(/[,;|\n•]+/);
  const out = [];
  for (const t of raw.map(clean).filter(Boolean)) if (!out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  return out;
}

export function checkProject(form) {
  const errors = {};
  const v = {
    title: clean(form.title), description: cleanText(form.description), techStack: splitList(form.techStack),
    link: clean(form.link), repoUrl: clean(form.repoUrl), startDate: clean(form.startDate), endDate: clean(form.endDate),
  };
  if (!v.title) errors.title = "Give the project a name";
  else if (tooLong(v.title, LIMITS.projectTitle)) errors.title = "Too long";
  if (tooLong(v.description, LIMITS.description)) errors.description = `Keep it under ${LIMITS.description} characters`;
  if (v.techStack.length > LIMITS.techItems) errors.techStack = `Up to ${LIMITS.techItems} items`;
  else if (v.techStack.some((t) => t.length > LIMITS.tech)) errors.techStack = "One of the items is too long";
  for (const k of ["link", "repoUrl"]) {
    if (v[k]) {
      const u = normalizeUrl(v[k]);
      if (!u) errors[k] = "Enter a full link, for example https://github.com/you/project";
      else v[k] = u;
    }
  }
  for (const k of ["startDate", "endDate"]) if (v[k] && !isMonth(v[k])) errors[k] = "Pick a month";
  if (!errors.startDate && !errors.endDate && v.startDate && v.endDate && v.endDate < v.startDate) errors.endDate = "The end is before the start";
  return result(errors, v);
}

function checkOneAddress(a, prefix, errors) {
  const v = { address: clean(a.address), city: clean(a.city), state: clean(a.state), zip: clean(a.zip) };
  if (addressEmpty(v)) return v;
  if (!v.address) errors[prefix + "address"] = "Enter the house / street / area";
  else if (tooLong(v.address, LIMITS.addressLine)) errors[prefix + "address"] = "Too long";
  if (!v.city) errors[prefix + "city"] = "Enter the city";
  else if (tooLong(v.city, LIMITS.city)) errors[prefix + "city"] = "Too long";
  if (!v.state) errors[prefix + "state"] = "Enter the state";
  else if (tooLong(v.state, LIMITS.state)) errors[prefix + "state"] = "Too long";
  if (!/^[1-9]\d{5}$/.test(v.zip)) errors[prefix + "zip"] = "Enter a 6-digit PIN code";
  return v;
}

export function checkAddress(form) {
  const errors = {};
  const present = checkOneAddress(form.present || {}, "present.", errors);
  const sameAsPresent = form.sameAsPresent === true || form.sameAsPresent === "on" || form.sameAsPresent === "true";
  const permanent = sameAsPresent ? { ...present } : checkOneAddress(form.permanent || {}, "permanent.", errors);
  return result(errors, { present, permanent, sameAsPresent });
}

// ---- patches for saving ------------------------------------------------------------
export function personalPatch(v) {
  const { firstName, lastName } = splitName(v.name);
  return {
    "about.firstName": firstName, "about.lastName": lastName, "about.phoneNo": v.phoneNo,
    "about.dob": v.dob, "about.gender": v.gender, "about.headline": v.headline,
  };
}
export const aboutPatch = (v) => ({ "about.summary": v.summary });
export const linksPatch = (v) => Object.fromEntries(LINKS.map((l) => [`social.${l.key}`, v[l.key] || ""]));
export const addressPatch = (v) => ({ "address.present": v.present, "address.permanent": v.permanent, "address.sameAsPresent": v.sameAsPresent });
export const preferencesPatch = (list) => ({ preferences: PREFERENCES.map((p) => p.value).filter((p) => list.includes(p)) });

// Skills keep their old ids, so the admin page and assessments see the same entries.
export function skillsPatch(names, doc = {}) {
  const old = new Map();
  for (const s of Array.isArray(doc.skills) ? doc.skills : []) {
    const n = clean(typeof s === "string" ? s : s && (s.skillName || s.name)).toLowerCase();
    const id = s && typeof s === "object" && s.id ? String(s.id) : "";
    if (n && id && !old.has(n)) old.set(n, id); // the first entry wins, as in skillNames()
  }
  return { skills: names.map((n) => ({ id: old.get(n.toLowerCase()) || newId(), skillName: n })) };
}

// Add or replace one entry in a list (by id). Unknown fields of an existing
// entry are kept, so data written by other pages isn't lost.
export function upsertItem(list, item) {
  const id = item.id || newId();
  const next = { ...item, id };
  const i = list.findIndex((x) => String(x.id) === String(id));
  if (i < 0) return [...list, next];
  const copy = list.slice();
  copy[i] = { ...list[i], ...next };
  return copy;
}
export const removeItem = (list, id) => list.filter((x) => String(x.id) !== String(id));

// Newest first, for display.
export function sortEntries(kind, list) {
  const key = (x) => (kind === "education" ? str(x.year) : str(x.current ? "9999" : "") + str(x.endDate || x.startDate));
  return list.slice().sort((a, b) => (key(b) > key(a) ? 1 : key(b) < key(a) ? -1 : 0));
}

// ---- CV: proposal shown on the review screen, then the patch ---------------------
const sameText = (a, b) => lower(a).replace(/[^a-z0-9]/g, "") === lower(b).replace(/[^a-z0-9]/g, "");
const looseSame = (a, b) => {
  const x = lower(a).replace(/[^a-z0-9]/g, "");
  const y = lower(b).replace(/[^a-z0-9]/g, "");
  return !!x && !!y && (x === y || (x.length > 5 && y.includes(x)) || (y.length > 5 && x.includes(y)));
};
const isDuplicate = {
  education: (e, list) => list.some((x) => (looseSame(x.degree, e.degree) && looseSame(x.institution, e.institution)) || (looseSame(x.institution, e.institution) && str(x.year) === str(e.year) && e.year)),
  experience: (e, list) => list.some((x) => looseSame(x.companyName, e.companyName) && (looseSame(x.jobTitle, e.jobTitle) || (x.startDate && x.startDate === e.startDate))),
  projects: (e, list) => list.some((x) => looseSame(x.title, e.title)),
};

const FIELD_LABELS = { name: "Full name", phoneNo: "Mobile number", dob: "Date of birth", gender: "Gender", headline: "Headline", summary: "About you", address: "Current address" };

export function buildCvProposal(doc, parsed) {
  const view = readProfile(doc);
  const p = parsed || {};
  const fields = [];
  const addField = (key, found, current) => {
    if (!clean(found) || sameText(found, current)) return;
    fields.push({ key, label: FIELD_LABELS[key], value: str(found), current: str(current), checked: !clean(current) });
  };
  addField("name", p.name, view.about.name);
  addField("phoneNo", p.phone, view.about.phoneNo);
  addField("dob", p.dob, view.about.dob);
  addField("gender", p.gender, view.about.gender);
  addField("headline", p.headline, view.about.headline);
  addField("summary", p.summary, view.about.summary);
  const cvAddr = p.address ? addressOf(p.address) : emptyAddress();
  if (!addressEmpty(cvAddr) && !sameAddress(cvAddr, view.address.present)) {
    fields.push({
      key: "address", label: FIELD_LABELS.address, value: [cvAddr.address, cvAddr.city, cvAddr.state, cvAddr.zip].filter(Boolean).join(", "),
      address: cvAddr, current: [view.address.present.address, view.address.present.city].filter(Boolean).join(", "),
      checked: addressEmpty(view.address.present),
    });
  }
  const links = [];
  for (const l of LINKS) {
    const found = normalizeUrl(p.links && p.links[l.key]);
    if (!found || linkError(l.key, found) || sameText(found, view.social[l.key])) continue;
    links.push({ key: l.key, label: l.label, value: found, current: view.social[l.key], checked: !view.social[l.key] });
  }
  const have = new Set(view.skills.map((s) => s.toLowerCase()));
  const skills = splitList(p.skills || []).filter((s) => !have.has(s.toLowerCase())).slice(0, LIMITS.skills - view.skills.length).map((name) => ({ name, checked: true }));
  const entries = (kind) => (Array.isArray(p[kind]) ? p[kind] : []).map((item) => {
    const duplicate = isDuplicate[kind](item, view[kind]);
    return { item: { ...item }, checked: !duplicate, duplicate };
  });
  const proposal = { fields, links, skills, education: entries("education"), experience: entries("experience"), projects: entries("projects") };
  proposal.total = fields.length + links.length + skills.length + proposal.education.length + proposal.experience.length + proposal.projects.length;
  return proposal;
}

// Turns the reviewed proposal into one patch. Entries are checked with the same
// rules as the forms; the ones that don't pass are returned in `skipped` so the
// page can say what to complete by hand.
export function applyCvProposal(doc, proposal, { today = new Date() } = {}) {
  const view = readProfile(doc);
  const patch = {};
  const counts = { fields: 0, links: 0, skills: 0, education: 0, experience: 0, projects: 0 };
  const skipped = [];
  for (const f of proposal.fields || []) {
    if (!f.checked) continue;
    if (f.key === "name") {
      const { firstName, lastName } = splitName(f.value);
      if (!firstName) continue;
      Object.assign(patch, { "about.firstName": firstName, "about.lastName": lastName });
    } else if (f.key === "phoneNo") {
      const phone = normalizePhone(f.value);
      if (!/^[6-9]\d{9}$/.test(phone)) { skipped.push({ kind: "field", label: f.label }); continue; }
      patch["about.phoneNo"] = phone;
    } else if (f.key === "dob") {
      if (!isDate(clean(f.value))) { skipped.push({ kind: "field", label: f.label }); continue; }
      patch["about.dob"] = clean(f.value);
    } else if (f.key === "gender") {
      if (!GENDERS.includes(clean(f.value))) continue;
      patch["about.gender"] = clean(f.value);
    } else if (f.key === "headline") {
      patch["about.headline"] = clean(f.value).slice(0, LIMITS.headline);
    } else if (f.key === "summary") {
      patch["about.summary"] = cleanText(f.value).slice(0, LIMITS.summary);
    } else if (f.key === "address") {
      const a = { ...view.address.present };
      for (const k of ["address", "city", "state", "zip"]) if (clean(f.address && f.address[k])) a[k] = clean(f.address[k]);
      patch["address.present"] = a;
      if (view.address.sameAsPresent || addressEmpty(view.address.permanent)) {
        patch["address.permanent"] = { ...a };
        patch["address.sameAsPresent"] = true;
      }
    } else continue;
    counts.fields++;
  }
  for (const l of proposal.links || []) {
    if (!l.checked || linkError(l.key, l.value)) continue;
    patch[`social.${l.key}`] = normalizeUrl(l.value);
    counts.links++;
  }
  const newSkills = (proposal.skills || []).filter((s) => s.checked).map((s) => clean(s.name)).filter(Boolean);
  if (newSkills.length) {
    const names = splitList([...view.skills, ...newSkills]).slice(0, LIMITS.skills);
    Object.assign(patch, skillsPatch(names, doc));
    counts.skills = names.length - view.skills.length;
  }
  const check = { education: checkEducation, experience: checkExperience, projects: checkProject };
  const labelOf = { education: (e) => e.degree || e.institution, experience: (e) => e.jobTitle || e.companyName, projects: (e) => e.title };
  for (const kind of ["education", "experience", "projects"]) {
    let list = view[kind];
    for (const e of proposal[kind] || []) {
      if (!e.checked) continue;
      const r = check[kind](e.item, { today });
      if (!r.ok) {
        skipped.push({ kind, label: labelOf[kind](e.item) || kind, errors: r.errors });
        continue;
      }
      list = upsertItem(list, { ...r.value, id: newId() });
      counts[kind]++;
    }
    if (counts[kind]) patch[kind] = list;
  }
  return { patch, counts, skipped };
}

// ---- applying patches locally, audit fields, new profiles ----------------------
const isPlain = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// The document after a patch, the way Firestore updateDoc would change it.
export function applyPatch(doc, patch) {
  const next = structuredClone(doc || {});
  for (const [path, value] of Object.entries(patch)) {
    const keys = path.split(".");
    let node = next;
    for (const k of keys.slice(0, -1)) {
      if (!isPlain(node[k])) node[k] = {};
      node = node[k];
    }
    node[keys[keys.length - 1]] = structuredClone(value);
  }
  return next;
}

// Adds audit_fields, and turns "a.b" keys into whole "a" values when the stored
// "a" isn't a map (updateDoc can't set a field inside a string or null).
export function withAudit(patch, doc, email, now = nowIso()) {
  const full = { ...patch, "audit_fields.updatedAt": now, "audit_fields.updatedBy": email };
  const audit = doc && doc.audit_fields;
  if (!isPlain(audit) || !audit.createdAt) {
    full["audit_fields.createdAt"] = (isPlain(audit) && audit.createdAt) || now;
    full["audit_fields.createdBy"] = (isPlain(audit) && audit.createdBy) || email;
  }
  const next = applyPatch(doc, full);
  const out = {};
  for (const [path, value] of Object.entries(full)) {
    const keys = path.split(".");
    let broken = -1;
    let node = doc || {};
    for (let i = 0; i < keys.length - 1; i++) {
      const child = node[keys[i]];
      if (child !== undefined && !isPlain(child)) { broken = i; break; }
      if (child === undefined) break;
      node = child;
    }
    if (broken < 0) { out[path] = value; continue; }
    const prefix = keys.slice(0, broken + 1);
    let whole = next;
    for (const k of prefix) whole = whole[k];
    out[prefix.join(".")] = whole;
  }
  return withoutUndefined(out);
}

// Firestore rejects undefined values.
export function withoutUndefined(value) {
  if (Array.isArray(value)) return value.map((v) => (v === undefined ? null : withoutUndefined(v)));
  if (isPlain(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = withoutUndefined(v);
    return out;
  }
  return value;
}

// First profile document for someone who signed up but never opened My Account.
export function newProfileDoc({ email, lead, displayName = "", phoneNumber = "" }, now = nowIso()) {
  const { firstName, lastName } = splitName((lead && lead.full_name) || displayName || "");
  return {
    about: { email, firstName, lastName, phoneNo: clean((lead && lead.phonenumber) || phoneNumber) },
    audit_fields: { createdAt: now, createdBy: email, updatedAt: "", updatedBy: "" },
    remark: null,
    preferences: [],
  };
}

// user_assessment_results/{email}.results: one row per attempt.
export function summarizeAssessments(results, total = 0) {
  const byCode = new Map();
  for (const r of Array.isArray(results) ? results : []) {
    const code = clean(r && r.quizCode);
    if (!code || code === "undefined" || code === "null") continue;
    const t = (r.timestamp && (r.timestamp.seconds || (r.timestamp.toMillis && r.timestamp.toMillis() / 1000))) || 0;
    const pct = Number.parseFloat(r.percentage);
    const prev = byCode.get(code.toLowerCase());
    if (!prev || t >= prev.t) byCode.set(code.toLowerCase(), { code, t, percent: Number.isFinite(pct) ? Math.round(pct) : null });
  }
  const list = [...byCode.values()].sort((a, b) => b.t - a.t);
  const done = list.length;
  return {
    done,
    total: Math.max(total || 0, done),
    recent: list.slice(0, 4).map((x) => ({ code: x.code, percent: x.percent, date: x.t ? nowIso(new Date(x.t * 1000)).slice(0, 10) : "" })),
  };
}

// Short summary of what the CV filled, for the success message.
export function describeCounts(c) {
  const parts = [];
  if (c.fields) parts.push(`${c.fields} detail${c.fields > 1 ? "s" : ""}`);
  if (c.links) parts.push(`${c.links} link${c.links > 1 ? "s" : ""}`);
  if (c.skills) parts.push(`${c.skills} skill${c.skills > 1 ? "s" : ""}`);
  if (c.education) parts.push(`${c.education} education entr${c.education > 1 ? "ies" : "y"}`);
  if (c.experience) parts.push(`${c.experience} experience entr${c.experience > 1 ? "ies" : "y"}`);
  if (c.projects) parts.push(`${c.projects} project${c.projects > 1 ? "s" : ""}`);
  return parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts[0] || "";
}

// File checks for uploads.
export function checkCvFile(file) {
  if (!file) return "Choose a file";
  const name = lower(file.name);
  if (!CV_TYPES.some((ext) => name.endsWith(ext))) return "Upload a PDF or Word file (.pdf, .docx, .doc)";
  if (file.size > CV_MAX_BYTES) return "The file is larger than 5 MB";
  if (!file.size) return "The file is empty";
  return "";
}
export function checkImageFile(file) {
  if (!file) return "Choose a photo";
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return "Use a JPG, PNG or WEBP photo";
  if (file.size > IMAGE_MAX_BYTES) return "The photo is larger than 3 MB";
  return "";
}
export function safeFileName(name) {
  const base = str(name).split(/[\\/]/).pop() || "file";
  return base.replace(/[^a-zA-Z0-9_.-]+/g, "_").replace(/_+/g, "_").slice(-80);
}
