// ============================================================
// Findme and the My Account profile.
//
// 1. Quick Findme: turn whatever is already in a user's account into the
//    same dimension evidence the quiz produces, so the normal engine and
//    report can run with no questions asked.
// 2. The details form (and the stage on the start screen) is pre-filled
//    from My Account, and details typed in Findme can be saved back to an
//    empty My Account profile (only when the user says yes).
//
// Reads (all optional, all best-effort):
//   user_profile/{email}       about, education[], skills[], experience[],
//                              projects[], address (written by /myaccount/)
//   smart_profiles/{email}     a previous findme result / interests
//   user_assessment_results    (optional) prior test scores
//
// Pure functions here (no Firestore, no DOM) so Node can test them.
// The loader that actually hits Firestore is loadProfile() at the end.
// ============================================================
// The dimension list now comes from the loaded bank (passed in), not a
// frontend data file. hasEnoughSignal() takes `dims` as an argument.

// ---- keyword -> dimension rules -------------------------------------------------------
// Each rule: match terms (lowercase, whole-word) -> dim weights + a short
// human reason. Weights are on the same -2..3 scale the quiz options use.
const SKILL_RULES = [
  { terms: ["dsa", "data structure", "algorithm", "competitive programming", "leetcode"], w: { I: 1.5, t_logic: 2.5, v_challenge: 1 }, why: "your DSA / problem-solving skills" },
  { terms: ["java", "python", "c++", "javascript", "coding", "programming", "developer", "react", "node", "sql", "html", "css", "git"], w: { I: 1.5, R: 1, t_logic: 2 }, why: "your coding skills" },
  { terms: ["machine learning", "ml", "ai", "data science", "data analysis", "deep learning", "nlp", "tensorflow"], w: { I: 2.5, O: 1, t_logic: 2 }, why: "your AI / data skills" },
  { terms: ["system design", "cloud", "aws", "devops", "backend", "architecture", "docker", "kubernetes"], w: { I: 1.5, C: 1, t_logic: 1.5 }, why: "your system / backend skills" },
  { terms: ["cybersecurity", "security", "hacking", "networking"], w: { I: 2, t_logic: 2, v_challenge: 1 }, why: "your security / networking skills" },
  { terms: ["figma", "ui", "ux", "design", "photoshop", "illustrator", "canva", "graphic", "animation", "blender"], w: { A: 2.5, t_space: 2.5, v_creativity: 1 }, why: "your design skills" },
  { terms: ["writing", "content", "copywriting", "blogging", "editing", "seo", "journalism"], w: { A: 1, t_word: 2.5, v_creativity: 1 }, why: "your writing / content skills" },
  { terms: ["video", "editing", "premiere", "filmmaking", "youtube", "photography", "social media"], w: { A: 2, t_space: 1, t_word: 1, v_creativity: 1 }, why: "your video / media skills" },
  { terms: ["marketing", "sales", "business development", "entrepreneur", "startup"], w: { E: 2.5, v_autonomy: 1, v_money: 1 }, why: "your business / sales skills" },
  { terms: ["accounting", "finance", "excel", "tally", "taxation", "audit", "investment", "gst"], w: { C: 2.5, t_logic: 1, v_money: 1.5 }, why: "your finance / accounting skills" },
  { terms: ["teaching", "tutoring", "counselling", "mentoring", "training", "teacher", "lesson planning"], w: { S: 2.5, t_people: 1.5, v_service: 1 }, why: "your teaching / mentoring skills" },
  { terms: ["public speaking", "debate", "leadership", "communication", "management"], w: { E: 2, t_word: 1.5, E_big: 1 }, why: "your leadership / communication skills" },
  { terms: ["dance", "music", "singing", "choreography", "acting", "theatre", "guitar", "piano"], w: { A: 2, t_body: 1.5, t_music: 1.5, v_creativity: 1 }, why: "your performing-arts skills" },
  { terms: ["sports", "cricket", "football", "athletics", "fitness", "gym", "yoga", "coaching"], w: { R: 1.5, t_body: 2.5, v_challenge: 1 }, why: "your sports / fitness background" },
  { terms: ["nursing", "nurse", "medical", "pharmacy", "physiotherapy", "biology", "lab", "clinical", "patient care", "hospital"], w: { I: 1.5, S: 1.5, t_nature: 2, v_service: 1.5 }, why: "your health / medical background" },
  { terms: ["electrician", "mechanic", "welding", "carpentry", "plumbing", "cnc", "fabrication", "automobile", "repair", "electrical wiring"], w: { R: 2.5, t_space: 1.5, v_security: 1 }, why: "your hands-on technical skills" },
  { terms: ["law", "legal", "advocacy", "policy", "civil service", "upsc"], w: { E: 1, C: 1, t_word: 2, v_impact: 2 }, why: "your law / public-service background" },
];

