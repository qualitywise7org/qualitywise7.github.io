// ============================================================
// Reads a CV's text and finds the profile details in it. No AI: fixed rules.
//
// Input: the CV as lines of text in reading order (account-cv-text.js makes
// them from a PDF or Word file; link targets are appended to the line they
// sit on). Output: what was found, for the review screen. Nothing here is
// saved; the user confirms every item first.
//
// How it works:
//   1. Split the lines into sections by their headings (Education, Projects ...).
//   2. Name, contact details and links come from the whole text, the name from
//      the first lines.
//   3. Skills: the skills section, plus known skill names anywhere.
//   4. Education entries start at each degree or school line; experience and
//      project entries are a header line (title, company, dates) followed by
//      bullet points.
// Pure ES module: no DOM, no network.
// ============================================================
import { canonicalSkill, skillsInText } from "/staticfiles/mainfiles/myaccount/profile/account-skills.js";
import { INDIAN_STATES, normalizeUrl } from "/staticfiles/mainfiles/myaccount/profile/account-model.js";

const MAX_ENTRIES = 8;
const MAX_SKILLS = 40;

// ---- headings -----------------------------------------------------------------
const HEADINGS = {
  summary: ["summary", "professional summary", "profile", "profile summary", "career objective", "objective", "about", "about me",
    "career summary", "personal statement", "overview", "introduction", "professional profile", "career profile"],
  education: ["education", "educational qualification", "educational qualifications", "academic qualification", "academic qualifications",
    "academics", "academic details", "academic background", "educational background", "education details", "qualifications",
    "qualification", "education and training", "academic profile", "scholastic profile", "educational details", "education and qualifications",
    "education qualification", "education qualifications", "qualification details", "academic record", "academic credentials",
    "educational profile", "academic qualification and achievements"],
  experience: ["experience", "work experience", "professional experience", "employment", "employment history", "work history",
    "internship", "internships", "internship experience", "experience and internships", "relevant experience", "industrial experience",
    "industrial training", "professional background", "career history", "job experience", "work and internships", "internships and experience",
    "internships and trainings", "trainings and internships", "experience details", "experiences"],
  projects: ["projects", "project", "academic projects", "personal projects", "key projects", "major projects", "projects undertaken",
    "project work", "project details", "technical projects", "selected projects", "side projects", "project experience", "mini projects",
    "major project", "minor project", "minor projects", "projects and research", "notable projects", "college projects"],
  skills: ["skills", "technical skills", "key skills", "core skills", "skill set", "skillset", "skills and abilities", "technologies",
    "tech stack", "tools and technologies", "technical expertise", "areas of expertise", "core competencies", "competencies", "it skills",
    "computer skills", "soft skills", "programming skills", "technical proficiency", "expertise", "languages and tools", "software skills",
    "skills and tools", "technical skill", "skill", "key skills and tools", "skills summary", "professional skills", "computer proficiency"],
  other: ["certifications", "certification", "certificates", "courses", "online courses", "certifications and courses", "achievements",
    "awards", "awards and achievements", "achievements and awards", "honors", "honours", "accomplishments", "hobbies", "interests",
    "hobbies and interests", "languages", "languages known", "declaration", "personal details", "personal information", "personal profile",
    "extra curricular activities", "extracurricular activities", "co curricular activities", "positions of responsibility", "leadership",
    "volunteering", "volunteer experience", "references", "contact", "contact details", "contact information", "publications", "research",
    "workshops", "seminars", "strengths", "activities", "responsibilities", "training and certifications", "trainings", "training",
    "workshops and seminars", "extra curricular", "co curricular", "position of responsibility", "social work", "other details",
    "personal data", "personal particulars", "bio data", "biodata", "family details", "place", "date"],
};
// Hindi headings (matched as written, before the English clean-up below)
const HINDI_HEADINGS = {
  summary: ["उद्देश्य", "करियर उद्देश्य", "सारांश", "परिचय"],
  education: ["शिक्षा", "शैक्षणिक योग्यता", "शैक्षिक योग्यता", "शैक्षणिक विवरण", "योग्यता"],
  experience: ["अनुभव", "कार्य अनुभव", "कार्यानुभव", "रोजगार"],
  projects: ["परियोजना", "परियोजनाएं", "परियोजनाएँ", "प्रोजेक्ट"],
  skills: ["कौशल", "तकनीकी कौशल", "दक्षता"],
  other: ["व्यक्तिगत विवरण", "व्यक्तिगत जानकारी", "घोषणा", "रुचियां", "रुचियाँ", "भाषाएं", "भाषाएँ", "प्रमाणपत्र", "उपलब्धियां", "उपलब्धियाँ"],
};
// Words that mark a section in headings we don't know word for word
// ("ACADEMIC CREDENTIALS", "Professional Journey"). Only used for lines that
// look like headings: bold or larger, or short and in capitals.
const FUZZY_HEADINGS = [
  ["education", /\b(educat\w*|academ\w*|qualification\w*|schooling|studies)\b/],
  ["experience", /\b(experiences?|employment|work(ed)?|career|internships?|journey)\b/],
  ["projects", /\b(projects?|built|portfolio)\b/],
  ["skills", /\b(skills?|technolog\w*|toolkit|tools|competenc\w*|expertise|stack|proficienc\w*)\b/],
  ["summary", /\b(summary|objective|about me|profile)\b/],
];
const DECLARATION_RE = /^(?:i\s+)?(?:do\s+)?hereby\s+(?:declare|certify|affirm)|^declaration\b/i;
const HEADING_OF = new Map();
for (const [key, list] of Object.entries(HEADINGS)) for (const h of list) HEADING_OF.set(h, key);
for (const [key, list] of Object.entries(HINDI_HEADINGS)) for (const h of list) HEADING_OF.set(h, key);

const headingKeyOf = (text) => {
  let t = text.replace(/^[^\p{L}]+/u, "").replace(/[\s:：–—\-|•.।]+$/u, "").trim();
  if (/^(?:\p{L}\s){2,}\p{L}$/u.test(t)) t = t.replace(/\s/g, "");
  if (!t || t.length > 45) return null;
  if (HEADING_OF.has(t)) return HEADING_OF.get(t); // Hindi, as written
  const k = t.toLowerCase().replace(/&/g, " and ").replace(/[-/]/g, " ").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  return HEADING_OF.get(k) || null;
};

// A heading line, or "Skills: Java, Python" (heading with content after it).
function heading(line) {
  const key = headingKeyOf(line);
  if (key) return { key, rest: "" };
  const m = /^([^:：|]{3,40}?)\s*(?:[:：]|\s\|\s)\s*(.+)$/u.exec(line);
  if (m) {
    const k = headingKeyOf(m[1]);
    // "Place: Indore" / "Date: ..." under a declaration: a section end, not content
    if (k && /^(place|date)$/i.test(m[1].trim())) return { key: "other", rest: "" };
    if (k) return { key: k, rest: m[2].trim() };
  }
  if (DECLARATION_RE.test(line)) return { key: "other", rest: "" };
  return null;
}