// Degree / stream -> dims. Matched against education.degree text.
const DEGREE_RULES = [
  { terms: ["b.tech", "btech", "b.e", "be ", "engineering", "polytechnic", "diploma in eng", "computer science", "bca", "mca", "information technology", "b.sc cs", "it"], w: { R: 1, I: 2, t_logic: 2, v_challenge: 1 }, why: "your engineering / computing studies" },
  { terms: ["mbbs", "bds", "nursing", "pharm", "physio", "bpt", "medical", "bams", "bhms", "b.sc nursing", "gnm", "anm"], w: { I: 1.5, S: 2, t_nature: 2, v_service: 2 }, why: "your medical / health studies" },
  { terms: ["b.sc", "bsc", "m.sc", "msc", "physics", "chemistry", "mathematics", "biotech", "research", "phd"], w: { I: 2.5, O: 2, t_logic: 1.5, v_challenge: 1 }, why: "your science studies" },
  { terms: ["b.com", "bcom", "m.com", "ca", "cma", "cs ", "bba finance", "economics", "finance", "banking"], w: { C: 2.5, t_logic: 1, v_money: 1.5 }, why: "your commerce / finance studies" },
  { terms: ["bba", "mba", "management", "business"], w: { E: 2, C: 1, v_autonomy: 1, v_money: 1 }, why: "your management studies" },
  { terms: ["llb", "ll.b", "law", "ba llb", "political science", "public administration"], w: { E: 1, C: 1, t_word: 2, v_impact: 2 }, why: "your law / public-affairs studies" },
  { terms: ["b.des", "bdes", "design", "fashion", "nift", "nid", "fine art", "bfa", "architecture", "b.arch"], w: { A: 2.5, t_space: 2.5, v_creativity: 1.5 }, why: "your design / art studies" },
  { terms: ["journalism", "mass comm", "bjmc", "media", "film"], w: { A: 1.5, t_word: 2, E_big: 1, v_creativity: 1 }, why: "your media / communication studies" },
  { terms: ["ba psychology", "psychology", "social work", "bsw", "b.ed", "education", "sociology"], w: { S: 2.5, A_big: 1.5, t_people: 2, v_service: 1.5 }, why: "your psychology / education studies" },
  { terms: ["bpa", "performing art", "dance", "music", "theatre"], w: { A: 2.5, t_body: 1.5, t_music: 1.5, v_creativity: 1.5 }, why: "your performing-arts studies" },
  { terms: ["bped", "physical education", "sports science"], w: { R: 2, t_body: 2.5, v_challenge: 1 }, why: "your sports / physical-education studies" },
  { terms: ["iti", "hotel management", "culinary", "trade"], w: { R: 2.5, t_space: 1, v_security: 1 }, why: "your vocational / trade studies" },
];

const EXPERIENCE_HINTS = { v_money: 0.4, C_big: 0.6 }; // having work experience nudges discipline + reward focus
// Job titles, project tools and the headline count less than listed skills:
// they say what someone did, not always what they want to do.
const WORK_STRENGTH = 0.6;