// A heading we only know from how it looks: on its own line, short, no digits,
// and bold / larger than the body text, or in capitals. Returns a section key,
// "other" for a styled heading of an unknown section, or null.
function styledHeading(line, item) {
  const t = line.replace(/^[^\p{L}]+/u, "").replace(/[\s:：–—\-|•.]+$/u, "").trim();
  if (!t || /\s\|\s/.test(line) || /[\d@/,]/.test(t) || words(t) > 5 || t.length > 45) return null;
  const caps = t === t.toUpperCase() && /\p{Lu}/u.test(t);
  const strong = !!(item && (item.bold || item.big));
  // "Teaching Experience", "Technical Skills": short, every word capitalised, ending in a section word
  const titled = words(t) <= 3 && t.split(/\s+/).every((w) => /^(\p{Lu}|&|and$|of$|in$)/u.test(w));
  if (titled && !strong && !caps) {
    const last = t.toLowerCase().split(/\s+/).pop();
    for (const [key, re] of FUZZY_HEADINGS) if (re.test(last) && !/^(work|built|profile|journey|career|tools)$/.test(last)) return key;
    return null;
  }
  if (!(strong || (caps && words(t) <= 4))) return null;
  const k = t.toLowerCase().replace(/&/g, " and ");
  // "PROJECT MANAGER" or "ACME TECHNOLOGIES" are entry lines, not headings; a heading
  // with such a word ends with the section word ("NURSING SKILLS", "KEY PROJECTS")
  const job = ROLE_RE.test(t) || COMPANY_RE.test(t);
  const last = k.split(/\s+/).pop();
  for (const [key, re] of FUZZY_HEADINGS) if (job ? re.test(last) : re.test(k)) return key;
  return strong && caps && !job ? "other" : null;
}

// ---- text helpers ------------------------------------------------------------------
const tidy = (s) => String(s || "")
  .replace(/[\u200B-\u200D\uFEFF\uFFFD]/g, "")
  .replace(/\u00A0/g, " ")
  // Word's Symbol-font bullets live in the private-use area: keep them as bullets,
  // and drop the other private-use characters (icon fonts: phone, mail, LinkedIn ...)
  .replace(/^\s*[\uF0B7\uF0A7\uF0D8\uF076\uF0FC\uF0A8\uF0A4\uF0D9\uF0AE]\s*/u, "• ")
  .replace(/[\uE000-\uF8FF]/g, " ")
  .replace(/[\u{1F300}-\u{1FAFF}\u260E\u2706\u2709]\uFE0F?/gu, " ")
  // dot leaders: "Acme Ltd ........ Pune"
  .replace(/\s*(?:[.·…]\s*){4,}\s*/g, " | ")
  // letter-spaced capitals: "E X P E R I E N C E"
  .replace(/(?<![\p{L}\p{N}])(?:\p{Lu} ){3,}\p{Lu}(?![\p{L}\p{N}])/gu, (m) => m.replace(/ /g, ""))
  .replace(/\uFB01/g, "fi").replace(/\uFB02/g, "fl").replace(/\uFB00/g, "ff")
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/^\s*['"`]+(?=\p{L})/u, "") // OCR noise before the first letter
  .replace(/\s+/g, " ")
  .trim();
const words = (s) => s.split(/\s+/).filter(Boolean).length;
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s.'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const clip = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") : s);

// (« » © ¢ ° are how OCR often reads a round bullet)
const BULLET = /^(?:[«»©¢°](?=\s)|[\u2022\u2023\u25E6\u2043\u2219\u25CF\u25CB\u25AA\u25AB\u25A0\u25A1\u25B8\u25BA\u25B6\u25C6\u25C7\u27A2\u27A4\u2794\u2192\u21D2\u2713\u2714\u2756\u2605\u2606\u2666\uF0B7\uF0A7\uF0D8\uF076\uF0FC\uF0A8*·•>]|[-–—](?=\s)|\d{1,2}[.)](?=\s))\s*/u;
const isBullet = (l) => BULLET.test(l);
const stripBullet = (l) => l.replace(BULLET, "").trim();

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'(),|]+|\b(?:[a-z0-9-]+\.)*(?:linkedin\.com|github\.com|github\.io|twitter\.com|x\.com|leetcode\.com|instagram\.com|vercel\.app|netlify\.app|herokuapp\.com|web\.app|firebaseapp\.com)(?:\/[^\s<>"'(),|]*)?/gi;
const urlsIn = (s) => (s.match(URL_RE) || []).map((u) => u.replace(/[.,;:)\]]+$/, ""));
const withoutUrls = (s) => s.replace(URL_RE, " ").replace(/\s+/g, " ").trim();

// ---- dates --------------------------------------------------------------------------
const MON = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const D1 = `(?:${MON}\\.?\\s*'?\\s*\\d{2,4}|\\d{1,2}\\s*[/.-]\\s*(?:19|20)\\d{2}|(?:19|20)\\d{2})`;
const END = `(?:${D1}|present|current(?:ly)?|now|ongoing|till\\s+date|to\\s+date|today|date)`;
const RANGE_RE = new RegExp(`(${D1})\\s*(?:-|–|—|to|till|until|~|→)\\s*(${END})`, "i");
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function parseOneDate(s, now) {
  const t = s.toLowerCase().trim();
  if (/^(present|current|currently|now|ongoing|till date|to date|today|date)$/.test(t)) return { current: true };
  let m = new RegExp(`^(${MON})\\.?\\s*'?\\s*(\\d{2,4})$`, "i").exec(t);
  if (m) {
    let y = +m[2];
    if (m[2].length === 2) y = y <= (now.getUTCFullYear() % 100) + 1 ? 2000 + y : 1900 + y;
    return { y, m: MONTHS.indexOf(m[1].slice(0, 3)) + 1 };
  }
  m = /^(\d{1,2})\s*[/.-]\s*(\d{4})$/.exec(t);
  if (m && +m[1] >= 1 && +m[1] <= 12) return { y: +m[2], m: +m[1] };
  m = /^(\d{4})$/.exec(t);
  if (m) return { y: +m[1], m: 1 };
  return null;
}
const pad = (n) => String(n).padStart(2, "0");

// The first date range in a text: { start, end, current, text } with YYYY-MM-DD dates.
const SINCE_RE = new RegExp(`\\b(?:since|from|w\\.?e\\.?f\\.?)\\s+(${D1})(?!\\s*(?:-|–|—|to|till|until)\\s*\\S)`, "i");
const SHORT_YEARS_RE = /\b((?:19|20)\d{2})\s*[-–—]\s*(\d{2})\b(?![\d/.-])/;
export function findRange(text, now = new Date()) {
  const m = RANGE_RE.exec(text);
  if (!m) {
    // "Since Jan 2021", "From 2022" -> still there
    const s = SINCE_RE.exec(text);
    if (s) {
      const a = parseOneDate(s[1], now);
      if (a && !a.current) return { start: `${a.y}-${pad(a.m)}-01`, end: "", current: true, text: s[0] };
    }
    // "2019-23"
    const y = SHORT_YEARS_RE.exec(text);
    if (y) {
      const start = +y[1];
      const end = Math.floor(start / 100) * 100 + +y[2];
      if (end >= start && end - start <= 10) return { start: `${start}-01-01`, end: `${end}-01-01`, current: false, text: y[0] };
    }
    return null;
  }
  const a = parseOneDate(m[1], now);
  const b = parseOneDate(m[2], now);
  if (!a || !b || a.current) return null;
  const start = `${a.y}-${pad(a.m)}-01`;
  const end = b.current ? "" : `${b.y}-${pad(b.m)}-01`;
  if (end && end < start) return null;
  return { start, end, current: !!b.current, text: m[0] };
}

function parseDob(s) {
  const t = s.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/, "$1");
  let m = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/.exec(t);
  if (m) return valid(+m[3], +m[2], +m[1]);
  m = new RegExp(`^(\\d{1,2})[\\s.\\-/]*(${MON})[a-z]*[\\s.,\\-/]*(\\d{4})$`, "i").exec(t);
  if (m) return valid(+m[3], MONTHS.indexOf(m[2].slice(0, 3)) + 1, +m[1]);
  m = new RegExp(`^(${MON})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$`, "i").exec(t);
  if (m) return valid(+m[3], MONTHS.indexOf(m[1].slice(0, 3)) + 1, +m[2]);
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return valid(+m[1], +m[2], +m[3]);
  return "";
  function valid(y, mo, d) {
    if (y < 1920 || y > 2030 || mo < 1 || mo > 12 || d < 1 || d > 31) return "";
    const iso = `${y}-${pad(mo)}-${pad(d)}`;
    const back = new Date(iso + "T00:00:00Z");
    return back.getUTCDate() === d ? iso : "";
  }
}

// ---- contact details ---------------------------------------------------------------
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

// Lines that hold other numbers (Aadhaar, PAN, bank account, PIN) are skipped,
// and a line labelled as a phone is preferred.
const NOT_PHONE_LINE = /\b(aadhaa?r|uid|pan\b|passport|account|a\/c|ifsc|pin\s*code|pincode|roll\s*no|registration|reg\.?\s*no|enrol?lment)\b/i;
const PHONE_LINE = /\b(mobile|mob|phone|ph|contact|cell|whatsapp|tel)\b|^\s*m\s*[:.]|📞/i;
function findPhone(text) {
  const re = /(?<![\d])(\+?\d[\d\s().-]{8,16}\d)(?![\d])/g;
  const found = [];
  for (const line of String(text).split("\n")) {
    if (NOT_PHONE_LINE.test(line)) continue;
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(line))) {
      let d = m[1].replace(/\D/g, "");
      if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
      else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
      if (/^[6-9]\d{9}$/.test(d)) found.push({ d, labelled: PHONE_LINE.test(line) });
    }
  }
  return (found.find((f) => f.labelled) || found[0] || { d: "" }).d;
}