const norm = (s) => " " + String(s || "").toLowerCase().replace(/[^a-z0-9+.# ]+/g, " ").replace(/\s+/g, " ") + " ";
const hits = (text, terms) => terms.some((t) => norm(text).includes(" " + t.trim() + " ") || norm(text).includes(" " + t.trim()));
const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

// Pull the readable fields out of a user_profile doc.
export function readProfile(profile = {}, smart = {}, assessment = null) {
  const about = profile.about || {};
  const education = Array.isArray(profile.education) ? profile.education : [];
  const skills = (Array.isArray(profile.skills) ? profile.skills : []).map((s) => (typeof s === "string" ? s : s.skillName || s.name || "")).filter(Boolean);
  const experience = Array.isArray(profile.experience) ? profile.experience : [];
  const projects = list(profile.projects);
  const address = profile.address && typeof profile.address === "object" ? profile.address : {};
  const prior = smart?.findme || null;
  const priorInterests = Array.isArray(smart?.interests) ? smart.interests : [];
  return { about, education, skills, experience, projects, address, headline: clean(about.headline), prior, priorInterests, assessment };
}

// ---- stage and stream from the education list ----------------------------------------
// Highest level first; matched against "degree + field" of each entry.
const LEVELS = [
  ["pg", /\b(ph\.?\s?d|doctorate|m\.?\s?tech|m\.\s?e\b|m\.?\s?sc|m\.?\s?com|m\.\s?a\b|mba|mca|pgdm|pgdca|post\s*graduat\w*|master'?s?|ll\.?\s?m|m\.?\s?des|m\.?\s?pharm|m\.?\s?ed)\b/i],
  ["ug", /\b(b\.?\s?tech|b\.\s?e\b|be\b|b\.?\s?sc|b\.?\s?com|b\.\s?a\b|ba\b|bba|bca|bms|b\.?\s?des|b\.?\s?arch|b\.?\s?pharm|d\.?\s?pharm|mbbs|bds|bams|bhms|bpt|llb|b\.?\s?ed|bachelor'?s?|graduat\w*|under\s*graduat\w*|diploma|polytechnic|iti|gnm|anm|dmlt|degree)\b/i],
  ["s12", /(class\s*(11|12|xi|xii)\b|\b1[12](th)?\b|\bxii\b|intermediate|higher\s+secondary|senior\s+secondary|\bhsc\b|\bpuc\b|pre[- ]?university|plus\s+two|10\s*\+\s*2|\bisc\b)/i],
  ["s10", /(class\s*(8|9|10|x)\b|\b10(th)?\b|\bx(th)?\b|high\s+school|matric\w*|\bssc\b|\bsslc\b|secondary|\bicse\b|\bcbse\b)/i],
];
const RANK = { pg: 4, ug: 3, s12: 2, s10: 1 };

function educationLevels(education) {
  return education.map((e) => {
    const text = [e.degree, e.field, e.stream].map(clean).filter(Boolean).join(" ");
    const found = LEVELS.find(([, re]) => re.test(text));
    const years = (String(e.year || "").match(/\b(19|20)\d{2}\b/g) || []).map(Number);
    return { text, level: found ? found[0] : text ? "ug" : null, year: years.length ? Math.max(...years) : null };
  }).filter((x) => x.level);
}

// Finished by `today`? Results come out around June.
const done = (year, today) => !!year && (year < today.getUTCFullYear() || (year === today.getUTCFullYear() && today.getUTCMonth() >= 5));
const isInternship = (x) => /\b(intern(ship)?|trainee|apprentice\w*)\b/i.test([x.employmentType, x.jobTitle, x.role].map(clean).join(" "));

// The Findme stage the profile points to, or null when it doesn't say.
export function stageFromProfile(data, today = new Date()) {
  if ((data.experience || []).some((x) => !isInternship(x))) return "graduate";
  const levels = educationLevels(data.education || []);
  if (!levels.length) return (data.experience || []).length ? "college" : null;
  const top = levels.reduce((a, b) => (RANK[b.level] > RANK[a.level] || (RANK[b.level] === RANK[a.level] && (b.year || 0) > (a.year || 0)) ? b : a));
  if (top.level === "pg" || top.level === "ug") return done(top.year, today) ? "graduate" : "college";
  if (top.level === "s12") return done(top.year, today) ? "college" : "school_11_12";
  return done(top.year, today) ? "school_11_12" : "school_8_10";
}

// Kept for Quick Findme: always gives a stage (college when unknown).
export function inferStage(data, today = new Date()) {
  return stageFromProfile(data, today) || "college";
}

// Stream keys are the ones the Findme details form uses (findme-gate.js STREAMS).
const SCHOOL_STREAMS = [
  ["pcmb", /pcmb|bio\w*\s*(and|&|,)?\s*math|math\w*\s*(and|&|,)?\s*bio/i],
  ["pcm", /\bpcm\b|non[- ]?medical|math/i],
  ["pcb", /\bpcb\b|\bmedical\b|bio/i],
  ["commerce", /commerce|accounts?|business\s+studies/i],
  ["arts", /\barts?\b|humanities/i],
  ["vocational", /vocational/i],
];
const COLLEGE_STREAMS = [
  ["medical", /mbbs|bds|nursing|\bgnm\b|\banm\b|pharm|physio|\bbpt\b|bams|bhms|medical|dmlt|paramedic|health/i],
  ["law", /\bllb\b|\bll\.?\s?m\b|\blaw\b/i],
  ["design_media", /b\.?\s?des|m\.?\s?des|design|fashion|journalism|mass\s*comm|media|\bfilm|animation|fine\s*arts?|\bbfa\b|architecture|b\.?\s?arch/i],
  ["engineering", /b\.?\s?tech|m\.?\s?tech|\bb\.\s?e\b|\bbe\b|engineering|polytechnic|\bbca\b|\bmca\b|computer|information\s+technology|\bit\b|\biti\b/i],
  ["management", /\bbba\b|\bmba\b|pgdm|\bbms\b|management/i],
  ["commerce", /b\.?\s?com|m\.?\s?com|commerce|\bca\b|account|finance|banking|economics/i],
  ["science", /b\.?\s?sc|m\.?\s?sc|science|physics|chemistry|math|biology|biotech|statistics/i],
  ["arts", /\bb\.\s?a\b|\bba\b|\bm\.\s?a\b|\barts?\b|humanities|history|political|english|psychology|sociology|b\.?\s?ed/i],
];

export function streamFromProfile(data, stage, today = new Date()) {
  if (!stage || stage === "school_8_10") return null;
  const levels = educationLevels(data.education || []);
  if (stage === "school_11_12") {
    const s12 = levels.filter((l) => l.level === "s12").map((l) => l.text).join(" ");
    return (SCHOOL_STREAMS.find(([, re]) => re.test(s12)) || [null])[0];
  }
  const higher = levels.filter((l) => l.level === "pg" || l.level === "ug").sort((a, b) => RANK[b.level] - RANK[a.level] || (b.year || 0) - (a.year || 0));
  for (const l of higher) {
    const hit = COLLEGE_STREAMS.find(([, re]) => re.test(l.text));
    if (hit) return hit[0];
  }
  return higher.length ? "other" : null;
}

// ---- details form <- My Account ------------------------------------------------------
const digits = (v) => String(v ?? "").replace(/\D+/g, "");
function mobileOf(about) {
  let d = digits(about.phoneNo || about.phone || about.mobile || about.phoneNumber || about.phonenumber);
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : "";
}
const STATE_ALIASES = { orissa: "Odisha", pondicherry: "Puducherry", "new delhi": "Delhi", "delhi ncr": "Delhi", ncr: "Delhi", mp: "Madhya Pradesh", up: "Uttar Pradesh", ap: "Andhra Pradesh", uk: "Uttarakhand", "j&k": "Jammu and Kashmir", "jammu & kashmir": "Jammu and Kashmir" };
export function matchState(text, states = []) {
  const t = clean(text).toLowerCase();
  if (!t) return "";
  const alias = STATE_ALIASES[t];
  return states.find((s) => s.toLowerCase() === t) || (alias && states.includes(alias) ? alias : "") || "";
}

// What the Findme details form can take from a user_profile document:
// { name, mobile, stage, stream, state, city } ("" or null when missing).
export function profileToDetails(profile, { states = [], today = new Date() } = {}) {
  const data = readProfile(profile || {});
  const a = data.about;
  const name = clean([a.firstName, a.lastName].filter(Boolean).join(" ")) || clean(a.full_name);
  const stage = stageFromProfile(data, today);
  const present = data.address.present && typeof data.address.present === "object" ? data.address.present : {};
  return {
    name,
    mobile: mobileOf(a),
    stage,
    stream: streamFromProfile(data, stage, today),
    state: matchState(present.state, states),
    city: clean(present.city).slice(0, 60),
  };
}

// ---- details form -> My Account (only fields My Account doesn't have yet) -------------
const nowIso = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
const isMap = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// profile: the user_profile document, or null when there isn't one.
// Returns null (nothing to add), or
//   { kind: "update", patch, fields }  for updateDoc (field paths)
//   { kind: "create", data, fields }   for setDoc of a new profile
export function accountSaveFromDetails(profile, details, { email, now = new Date() } = {}) {
  const d = details || {};
  const name = clean(d.name);
  const mobile = /^[6-9]\d{9}$/.test(d.mobile || "") ? d.mobile : "";
  const state = d.state && d.state !== "Outside India" ? d.state : "";
  const city = clean(d.city).slice(0, 60);
  const parts = name.split(" ").filter(Boolean);
  const first = parts[0] || "";
  const last = parts.slice(1).join(" ");
  const at = nowIso(now);
  if (!profile) {
    const fields = [name && "name", mobile && "mobile", state && "state", city && "city"].filter(Boolean);
    if (!fields.length) return null;
    const empty = { address: "", city: "", state: "", zip: "" };
    return {
      kind: "create",
      fields,
      data: {
        about: { email: email || "", firstName: first, lastName: last, phoneNo: mobile },
        address: { present: { ...empty, state, city }, permanent: { ...empty } },
        audit_fields: { createdAt: at, createdBy: email || "", updatedAt: "", updatedBy: "" },
        remark: null,
        preferences: [],
      },
    };
  }
  const about = isMap(profile.about) ? profile.about : {};
  const patch = {};
  const fields = [];
  const aboutPath = (k, v) => {
    if (isMap(profile.about)) patch[`about.${k}`] = v;
    else patch.about = { ...(patch.about || {}), [k]: v };
  };
  if (name && !clean(about.firstName) && !clean(about.full_name)) {
    aboutPath("firstName", first);
    aboutPath("lastName", last);
    fields.push("name");
  }
  if (mobile && !mobileOf(about)) {
    aboutPath("phoneNo", mobile);
    fields.push("mobile");
  }
  const address = profile.address;
  const present = isMap(address) && isMap(address.present) ? address.present : null;
  const addState = state && !(present && clean(present.state));
  const addCity = city && !(present && clean(present.city));
  if (addState || addCity) {
    if (present) {
      if (addState) patch["address.present.state"] = state;
      if (addCity) patch["address.present.city"] = city;
    } else {
      const next = { address: "", city: addCity ? city : "", state: addState ? state : "", zip: "" };
      if (isMap(address)) patch["address.present"] = next;
      else patch.address = { present: next };
    }
    if (addState) fields.push("state");
    if (addCity) fields.push("city");
  }
  if (!fields.length) return null;
  patch["audit_fields.updatedAt"] = at;
  patch["audit_fields.updatedBy"] = email || "";
  if (!isMap(profile.audit_fields)) {
    delete patch["audit_fields.updatedAt"];
    delete patch["audit_fields.updatedBy"];
    patch.audit_fields = { createdAt: at, createdBy: email || "", updatedAt: at, updatedBy: email || "" };
  }
  return { kind: "update", patch, fields };
}

// ---- Quick Findme evidence ------------------------------------------------------------
// Build { sum, exp } evidence plus the facts used (for report reasons).
export function profileToEvidence(data) {
  const sum = {};
  const exp = {};
  const facts = []; // { why, w } used to explain the result
  const add = (w, strength = 1) => {
    for (const [d, v] of Object.entries(w)) {
      sum[d] = (sum[d] || 0) + v * strength;
      exp[d] = (exp[d] || 0) + Math.abs(v) * strength;
    }
  };

  // Skills (strongest signal: these are things the user actually built)
  const skillText = (data.skills || []).join(" , ");
  const usedSkillRules = new Set();
  for (const sk of data.skills || []) {
    for (const rule of SKILL_RULES) {
      if (hits(sk, rule.terms) && !usedSkillRules.has(rule.why)) {
        add(rule.w, 1);
        facts.push({ why: rule.why, w: rule.w, source: "skill" });
        usedSkillRules.add(rule.why);
      }
    }
  }

  // Education / degree
  const usedDegRules = new Set();
  for (const edu of data.education || []) {
    const text = [edu.degree, edu.institution, edu.stream, edu.field].filter(Boolean).join(" ");
    for (const rule of DEGREE_RULES) {
      if (hits(text, rule.terms) && !usedDegRules.has(rule.why)) {
        add(rule.w, 0.9);
        facts.push({ why: rule.why, w: rule.w, source: "education" });
        usedDegRules.add(rule.why);
      }
    }
  }

  // Job titles, projects and the headline: the same skill rules, weaker, and
  // only for areas the skills list didn't already cover.
  const workTexts = [
    ...(data.experience || []).map((x) => ({ source: "experience", text: [x.jobTitle, x.role, x.jobDescription].filter(Boolean).join(" ") })),
    ...(data.projects || []).map((p) => ({ source: "projects", text: [p.title, (Array.isArray(p.techStack) ? p.techStack : []).join(" "), p.description].filter(Boolean).join(" ") })),
    { source: "headline", text: data.headline || "" },
  ].filter((x) => clean(x.text));
  for (const { source, text } of workTexts) {
    for (const rule of SKILL_RULES) {
      if (hits(text, rule.terms) && !usedSkillRules.has(rule.why)) {
        add(rule.w, WORK_STRENGTH);
        facts.push({ why: rule.why.replace(/ skills$/, " work"), w: rule.w, source });
        usedSkillRules.add(rule.why);
      }
    }
  }

  // Experience: a mild maturity nudge
  if ((data.experience || []).length) {
    add(EXPERIENCE_HINTS, 0.8);
    facts.push({ why: "your work experience", w: EXPERIENCE_HINTS, source: "experience" });
  }

  // A previous detailed Findme result is the strongest prior we have
  if (data.prior && Array.isArray(data.prior.top)) {
    facts.push({ why: "your earlier detailed Findme result", w: {}, source: "prior", top: data.prior.top });
  }

  return { sum, exp, facts, skillText };
}

// ---- Firestore loader (browser only) -----------------------------------------------
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

// Returns { signedIn, email, data, profile, hasProfile } or { signedIn:false }.
// Never throws. Pass the user when it is already known (right after a login
// the shared getCurrentUser() still remembers the earlier answer).
export async function loadProfile({ user = null } = {}) {
  const COMMON = "/staticfiles/mainfiles/platform/common.js?v=20261001";
  try {
    const common = await import(COMMON);
    if (!(await common.firebaseReady(4000))) return { signedIn: false, reason: "offline" };
    if (!user) user = await common.getCurrentUser();
    if (!user || !user.email || user.isAnonymous) return { signedIn: false, reason: "no_user" };
    const email = user.email;
    const getDocSafe = async (coll, id) => {
      try {
        const snap = await withTimeout(window.getDoc(window.doc(window.db, coll, id)), 6000);
        return snap && snap.exists && snap.exists() ? snap.data() : null;
      } catch (_) {
        return null;
      }
    };
    const [profile, smart, assessment] = await Promise.all([
      getDocSafe("user_profile", email),
      getDocSafe("smart_profiles", email),
      getDocSafe("user_assessment_results", email),
    ]);
    const data = readProfile(profile || {}, smart || {}, assessment);
    return { signedIn: true, email, data, profile: profile || null, hasProfile: !!profile };
  } catch (err) {
    return { signedIn: false, reason: "error", error: err.message };
  }
}

// How much usable signal did we get? Drives the "not enough in your
// account" message vs a real quick report.
export function hasEnoughSignal(dims, evidence, data) {
  if (data?.prior && Array.isArray(data.prior.top) && data.prior.top.length) return true;
  const measured = dims.filter((d) => (evidence.exp[d] || 0) > 0.5).length;
  const entries = (data?.skills?.length || 0) + (data?.education?.length || 0) + (data?.projects?.length || 0) + (data?.experience?.length || 0);
  return measured >= 4 && entries > 0;
}