const NOT_NAME = /\b(resume|résumé|curriculum|vitae|cv|biodata|bio-data|profile|email|e-mail|phone|mobile|address|contact|linkedin|github|summary|objective|engineer|developer|student|intern|manager|analyst|designer|india|university|college|institute|school|name|father|mother|husband|wife|spouse|guardian|son|daughter|declaration|personal|details|information|date|place|birth|nationality|marital|status|religion|caste|category|gender|sex|hobbies|languages|known|permanent|present|sir|madam|dear|respected|signature)\b/i;
function looksLikeName(s) {
  if (s.length < 3 || s.length > 40 || /[\d@/:|,]/.test(s) || NOT_NAME.test(s) || heading(s)) return false;
  const w = s.split(/\s+/);
  return w.length >= 2 && w.length <= 4 && w.every((x) => /^[\p{L}][\p{L}\p{M}.'-]*$/u.test(x));
}

// items: the first lines as { text, size } (size 0 when unknown)
function findName(items, email) {
  const texts = items.map((x) => x.text);
  for (const l of texts) {
    const m = /^(?:full\s+|candidate'?s?\s+|applicant'?s?\s+)?name(?:\s+of\s+(?:the\s+)?(?:candidate|applicant))?\s*[:\-|]\s*(.+)$/i.exec(l);
    if (m && looksLikeName(m[1].trim())) return fixCase(m[1].trim());
    const of = /^(?:resume|résumé|cv|curriculum\s+vitae|bio-?\s?data)\s+(?:of|for)\s*[:\-]?\s*(.+)$/i.exec(l);
    if (of && looksLikeName(of[1].trim())) return fixCase(of[1].trim());
  }
  // With font sizes (PDF), the name is the biggest name-like text near the top;
  // look further down too, because a sidebar can come before it.
  const sized = items.some((x) => x.size);
  const candidates = [];
  items.slice(0, sized ? 30 : 8).forEach((x, i) => {
    for (const seg of withoutUrls(x.text).split(/\s[|•·]\s|\s{2,}|\t|,/)) {
      const s = seg.trim();
      if (looksLikeName(s) && !isPlace(s)) candidates.push({ s, i, size: x.size || 0 });
    }
  });
  if (candidates.length) {
    const biggest = candidates.reduce((a, b) => (b.size > a.size ? b : a));
    const firstNear = candidates.find((c) => c.i < 8) || candidates[0];
    return fixCase((biggest.size > firstNear.size * 1.2 ? biggest : firstNear).s);
  }
  // last resort: "rahul.kumar@gmail.com" -> "Rahul Kumar"
  const local = String(email || "").split("@")[0].replace(/\d+/g, "");
  const parts = local.split(/[._-]+/).filter((p) => /^[a-z]{2,}$/i.test(p));
  return parts.length >= 2 && parts.length <= 3 ? titleCase(parts.join(" ")) : "";
}
// "Madhya Pradesh", "Navi Mumbai": places, not names
const isPlace = (s) => {
  const t = s.trim().toLowerCase().replace(/\s+/g, " ");
  return INDIAN_STATES.some((x) => x.toLowerCase() === t) || PLACE_RE.test(t);
};
const fixCase = (s) => (s === s.toUpperCase() || s === s.toLowerCase() ? titleCase(s) : s);

const STATE_RE = new RegExp(`\\b(${INDIAN_STATES.map((s) => s.replace(/ /g, "\\s+")).join("|")}|UP|MP|AP)\\b`, "i");
const STATE_SHORT = { up: "Uttar Pradesh", mp: "Madhya Pradesh", ap: "Andhra Pradesh" };

function findAddress(lines) {
  for (const l of lines) {
    const m = /^(?:current\s+|present\s+|permanent\s+|residential\s+|postal\s+|home\s+)?address\s*[:\-]\s*(.+)$/i.exec(l);
    if (!m) continue;
    const text = m[1].trim();
    const zip = (/\b[1-9]\d{5}\b/.exec(text) || [""])[0];
    const sm = STATE_RE.exec(text);
    const state = sm ? (STATE_SHORT[sm[1].toLowerCase()] || INDIAN_STATES.find((x) => x.toLowerCase() === sm[1].toLowerCase().replace(/\s+/g, " ")) || sm[1]) : "";
    const parts = text.split(",").map((p) => p.replace(zip, "").replace(STATE_RE, "").replace(/[\s,–-]+$/, "").replace(/^[\s,–-]+/, "").trim()).filter(Boolean);
    const city = parts.length > 1 ? parts.pop() : "";
    return { address: parts.join(", "), city, state, zip };
  }
  return null;
}

// ---- links ----------------------------------------------------------------------------
const NOT_PORTFOLIO = /(^|\.)(google\.com|gmail\.com|coursera\.org|udemy\.com|credly\.com|linkedin\.com|github\.com|twitter\.com|x\.com|leetcode\.com|instagram\.com|youtube\.com|youtu\.be|hackerrank\.com|codechef\.com|codeforces\.com|geeksforgeeks\.org|nptel\.ac\.in|forms\.gle|bit\.ly)$/i;

function classify(raw) {
  const url = normalizeUrl(raw);
  if (!url) return null;
  let u;
  try { u = new URL(url); } catch (_) { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const segs = u.pathname.split("/").filter(Boolean);
  if (host.endsWith("linkedin.com")) return segs[0] === "in" && segs[1] ? { kind: "linkedin", url: `https://www.linkedin.com/in/${segs[1]}` } : null;
  if (host === "github.com") {
    if (!segs[0] || ["orgs", "features", "about", "topics", "settings"].includes(segs[0])) return null;
    const profile = `https://github.com/${segs[0]}`;
    return segs[1] ? { kind: "repo", url: `https://github.com/${segs[0]}/${segs[1].replace(/\.git$/, "")}`, profile } : { kind: "github", url: profile };
  }
  if (host === "twitter.com" || host === "x.com") return segs[0] && !["intent", "share", "home", "i", "search"].includes(segs[0]) ? { kind: "twitter", url: `https://x.com/${segs[0]}` } : null;
  if (host === "leetcode.com") {
    if (segs[0] === "u" && segs[1]) return { kind: "leetcode", url: `https://leetcode.com/u/${segs[1]}` };
    return segs[0] && !["problems", "contest", "discuss", "explore", "problemset"].includes(segs[0]) ? { kind: "leetcode", url: `https://leetcode.com/u/${segs[0]}` } : null;
  }
  if (host === "instagram.com") return segs[0] && !["p", "reel", "explore"].includes(segs[0]) ? { kind: "instagram", url: `https://www.instagram.com/${segs[0]}` } : null;
  if (NOT_PORTFOLIO.test(host)) return null;
  return { kind: "web", url };
}

function findLinks(sections, allLines) {
  const links = { linkedin: "", github: "", twitter: "", leetcode: "", instagram: "", portfolio: "" };
  let repoOwner = "";
  for (const line of allLines) {
    for (const raw of urlsIn(line)) {
      const c = classify(raw);
      if (!c) continue;
      if (c.kind === "repo") { repoOwner ||= c.profile; continue; }
      if (c.kind in links && !links[c.kind]) links[c.kind] = c.url;
    }
    const lab = /\b(?:portfolio|website|web\s*site|personal\s+site|blog)\s*[:\-]\s*(\S+)/i.exec(line);
    if (lab && !links.portfolio) {
      const c = classify(lab[1]);
      if (c && c.kind === "web") links.portfolio = c.url;
    }
  }
  if (!links.github && repoOwner) links.github = repoOwner;
  if (!links.portfolio) {
    // a plain web address near the top (contact area) is the portfolio;
    // addresses further down usually belong to a project or a certificate
    for (const line of [...sections.top, ...sections.summary].slice(0, 12)) {
      // also a bare "yourname.in" between the contact details
      const bare = line.split(/\s*[|·•,]\s*|\s{2,}/).map((s) => s.trim()).filter((s) => !s.includes("@") && /^[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)*\.(in|com|dev|me|io|co|site|tech|xyz|app|online|net|org|page)(\/\S*)?$/i.test(s));
      const c = [...urlsIn(line), ...bare].map(classify).find((x) => x && x.kind === "web");
      if (c) { links.portfolio = c.url; break; }
    }
  }
  return links;
}

// ---- skills ----------------------------------------------------------------------------
const LEVEL_WORDS = /\b(basic|basics|beginner|intermediate|advanced|expert|proficient|familiar|good|excellent|knowledge of|working knowledge|hands on|hands-on|exposure to|etc)\b\.?/gi;
function skillsFromSection(lines) {
  const out = [];
  for (const raw of lines) {
    let line = stripBullet(withoutUrls(raw))
      // ratings: "Java ★★★★☆", "Python - 80%", "Excel (4/5)"
      .replace(/[★☆✪✩⭐●○◉◯■□]{2,}/gu, " ")
      .replace(/\s*[-:–(]?\s*\d{1,3}\s*%\s*\)?/g, " ")
      .replace(/\s*\(?\b\d(?:\.\d)?\s*\/\s*(?:5|10)\b\)?/g, " ");
    const lab = /^([^:]{2,35}):\s*(.+)$/.exec(line);
    if (lab) line = lab[2];
    for (let tok of line.split(/\s*(?:[,;|•·●▪]|\s\/\s|\t|\s{2,}|\band\b)\s*/i)) {
      tok = tok.replace(/\(.*?\)/g, " ").replace(LEVEL_WORDS, " ").replace(/^[^\p{L}.#+]+|[^\p{L}\p{N}.#+)]+$/gu, "").replace(/\s+/g, " ").trim();
      if (!tok) continue;
      const canon = canonicalSkill(tok);
      if (canon) out.push(canon);
      else if (words(tok) <= 3 && tok.length <= 30 && /\p{L}/u.test(tok) && !heading(tok)) out.push(tok.length <= 4 ? tok : fixCase(tok));
      else out.push(...skillsInText(tok));
    }
  }
  return out;
}

// ---- entries: a header line followed by bullet points ------------------------------
const LINK_WORDS = /\b(github|git\s*hub|source\s*code|code|live\s*demo|live|demo|link|links|repo|repository|website|view|deployed|url|on|at|here|project)\b/gi;
const descLine = (l) => withoutUrls(l).replace(/[\s:–—-]+$/, "").trim();
const isLinkOnly = (l) => urlsIn(l).length > 0 && !withoutUrls(stripBullet(l)).replace(LINK_WORDS, "").replace(/[\s:\-–—|/()[\]]+/g, "");
const hasRange = (s) => RANGE_RE.test(s) || SINCE_RE.test(s) || SHORT_YEARS_RE.test(s);
function looksLikeHeader(line, next, afterBullet) {
  if (RANGE_RE.test(line)) return true;
  if ((SINCE_RE.test(line) || SHORT_YEARS_RE.test(line)) && line.length <= 80 && !/\.$/.test(line)) return true;
  if (line.length > 110) return false;
  if (/[.;]$/.test(line) && words(line) > 6) return false;
  if (/^[a-z]/.test(line)) return false;
  const piped = /\s[|–—]\s|\|/.test(line);
  const nextLeads = next && next !== BREAK && (isBullet(next) || hasRange(next));
  if (afterBullet) return piped || !!nextLeads;
  if (piped || (nextLeads && words(line) <= 14)) return true;
  return words(line) <= 8 && !/\.$/.test(line);
}

// BREAK marks a wider gap between lines in a PDF: a likely start of a new entry.
export const BREAK = "\u0000";

export function groupEntries(lines) {
  const entries = [];
  let cur = null;
  let afterBullet = false;
  let gap = false;
  const open = (head) => { cur = { head, body: [] }; entries.push(cur); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === BREAK) { gap = true; continue; }
    let j = i + 1;
    while (lines[j] === BREAK) j++;
    const next = lines[j];
    const afterGap = gap;
    gap = false;
    if (cur && isLinkOnly(line)) { cur.body.push(stripBullet(line)); continue; }
    // after a gap, a header-like line starts the next entry even below a bullet
    if (afterGap && cur && (cur.body.length || cur.head.length >= 2) && !isBullet(line) && looksLikeHeader(line, next, false)) { open([line]); afterBullet = false; continue; }
    if (isBullet(line)) {
      const t = stripBullet(line);
      if (!t) continue;
      if (!cur) open([]);
      cur.body.push(t);
      afterBullet = true;
      continue;
    }
    if (!cur) { open([line]); afterBullet = false; continue; }
    if (!cur.body.length) {
      // a header that already has its dates: another dated line is the next entry,
      // and a sentence is the description
      const dated = cur.head.some(hasRange);
      if (dated && hasRange(line) && !isBullet(line)) { open([line]); afterBullet = false; continue; }
      if (dated && words(line) > 6 && !hasRange(line)) { cur.body.push(line); afterBullet = false; continue; }
      if (cur.head.length < 3 && !(line.length > 110 || (/\.$/.test(line) && words(line) > 8))) cur.head.push(line);
      else { cur.body.push(line); afterBullet = false; }
      continue;
    }
    if (looksLikeHeader(line, next, afterBullet)) { open([line]); afterBullet = false; continue; }
    if (afterBullet || /^[a-z(]/.test(line)) cur.body[cur.body.length - 1] += " " + line;
    else cur.body.push(line);
  }
  return entries.filter((e) => e.head.length || e.body.length);
}

const SPLIT_SEGMENTS = /\s*(?:\||•|·|–|—|\s-\s|,|\s@\s|\bat\b)\s*/i;
const ROLE_RE = /\b(partner|nurse|doctor|physician|pharmacist|therapist|physiotherapist|dietitian|radiographer|midwife|clerk|cashier|salesman|salesperson|sales\s+executive|driver|electrician|fitter|welder|machinist|mechanic|plumber|carpenter|chef|cook|receptionist|guard|steward|waiter|housekeeping|storekeeper|accounts\s+assistant|data\s+entry|telecaller|caller|tellecaller|beautician|tailor|foreman|draughtsman|draftsman|surveyor|inspector|auditor|clerk|typist|stenographer|librarian|principal|professor|coach|trainer|instructor|nursing|staff|intern|internship|trainee|engineer|developer|programmer|analyst|manager|consultant|designer|executive|associate|lead|assistant|specialist|officer|administrator|architect|scientist|teacher|tutor|faculty|lecturer|coordinator|representative|technician|accountant|head|director|founder|co-founder|freelancer|volunteer|tester|sde|apprentice|researcher|writer|editor|marketer|strategist|supervisor|operator|agent|counsellor|counselor|advisor|ambassador|member|mentor)\b/i;
const COMPANY_RE = /\b(hospitals|clinic|clinics|healthcare|medicare|pharmacy|nursing\s+home|diagnostics|laboratories|showroom|dealers|distributors|agencies|and\s+co|sons|brothers|pvt|private|ltd|limited|llp|inc|corp|corporation|technologies|technology|tech|solutions|services|systems|software|labs|consulting|consultancy|infotech|infosys|tcs|wipro|accenture|cognizant|capgemini|hcl|deloitte|amazon|google|microsoft|flipkart|industries|enterprises|bank|group|company|foundation|ngo|agency|studio|studios|startup|ventures|global|international|hospital|institute|university|college|school|academy|digital|media|networks|motors|pharma|traders|trading|associates|exports|retail|stores|mart|logistics|finance|capital|insurance|hospitality|hotels|constructions|builders)\b/i;
const PLACE_RE = /^(remote|hybrid|on-?site|work from home|wfh|bangalore|bengaluru|mumbai|navi mumbai|delhi|new delhi|noida|greater noida|gurgaon|gurugram|hyderabad|pune|chennai|kolkata|ahmedabad|jaipur|indore|bhopal|lucknow|chandigarh|kochi|cochin|gwalior|nagpur|surat|vadodara|coimbatore|mysore|mysuru|thiruvananthapuram|trivandrum|visakhapatnam|vizag|patna|ranchi|bhubaneswar|dehradun|kanpur|nashik|mohali|india|usa|uk|singapore|dubai)(,?\s*(india|remote))?$/i;

function employmentTypeOf(text) {
  if (/\bintern(ship)?\b/i.test(text)) return "Internship";
  if (/\bfreelanc/i.test(text)) return "Freelance";
  if (/\bpart[- ]?time\b/i.test(text)) return "Part-time";
  if (/\bapprentice/i.test(text)) return "Apprenticeship";
  if (/\bcontract(ual)?\b/i.test(text)) return "Contract";
  if (/\bfull[- ]?time\b/i.test(text)) return "Full-time";
  return "";
}

function parseExperience(entry, now) {
  const headText = entry.head.join(" | ");
  const range = findRange(headText, now) || findRange([...entry.head, ...entry.body].join(" "), now);
  let rest = withoutUrls(range ? headText.replace(range.text, " ") : headText);
  rest = rest.replace(/\(\s*\)/g, " ").replace(/\b(duration|from|period)\s*:?/gi, " ");
  const segs = rest.split(SPLIT_SEGMENTS).map((s) => s.replace(/^[(\s]+|[)\s:]+$/g, "").trim()).filter((s) => s && /\p{L}/u.test(s));
  let location = "";
  const left = [];
  for (const s of segs) (PLACE_RE.test(s) && !location ? (location = s) : left.push(s));
  let title = left.find((s) => ROLE_RE.test(s) && !COMPANY_RE.test(s)) || left.find((s) => ROLE_RE.test(s)) || "";
  let company = left.find((s) => s !== title && COMPANY_RE.test(s)) || "";
  const others = left.filter((s) => s !== title && s !== company);
  if (!title && others.length) title = others.shift();
  if (!company && others.length) company = others.shift();
  if (!title && !company) return null;
  const desc = entry.body.filter((b) => !isLinkOnly(b)).map(descLine).filter(Boolean);
  return {
    jobTitle: clip(title, 100), companyName: clip(company, 120), employmentType: employmentTypeOf(headText), location,
    startDate: range ? range.start : "", endDate: range ? range.end : "", current: range ? range.current : false,
    jobDescription: clip(desc.join("\n"), 2000),
  };
}

const TECH_LINE = /^(?:tech(?:nolog(?:y|ies))?(?:\s*stack)?(?:\s*used)?|tools?(?:\s*(?:used|and\s+technologies))?|built\s+(?:with|using)|stack|skills\s+used|languages?\s+used|environment)\s*[:\-]\s*(.+)$/i;

function parseProject(entry, now) {
  const all = [...entry.head, ...entry.body];
  let repoUrl = "";
  let link = "";
  for (const raw of all.flatMap(urlsIn)) {
    const c = classify(raw);
    if (!c) continue;
    if (c.kind === "repo") repoUrl ||= c.url;
    else if (c.kind === "web") link ||= c.url;
  }
  let tech = [];
  const body = [];
  for (const l of entry.body) {
    if (isLinkOnly(l)) continue;
    const m = TECH_LINE.exec(withoutUrls(l));
    if (m) tech.push(...skillsFromSection([m[1]]));
    else if (descLine(l)) body.push(descLine(l));
  }
  const head = entry.head.map(withoutUrls);
  let title = "";
  let range = null;
  const extraHead = [];
  head.forEach((h, i) => {
    const r = findRange(h, now);
    if (r && !range) { range = r; h = h.replace(r.text, " "); }
    const m = TECH_LINE.exec(h);
    if (m) { tech.push(...skillsFromSection([m[1]])); return; }
    if (i === 0) {
      const paren = /\(([^)]*)\)/.exec(h);
      if (paren && skillsInText(paren[1]).length + (paren[1].includes(",") ? 1 : 0) >= 1) { tech.push(...skillsFromSection([paren[1]])); h = h.replace(paren[0], " "); }
      const segs = h.split(/\s*(?:\||:\s)\s*/).map((s) => s.trim()).filter(Boolean);
      title = segs.shift() || "";
      const dash = /^(.+?)\s+[–—-]\s+(.+)$/.exec(title);
      if (dash && (dash[2].includes(",") || canonicalSkill(dash[2]) || skillsInText(dash[2]).length >= 2)) { title = dash[1]; segs.unshift(dash[2]); }
      for (const s of segs) {
        const found = skillsFromSection([s]);
        if (s.includes(",") || canonicalSkill(s) || skillsInText(s).length) tech.push(...found);
        else if (!s.replace(LINK_WORDS, "").trim()) continue;
        else extraHead.push(s);
      }
    } else if (h.trim()) extraHead.push(h.trim());
  });
  title = title.replace(LINK_WORDS, " ").replace(/[[\](){}]/g, " ").replace(/\s+/g, " ").replace(/^[\s:–—-]+|[\s:–—-]+$/g, "").trim();
  if (!title && body.length && body[0].length <= 70) title = body.shift();
  if (!title || title.length < 2) return null;
  if (!tech.length) tech = skillsInText(all.map(withoutUrls).join(" ")).slice(0, 8);
  const description = [...extraHead.filter((x) => x.length > 25), ...body].filter(Boolean).join("\n");
  const ym = (d) => (d ? d.slice(0, 7) : "");
  return {
    title: clip(title, 100), description: clip(description, 2000), techStack: [...new Set(tech)].slice(0, 15),
    link, repoUrl, startDate: range ? ym(range.start) : "", endDate: range ? ym(range.end) : "",
  };
}

// ---- education ---------------------------------------------------------------------------
const DEGREE_RE = /\b(b\.?\s?tech|m\.?\s?tech|b\.?\s?sc|m\.?\s?sc|bca|mca|mba|bba|bms|b\.?\s?com|m\.?\s?com|ph\.?\s?d|diploma|bachelor'?s?|master'?s?|doctorate|b\.?\s?arch|m\.?\s?arch|b\.?\s?pharm|m\.?\s?pharm|d\.?\s?pharm|mbbs|bds|bams|bhms|llb|ll\.?\s?m|b\.?\s?ed|m\.?\s?ed|b\.?\s?des|m\.?\s?des|pgdm|pgdca|pg\s+diploma|post\s*graduat\w*|under\s*graduat\w*|graduation|iti|higher\s+secondary|senior\s+secondary|secondary\s+school|sslc|hsc|ssc|intermediate|matriculation|matric|class\s*(?:x|xii|10|12)(?:th)?|(?:10|12)th|xii(?:th)?|x(?:th)\b|std\.?\s*(?:x|xii|10|12)|cbse|icse|isc|puc|gnm|anm|dmlt|bmlt|b\.?\s?sc\.?\s+nursing|post\s+basic|pre[- ]?university|high\s+school|plus\s+two|bachelor\s+of\s+\w+|master\s+of\s+\w+)\b|\b10\s*\+\s*2\b/i;
const DIVISION_RE = /\b(first|second|third|1st|2nd|3rd)\s+(division|class)(?:\s+with\s+distinction)?\b|\bdistinction\b/i;
const SHORT_DEGREE_RE = /(?:^|[\s,(|])(B\.\s?E|M\.\s?E|B\.\s?A|M\.\s?A|B\.\s?S|M\.\s?S|BE|BA|MA|MS|BS)\.?(?=[\s,(|]|$)/;
const INST_RE = /\b(university|universit\w+|college|institute|institution|school|academy|govt\.?\s+iti|government\s+iti|ihm|aiims|iiser|niser|nift|nid|ignou|vidyalaya|vidyapeeth|vidyapith|iit|nit|iiit|bits|iim|polytechnic|campus|mahavidyalaya|kendriya|convent|gurukul|faculty of)\b/i;
const BOARD_RE = /^(cbse|icse|isc|state\s+board|[a-z]{2,4}\s*board|board|hsc|ssc|mp\s*board|up\s*board|rbse|bseb|pseb|gseb|wbbse|wbchse|nios)$/i;
const SCORE_RE = /(\d{1,2}(?:\.\d{1,2})?\s*(?:\/\s*10(?:\.0)?)?\s*(?:cgpa|cpi|gpa|sgpa))|((?:cgpa|cpi|gpa|sgpa|percentage|aggregate|score|marks)\s*[:\-]?\s*\d{1,3}(?:\.\d{1,2})?\s*(?:%|\/\s*10(?:\.0)?)?)|(\d{2,3}(?:\.\d{1,2})?\s*%)/i;
const hasDegree = (s) => DEGREE_RE.test(s) || SHORT_DEGREE_RE.test(s);
const YEAR_RE = /\b(19[5-9]\d|20\d{2})\b/g;

function groupEducation(lines) {
  const out = [];
  let cur = null;
  let gap = false;
  for (const raw of lines) {
    if (raw === BREAK) { gap = true; continue; }
    const line = stripBullet(raw);
    if (!line) continue;
    // a wide gap after a complete entry starts the next one
    if (gap && cur && cur.deg && cur.inst) cur = null;
    gap = false;
    const deg = hasDegree(line);
    const inst = INST_RE.test(line);
    if (!cur || (deg && cur.deg) || (inst && !deg && cur.inst && cur.deg)) { cur = { lines: [], deg: false, inst: false }; out.push(cur); }
    cur.lines.push(line);
    cur.deg ||= deg;
    cur.inst ||= inst;
  }
  return out;
}

function parseEducation(group, now) {
  const text = group.lines.join(" | ");
  const years = [];
  const t2 = text.replace(/\b(20\d{2})\s*[-–]\s*(\d{2})\b(?!\d)/g, (m, a, b) => `${a} - 20${b}`);
  let ym;
  YEAR_RE.lastIndex = 0;
  while ((ym = YEAR_RE.exec(t2))) years.push(+ym[1]);
  const maxYear = now.getUTCFullYear() + 8;
  const year = years.filter((y) => y <= maxYear).sort((a, b) => b - a)[0] || "";
  const sm = SCORE_RE.exec(text);
  const dm = sm ? null : DIVISION_RE.exec(text);
  const score = sm ? sm[0].replace(/\s+/g, " ").replace(/^(score|marks|percentage|aggregate)\s*[:\-]?\s*/i, "").trim() : dm ? titleCase(dm[0]) : "";
  const scrub = (s) => s.replace(SCORE_RE, " ").replace(DIVISION_RE, " ").replace(RANGE_RE, " ").replace(YEAR_RE, " ").replace(/\b(expected|pursuing|passed|completed|year\s+of\s+passing|batch)\b\s*:?/gi, " ")
    .replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/^[\s,|:–—-]+|[\s,|:–—(-]+$/g, "").trim();
  const segs = group.lines.flatMap((l) => withoutUrls(l).split(/\s*(?:\||•|·|–|—|\s-\s)\s*/)).flatMap((s) => (hasDegree(s) && !INST_RE.test(s) ? [s] : s.split(/\s*,\s*(?=[A-Z])/))).map(scrub).filter((s) => s && (/\p{L}{2}/u.test(s) || hasDegree(s))); // "B.A." has no two letters in a row
  let degreeSeg = segs.find((s) => hasDegree(s) && !INST_RE.test(s)) || segs.find(hasDegree) || "";
  let institution = segs.find((s) => s !== degreeSeg && INST_RE.test(s)) || "";
  if (!institution && degreeSeg && INST_RE.test(degreeSeg)) {
    const parts = degreeSeg.split(/\s*,\s*|\s+from\s+/i);
    degreeSeg = parts.find(hasDegree) || degreeSeg;
    institution = parts.find((p) => p !== degreeSeg && INST_RE.test(p)) || "";
  }
  // "B.Sc (Nursing), AIIMS Bhopal, 2020": degree and an unknown kind of institution in one segment
  if (!institution && degreeSeg && /,/.test(degreeSeg.replace(/\([^)]*\)/g, ""))) {
    const parts = degreeSeg.split(/\s*,\s*(?![^(]*\))/).map((p) => p.trim()).filter(Boolean);
    const deg = parts.find(hasDegree);
    const inst = parts.find((p) => p !== deg && !hasDegree(p) && !BOARD_RE.test(p) && !PLACE_RE.test(p) && /\p{L}{2}/u.test(p) && p.length >= 3);
    if (deg && inst) { degreeSeg = deg; institution = inst; }
  }
  if (!institution) institution = segs.find((s) => s !== degreeSeg && !hasDegree(s) && !BOARD_RE.test(s) && !PLACE_RE.test(s) && s.length >= 3) || "";
  let degree = degreeSeg;
  let field = "";
  const paren = /\(([^)]+)\)/.exec(degree);
  if (paren && !BOARD_RE.test(paren[1].trim())) { field = paren[1].trim(); degree = degree.replace(paren[0], " ").replace(/\s+/g, " ").trim(); }
  const inPart = /^(.*?)\s+(?:in|of)\s+(.{2,60})$/i.exec(degree);
  if (!field && inPart && hasDegree(inPart[1])) { degree = inPart[1].trim(); field = inPart[2].trim(); }
  const dash = /^(.*?)\s*[,:]\s*(.{2,60})$/.exec(degree);
  if (!field && dash && hasDegree(dash[1]) && !hasDegree(dash[2]) && !BOARD_RE.test(dash[2].trim())) { degree = dash[1].trim(); field = dash[2].trim(); }
  // "12th, CBSE": the board isn't part of the degree
  // (but "SSC" or "HSC" alone is the degree)
  const degParts = degree.split(/\s*,\s*/).filter(Boolean);
  const noBoard = degParts.filter((p) => !BOARD_RE.test(p));
  degree = (noBoard.some(hasDegree) ? noBoard : degParts).join(", ").trim();
  if (!degree && !institution) return null;
  return { degree: clip(degree, 100), field: clip(field, 80), institution: clip(institution, 150), year: year ? String(year) : "", score: clip(score, 30) };
}

// ---- main ------------------------------------------------------------------------------
// Lines can be plain strings, or { text, bold, size, gap } from the PDF reader:
// bold / size help find headings and the name, gap (space above the line, in
// line heights) helps split entries.
function readLines(input) {
  const raw = Array.isArray(input) ? input : (input && input.lines) || [];
  const items = raw
    .map((x) => (x && typeof x === "object" ? { text: tidy(x.text), bold: !!x.bold, size: +x.size || 0, gap: x.gap == null ? null : +x.gap } : { text: tidy(x), bold: false, size: 0, gap: null }))
    .filter((x) => x.text);
  const median = (arr) => {
    const s = arr.slice().sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  };
  // body text size: the size most of the characters have
  const bySize = [];
  for (const x of items) if (x.size) for (let i = 0; i < Math.min(x.text.length, 200); i += 10) bySize.push(x.size);
  const body = median(bySize);
  const typicalGap = median(items.map((x) => x.gap).filter((g) => g > 0));
  for (const x of items) {
    x.big = !!(body && x.size >= body * 1.15);
    x.newBlock = !!(typicalGap && x.gap > typicalGap * 1.4);
  }
  return items;
}

export function parseCv(input, { now = new Date() } = {}) {
  const items = readLines(input);
  const lines = items.map((x) => x.text);
  const text = lines.join("\n");
  const sections = { top: [], summary: [], education: [], experience: [], projects: [], skills: [], other: [] };
  const topItems = [];
  let cur = "top";
  for (const item of items) {
    const line = item.text;
    let h = heading(line);
    if (!h) {
      // a heading we only know by its look; an unknown one closes the section,
      // except at the top, where the big bold line is the name
      const k = styledHeading(line, item);
      if (k && !(k === "other" && (cur === "top" || looksLikeName(line)))) h = { key: k, rest: "" };
    }
    const label = h && h.rest ? line.split(/[:：|]/)[0].trim().toLowerCase() : "";
    const leavesSkills = /^(hobbies|interests|hobbies and interests|strengths|declaration|personal|references|achievements|certifications?|awards|activities|languages known)/.test(label);
    if (h && h.rest && cur === "skills" && (h.key === "other" || h.key === "skills") && !leavesSkills) {
      sections.skills.push(line); // "Languages: Java, Python" inside the skills section
      continue;
    }
    if (h) {
      cur = h.key;
      if (h.rest) sections[cur].push(h.rest);
      continue;
    }
    if (item.newBlock && ["education", "experience", "projects"].includes(cur) && sections[cur].length) sections[cur].push(BREAK);
    sections[cur].push(line);
    if (cur === "top") topItems.push(item);
  }

  const email = (EMAIL_RE.exec(text) || [""])[0];
  const name = findName(topItems.length ? topItems : items, email);
  const phone = findPhone(lines.map(withoutUrls).join("\n"));
  const dobM = /(?:date\s+of\s+birth|d\.?\s?o\.?\s?b\.?|birth\s*date|born\s+on)\s*[:\-]?\s*([0-9]{1,2}(?:st|nd|rd|th)?[\s/.\-]+(?:[0-9]{1,2}|[a-z]{3,9})[\s/.,\-]+[0-9]{4}|[a-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2})/i.exec(text);
  const dob = dobM ? parseDob(dobM[1]) : "";
  const gm = /\b(?:gender|sex)\s*[:\-]\s*(male|female|other)\b/i.exec(text);
  const gender = gm ? titleCase(gm[1]) : "";
  const address = findAddress(lines);
  const links = findLinks(sections, lines);

  // headline: the short line under the name
  let headline = "";
  // the line that holds the name (anywhere: a sidebar can come first), then the next few
  const segsOf = (l) => withoutUrls(l).split(/\s[|•·]\s|\s{2,}|\t|,/).map((s) => s.trim().toLowerCase());
  let ni = name ? lines.findIndex((l) => segsOf(l).includes(name.toLowerCase())) : -1;
  if (ni < 0 && name) ni = lines.slice(0, 10).findIndex((l) => !EMAIL_RE.test(l) && !urlsIn(l).length && l.toLowerCase().includes(name.toLowerCase().split(" ")[0]));
  const after = [];
  for (const l of ni >= 0 ? lines.slice(ni + 1, ni + 4) : sections.top.slice(0, 3)) {
    if (heading(l)) break;
    after.push(l);
  }
  for (const l of after) {
    const s = withoutUrls(l).split(/\s[|•·]\s/)[0].trim();
    if (s.length >= 3 && s.length <= 90 && words(s) <= 12 && !EMAIL_RE.test(s) && !/\d{5,}/.test(s.replace(/\s/g, "")) && /\p{L}/u.test(s) && !/^(address|phone|mobile|email|dob|date of birth)\b/i.test(s) && !isPlace(s) && (!looksLikeName(s) || ROLE_RE.test(s))) { headline = s; break; }
  }

  let summaryLines = sections.summary;
  if (!summaryLines.length) summaryLines = sections.top.filter((l) => l.length > 70 && !EMAIL_RE.test(l) && !urlsIn(l).length);
  const summary = clip(summaryLines.map((l) => stripBullet(withoutUrls(l))).join(" ").replace(/\s+/g, " ").trim(), 1000);

  const skills = [];
  const seen = new Set();
  const addSkill = (s) => {
    const k = s.toLowerCase();
    if (!seen.has(k) && skills.length < MAX_SKILLS) { seen.add(k); skills.push(s); }
  };
  skillsFromSection(sections.skills).forEach(addSkill);
  skillsInText(lines.filter((l) => !EMAIL_RE.test(l)).map(withoutUrls).join("\n")).forEach(addSkill);

  const education = groupEducation(sections.education).map((g) => parseEducation(g, now)).filter(Boolean).slice(0, MAX_ENTRIES);
  // several roles under one company: a role line without a company keeps the one above
  const experience = [];
  let lastCompany = "";
  for (const e of groupEntries(sections.experience)) {
    const x = parseExperience(e, now);
    if (!x) continue;
    if (!x.companyName && lastCompany && x.jobTitle && e.head.length === 1) x.companyName = lastCompany;
    if (x.companyName) lastCompany = x.companyName;
    if (experience.length < MAX_ENTRIES) experience.push(x);
  }
  const projects = groupEntries(sections.projects).map((e) => parseProject(e, now)).filter(Boolean).slice(0, MAX_ENTRIES);
  for (const p of projects) for (const t of p.techStack) addSkill(t);

  const warnings = [];
  if (text.replace(/\s/g, "").length < 60) warnings.push("no-text");
  return {
    name, headline, email, phone, dob, gender, address, links, summary, skills, education, experience, projects,
    stats: { lines: lines.length, chars: text.length, sections: Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.length])) },
    warnings,
  };
}
