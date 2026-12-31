// ============================================================
// Findme front end: start screen, one question per screen (7 input
// types), micro-feedback, back / skip, save + resume, EN / Hinglish,
// then the report with share card and PDF.
// Logic lives in findme-engine.js and findme-report.js; this file only
// does DOM and glue.
// ============================================================
import {
  createSession, answer, skip, back, nextQuestion, getProgress, getRanking, getQuestion, matchKeywords, replay,
} from "/staticfiles/mainfiles/findme/findme-engine.js";
import { scoreDims } from "/staticfiles/mainfiles/findme/findme-engine.js";
import { dimsOf } from "/staticfiles/mainfiles/findme/findme-dims.js";
import { buildReport, buildQuickReport, renderReportHTML, resultSummary, drawShareCard } from "/staticfiles/mainfiles/findme/findme-report.js";
import { workProfileRequest, renderWorkProfilesHTML } from "/staticfiles/mainfiles/findme/findme-workprofiles.js";
import { fetchWorkProfiles } from "/staticfiles/mainfiles/findme/findme-workprofiles-api.js";
import { syncSession, finishSession, loadLocal, clearLocal, ensureUser } from "/staticfiles/mainfiles/findme/findme-store.js";
import { loadProfile, profileToEvidence, inferStage, stageFromProfile, hasEnoughSignal, accountSaveFromDetails } from "/staticfiles/mainfiles/findme/findme-profile.js";
import {
  currentUser, loadDetails, isComplete, mountGate, saveUnlock, pending, hintsFromProfile, joinNames, flushUnsynced, captureUtm, validateDetails,
} from "/staticfiles/mainfiles/findme/findme-gate.js";

// Site switches from site_features.js, put on the page by findme/index.ejs.
const FEATURES = window.JD_FEATURES || {};

const VERSION = new URL(import.meta.url).searchParams.get("v") || "dev";
const LANG_KEY = "findme_lang";
const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const UI = {
  en: {
    pill: "FREE · QUICK OR DETAILED · LOG IN TO SEE THE FULL REPORT",
    h1: "What do you want to become?",
    hero: "Engineer, doctor, dancer, designer, founder, officer, creator... Answer fun questions about what you enjoy. Each answer changes the next question, and at the end you get your own career report.",
    startTitle: "Let's find what fits you",
    how1: "Questions come from a bank of 105, built on career psychology: RIASEC interests, Big Five personality, strengths and values.",
    how2: "Each answer changes the next question, so no two people get the same quiz. No right or wrong answers.",
    how3: "Get a report with careers, exams, skills and a 90-day plan. Share it or save it as a PDF.",
    stageQ: "Where are you right now?",
    stageFirst: "First, where are you right now?", stageWhy: "We use this to suggest the right exams, courses and next steps.",
    st_school_8_10: "Class 8 to 10", st_school_11_12: "Class 11 or 12", st_college: "In college", st_graduate: "Graduated or working",
    resume: "Resume where you left off", begin: "Let's begin", seeReport: "See my last report",
    stageHint: "Pick where you are right now so we can suggest the right exams and courses.",
    privacy: "Try it without an account. To see the full report, log in and add a few details. We never keep the words you type in answers.",
    sdLink: "Here for insurance, property or tech help?", sdLinkA: "Go to Smart Decisions",
    back: "Back", skip: "Skip this one", next: "Next", seeResult: "See my report",
    pickOne: "Pick one", pickUpTo: (n) => `Pick up to ${n}`, picked: (k, n) => `${k} of ${n} picked`,
    rankHint: "Drag, or use the arrows, to put your favourite on top.", up: "Move up", down: "Move down",
    sliderHint: "Slide to where you'd honestly be.", openHint: "Stays on your device. We only keep the topic, not your words.",
    or: "or", building: "Building your report…",
    shared: "Card ready!", downloaded: "Card downloaded.",
    quickTitle: "Quick Findme", quickDesc: "6 to 8 adaptive questions, about a minute. Logged in with a filled profile? We can use that instead.", quickGo: "Get my quick result →",
    detailedTitle: "Detailed Findme", detailedDesc: "15 to 25 adaptive questions from the full bank. The most accurate result, and half the report is free to see.", detailedGo: "Start the full quiz →",
    quickReading: "Getting things ready…",
    quickNeedLogin: "Have a My Account profile? <a href=\"{login}\">Log in</a> and Quick Findme can use it instead of these questions.",
    quickLoginBtn: "Log in", quickThin: "Your <a href=\"/myaccount/\">My Account profile</a> doesn't have enough in it yet for an instant result, so here are a few quick questions. Add your skills and education there to skip them next time.",
    fromAccount: (why) => `We built this from your My Account profile${why ? ` (${why})` : ""}. It shows what you've studied and done, which may not be what you want next.`,
    fromAccountAlt: "Doing this Findme for a different field? Answer 6 to 8 quick questions instead", fromAccountEdit: "Update My Account",
    stageFromAccount: "Picked from your My Account profile. Change it if this Findme is for a different stage.",
    stageFromDetails: "Picked from your last Findme details. Change it if things have changed.",
    offerTitle: "Save these to your My Account profile too?",
    offerText: (list) => `Your My Account profile doesn't have your ${list} yet. Save them there so you don't have to type them again.`,
    offerSave: "Save to My Account", offerNo: "No thanks", offerSaving: "Saving…",
    offerDone: "Saved to your My Account profile.", offerOpen: "Open My Account", offerFail: "Couldn't save right now. You can add these in My Account later.",
  },
  hi: {
    pill: "FREE · QUICK YA DETAILED · POORI REPORT LOGIN KE BAAD",
    h1: "Tum kya banna chahte ho?",
    hero: "Engineer, doctor, dancer, designer, founder, officer, creator... Apni pasand ke mazedaar sawaalon ke jawab do. Har jawab agla sawaal badalta hai, aur end mein tumhari apni career report milegi.",
    startTitle: "Chalo dekhte hain tumhe kya suit karta hai",
    how1: "Sawaal 105 sawaalon ke bank se aate hain, jo career psychology par bane hain: RIASEC interests, Big Five personality, strengths aur values.",
    how2: "Har jawab agla sawaal badalta hai, isliye sabka quiz alag hota hai. Koi sahi ya galat jawab nahi.",
    how3: "Careers, exams, skills aur 90 din ke plan wali report. Share karo ya PDF save karo.",
    stageQ: "Tum abhi kahan ho?",
    stageFirst: "Pehle batao, tum abhi kahan ho?", stageWhy: "Isse hum sahi exams, courses aur agle kadam bata paate hain.",
    st_school_8_10: "Class 8 se 10", st_school_11_12: "Class 11 ya 12", st_college: "College mein", st_graduate: "Graduate / job mein",
    resume: "Jahan chhoda tha wahan se shuru", begin: "Shuru karein", seeReport: "Meri pichhli report dekho",
    stageHint: "Pehle batao tum abhi kahan ho, taaki sahi exams aur courses suggest kar sakein.",
    privacy: "Bina account ke try karo. Poori report ke liye login karke kuch details do. Tumhare type kiye jawab hum kabhi save nahi karte.",
    sdLink: "Insurance, property ya tech mein madad chahiye?", sdLinkA: "Smart Decisions pe jao",
    back: "Peeche", skip: "Ye skip karo", next: "Aage", seeResult: "Meri report dikhao",
    pickOne: "Ek chuno", pickUpTo: (n) => `${n} tak chuno`, picked: (k, n) => `${n} mein se ${k} chune`,
    rankHint: "Drag karo ya arrows se favourite ko upar rakho.", up: "Upar", down: "Neeche",
    sliderHint: "Imaandari se jahan ho wahan slide karo.", openHint: "Ye tumhare device pe hi rehta hai. Hum sirf topic rakhte hain, shabd nahi.",
    or: "ya", building: "Report ban rahi hai…",
    shared: "Card tayyar!", downloaded: "Card download ho gaya.",
    quickTitle: "Quick Findme", quickDesc: "6 se 8 adaptive sawaal, lagbhag ek minute. Login aur profile bhari ho to usi se result.", quickGo: "Quick result do →",
    detailedTitle: "Detailed Findme", detailedDesc: "Poore bank se 15 se 25 adaptive sawaal. Sabse sahi result, aur aadhi report free mein dikhegi.", detailedGo: "Poora quiz shuru karo →",
    quickReading: "Taiyaari ho rahi hai…",
    quickNeedLogin: "My Account profile hai? <a href=\"{login}\">Log in karo</a>, phir Quick Findme in sawaalon ki jagah usi se result dega.",
    quickLoginBtn: "Log in", quickThin: "Tumhari <a href=\"/myaccount/\">My Account profile</a> mein abhi itna nahi hai ki turant result ban sake, isliye kuch quick sawaal hain. Wahan apni skills aur education bhar do, agli baar sawaal nahi aayenge.",
    fromAccount: (why) => `Ye result tumhari My Account profile se bana hai${why ? ` (${why})` : ""}. Ye dikhata hai tumne kya padha aur kiya hai, jo zaroori nahi ki tum aage karna chaho.`,
    fromAccountAlt: "Kisi aur field ke liye Findme kar rahe ho? Iski jagah 6 se 8 quick sawaal do", fromAccountEdit: "My Account update karo",
    stageFromAccount: "Tumhari My Account profile se chuna. Agar ye Findme kisi aur stage ke liye hai to badal do.",
    stageFromDetails: "Tumhari pichhli Findme details se chuna. Kuch badla hai to badal do.",
    offerTitle: "Ye details My Account profile mein bhi save karein?",
    offerText: (list) => `Tumhari My Account profile mein abhi ${list} nahi hai. Wahan save kar do, taaki dobara type na karna pade.`,
    offerSave: "My Account mein save karo", offerNo: "Nahi, rehne do", offerSaving: "Save ho raha hai…",
    offerDone: "Tumhari My Account profile mein save ho gaya.", offerOpen: "My Account kholo", offerFail: "Abhi save nahi hua. Baad mein My Account mein bhar sakte ho.",
  },
};

let bank = null;
let session = null;
let lang = "en";
let current = null; // question on screen
let draft = null; // answer being built on screen
let restoreFrom = null; // response dropped by "back", used to pre-fill
let busy = false;
let lastReport = null;
let lastMode = "detailed"; // "quick" or "detailed", for the share card and restart
let quickInputs = null; // { score, ranking, stage, facts, priorTop } to re-render quick on language change

const t = (k, ...a) => {
  const v = UI[lang][k] ?? UI.en[k];
  return typeof v === "function" ? v(...a) : v;
};
const qt = (obj, k) => (lang === "hi" && obj[k + "_hi"] ? obj[k + "_hi"] : obj[k]);

function track(name, params) {
  try {
    if (typeof window.jdTrack === "function") window.jdTrack(name, params || {});
  } catch (_) {}
}

// ---------------------------------------------------------------- language
function applyLang() {
  document.documentElement.lang = lang === "hi" ? "hi-Latn" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const v = UI[lang][el.dataset.i18n];
    if (typeof v === "string") el.textContent = v;
  });
  document.querySelectorAll(".fm-lang-btn").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  $("fm-lang-mini").textContent = lang === "hi" ? "EN" : "Hinglish";
  $("fm-lang-mini").setAttribute("aria-label", lang === "hi" ? "Switch to English" : "Switch to Hinglish");
  updateResumeButton();
}
function setLang(l) {
  lang = l === "hi" ? "hi" : "en";
  try { localStorage.setItem(LANG_KEY, lang); } catch (_) {}
  if (session) {
    session = { ...session, lang };
  }
  applyLang();
  if (stageStep && !$("fm-quiz").classList.contains("sd-hidden")) showStageStep();
  else if (current && !$("fm-quiz").classList.contains("sd-hidden")) renderQuestion(current, { keepDraft: true, animate: false });
  // re-render the report (and the gate, if it's showing) in the new language
  if (lastReport && !$("fm-result").classList.contains("sd-hidden")) presentReport(rebuildReport(null));
}

// ---------------------------------------------------------------- screens
function show(id) {
  for (const s of ["fm-start", "fm-quiz", "fm-result"]) $(s).classList.toggle("sd-hidden", s !== id);
}

function updateResumeButton() {
  const saved = loadLocal();
  const btn = $("fm-resume");
  if (!saved || !saved.session.responses.length) {
    btn.classList.add("sd-hidden");
    return;
  }
  btn.classList.remove("sd-hidden");
  btn.textContent = saved.finished ? t("seeReport") : t("resume");
}

function selectedStage() {
  return document.querySelector('input[name="fm-stage"]:checked')?.value || null;
}

// ---------------------------------------------------------------- access (login gate)
// The full report needs a logged-in account AND the Findme details.
// Until then Quick Findme shows a preview (top match) and Detailed Findme
// shows the first half. The gate itself lives in findme-gate.js.
let authUser = null; // real (non-anonymous) Firebase user, or null
let userDetails = null; // this user's saved Findme details, or null
let gateShownAt = 0;
let reportSource = "quiz"; // "quiz" | "profile"
let accessReady = null; // first auth check, started at boot
const utm = captureUtm(location.search, window.localStorage);
const device = window.matchMedia?.("(max-width: 767px)").matches ? "mobile" : "desktop";

async function refreshAccess() {
  authUser = await currentUser();
  userDetails = authUser ? await loadDetails(authUser) : null;
  return accessFor({ mode: "detailed" });
}
const hasAccess = () => !!authUser && isComplete(userDetails);
function accessFor(report) {
  if (hasAccess()) return "full";
  // Quick Findme now requires a login to see ANY result: show only the gate
  // (no top-match preview). Detailed still shows the first half before login.
  return report.mode === "quick" ? "locked" : "half";
}

// ---------------------------------------------------------------- My Account profile
// user_profile/{email} (+ smart_profiles, assessments), loaded once per user
// and shared by Quick Findme, the start screen and the details form.
let accountCache = null; // { uid, promise }
function myAccount(user = authUser) {
  if (!user || user.isAnonymous || !user.email) return Promise.resolve(null);
  if (!accountCache || accountCache.uid !== user.uid) {
    accountCache = { uid: user.uid, promise: loadProfile({ user }).then((r) => (r && r.signedIn ? r : null)).catch(() => null) };
  }
  return accountCache.promise;
}

// Detailed Findme: pick the stage on the start screen from the saved Findme
// details or My Account, with a note, unless the visitor already picked one.
async function preselectStage() {
  if (selectedStage()) return;
  let stage = userDetails && userDetails.stage;
  let from = stage ? "stageFromDetails" : null;
  if (!stage) {
    const acc = await myAccount();
    stage = acc && stageFromProfile(acc.data);
    from = stage ? "stageFromAccount" : null;
  }
  if (!stage || selectedStage()) return;
  const radio = document.querySelector(`input[name="fm-stage"][value="${stage}"]`);
  if (!radio) return;
  radio.checked = true;
  let note = $("fm-stage-note");
  if (!note) {
    note = document.createElement("p");
    note.id = "fm-stage-note";
    note.className = "fm-stage-note";
    radio.closest("fieldset").appendChild(note);
  }
  note.dataset.i18n = from;
  note.textContent = t(from);
  note.hidden = false;
  track("findme_stage_prefill", { source: from === "stageFromAccount" ? "my_account" : "details", stage });
}

// A short note above the first quiz question (Quick Findme).
function quizNote(html) {
  let el = $("fm-quiz-note");
  if (!el) {
    const area = document.querySelector("#fm-quiz .fm-stage-area");
    if (!area) return;
    el = document.createElement("p");
    el.id = "fm-quiz-note";
    el.className = "fm-quiz-note";
    el.setAttribute("role", "status");
    area.parentNode.insertBefore(el, area);
  }
  el.innerHTML = html || "";
  el.hidden = !html;
}

// ---------------------------------------------------------------- start
function begin() {
  startQuiz("detailed");
}

function startQuiz(mode, { note = "" } = {}) {
  const stage = mode === "detailed" ? selectedStage() : null;
  if (mode === "detailed" && !stage) return showStageStep();
  stageStep = false;
  quizNote(note);
  $("fm-stage-hint").hidden = true;
  $("fm-quick-status").hidden = true;
  session = createSession({ stage, lang, bankVersion: bank.version, mode });
  quickInputs = null;
  reportSource = "quiz";
  restoreFrom = null;
  lastReport = null;
  lastMode = mode;
  gateShownAt = 0;
  track("quiz_start", { quiz_name: "findme", mode });
  ensureUser(); // anonymous sign-in in the background, so answers can be saved
  syncSession(session, { bankVersion: bank.version });
  show("fm-quiz");
  scrollToPanel("fm-quiz");
  advance();
}

// ---------------------------------------------------------------- Quick Findme
function quickStatus(html) {
  const el = $("fm-quick-status");
  el.hidden = false;
  el.innerHTML = `<p>${html}</p>`;
}

// Logged in with a filled profile -> instant result from the account, no
// questions. Otherwise -> a short version of the quiz (about a minute).
async function quickFindme() {
  if (busy) return;
  busy = true;
  const btn = $("fm-quick");
  btn.classList.add("fm-busy");
  $("fm-stage-hint").hidden = true;
  quickStatus(t("quickReading"));
  await (accessReady || refreshAccess());
  const res = authUser ? await myAccount(authUser) : null;
  busy = false;
  btn.classList.remove("fm-busy");
  $("fm-quick-status").hidden = true;
  if (res && res.signedIn) {
    const ev = profileToEvidence(res.data);
    if (hasEnoughSignal(dimsOf(bank.dim_groups), ev, res.data)) {
      // a previous detailed result gives each of its clusters a direct boost
      if (res.data.prior && Array.isArray(res.data.prior.top)) {
        res.data.prior.top.forEach((tc, i) => {
          const boost = Math.max(0.5, 2 - i * 0.5);
          for (const [d, val] of Object.entries(clusterSeed(tc.key))) {
            ev.sum[d] = (ev.sum[d] || 0) + val * boost;
            ev.exp[d] = (ev.exp[d] || 0) + Math.abs(val) * boost;
          }
        });
      }
      const score = scoreDims(bank, ev.sum, ev.exp);
      const stage = (userDetails && userDetails.stage) || inferStage(res.data);
      quickInputs = { id: "fmqp_" + Date.now().toString(36), score, ranking: score.ranking, stage, facts: ev.facts, priorTop: res.data.prior?.top || null };
      session = null;
      reportSource = "profile";
      lastMode = "quick";
      gateShownAt = 0;
      const report = buildQuickReport({ bank, ...quickInputs, lang });
      track("quiz_start", { quiz_name: "findme", mode: "quick", source: "profile" });
      track("quiz_complete", { quiz_name: "findme", mode: "quick", source: "profile", result: report.clusters[0]?.key });
      presentReport(report);
      return;
    }
    track("findme_quick_profile_thin", {});
    startQuiz("quick", { note: t("quickThin") });
    return;
  }
  const login = "/login/?redirect_url=" + encodeURIComponent("/findme/?mode=quick");
  startQuiz("quick", { note: authUser ? "" : t("quickNeedLogin").replace("{login}", login) });
}

// The note on a Quick result built from My Account: where it came from, and
// the way out for someone doing this Findme for a different field.
function accountBannerHTML() {
  const why = [...new Set(((quickInputs && quickInputs.facts) || []).map((x) => x.why))].slice(0, 3);
  const list = why.length < 2 ? why[0] || "" : why.slice(0, -1).join(", ") + (lang === "hi" ? " aur " : " and ") + why[why.length - 1];
  return `<div class="fm-acct-banner" role="note">
    <p><i class="fa-solid fa-id-card" aria-hidden="true"></i> ${esc(t("fromAccount", list))}</p>
    <p class="fm-acct-actions"><button type="button" class="sd-btn sd-btn-primary" data-fm-action="quick-quiz" data-ga-name="findme_quick_answer_instead">${esc(t("fromAccountAlt"))}</button>
    <a class="fm-acct-link" href="/myaccount/" data-ga-name="findme_quick_edit_account">${esc(t("fromAccountEdit"))}</a></p>
  </div>`;
}

// A prior detailed result nudges the dims that define that cluster.
// Cluster data comes from the loaded bank (DB), not an imported file.
function clusterSeed(key) {
  return (bank && bank.clusters && bank.clusters[key] && bank.clusters[key].vector) || {};
}

function resume() {
  const saved = loadLocal();
  if (!saved) return;
  session = { ...saved.session, lang };
  quickInputs = null;
  reportSource = "quiz";
  restoreFrom = null;
  const radio = document.querySelector(`input[name="fm-stage"][value="${session.stage}"]`);
  if (radio) radio.checked = true;
  track("quiz_resume", { quiz_name: "findme", mode: session.mode || "detailed" });
  if (saved.finished) return finish({ alreadySaved: true });
  show("fm-quiz");
  advance();
}

// ---------------------------------------------------------------- flow
function advance() {
  const q = nextQuestion(bank, session);
  if (!q) return finish();
  renderQuestion(q);
}

function submit(value) {
  if (busy || !current) return;
  busy = true;
  const q = current;
  try {
    session = answer(bank, session, q.id, value);
  } catch (err) {
    busy = false;
    return;
  }
  restoreFrom = null;
  quizNote("");
  // (the click itself is tracked by ga.js via data-ga-* : position + type only)
  syncSession(session, { bankVersion: bank.version, phaseLog: replay(bank, session).phaseLog });
  toast(feedbackFor(q, value));
  setTimeout(() => {
    busy = false;
    advance();
  }, reduceMotion ? 250 : 650);
}

function doSkip() {
  if (busy || !current) return;
  session = skip(bank, session, current.id);
  restoreFrom = null;
  syncSession(session, { bankVersion: bank.version, phaseLog: replay(bank, session).phaseLog });
  toast("");
  advance();
}

function goBack() {
  if (busy) return;
  if (stageStep || !session) {
    stageStep = false;
    current = null;
    $("fm-skip").hidden = false;
    show("fm-start");
    return;
  }
  if (!session.responses.length) {
    if (session.mode === "detailed") {
      showStageStep();
      return;
    }
    show("fm-start");
    current = null;
    return;
  }
  restoreFrom = session.responses[session.responses.length - 1];
  session = back(session);
  syncSession(session, { bankVersion: bank.version, phaseLog: replay(bank, session).phaseLog });
  toast("");
  const q = getQuestion(bank, restoreFrom.qid);
  renderQuestion(q, { direction: "back" });
}

async function finish({ alreadySaved = false } = {}) {
  current = null;
  $("fm-progress-bar").style.width = "100%";
  const report = buildReport(bank, session, { lang });
  lastMode = report.mode;
  presentReport(report);
  if (report.ok) {
    track("quiz_complete", { quiz_name: "findme", mode: report.mode, result: report.clusters[0].key, questions: report.answered });
    if (!alreadySaved) finishSession(session, resultSummary(report), { bankVersion: bank.version });
  }
}

// Rebuild the current report (new language, or the stage from the details).
function rebuildReport(stage) {
  if (quickInputs) {
    if (stage) quickInputs = { ...quickInputs, stage };
    return buildQuickReport({ bank, ...quickInputs, lang });
  }
  if (session) {
    if (stage) session = { ...session, stage };
    return buildReport(bank, session, { lang });
  }
  return lastReport;
}

// One findme_reports entry per report generated: a key per quiz session (or
// per Quick-from-profile run), so re-renders don't count twice.
const loggedReports = new Set();
const reportKey = (report) => `${report.mode}:${(session && session.id) || (quickInputs && quickInputs.id) || "none"}`;

// Already unlocked (logged in + details on file): save this report too.
function logReport(report) {
  const key = reportKey(report);
  if (!report.ok || !authUser || !userDetails || loggedReports.has(key)) return;
  loggedReports.add(key);
  saveUnlock({
    user: authUser, details: userDetails, report, session, mode: report.mode, source: reportSource, accessBefore: "full",
    gateShownAtMs: 0, utm, lang, bankVersion: bank.version, device,
  }).then((res) => track("findme_report_saved", { mode: report.mode, saved_to: res.savedTo }));
}

// Show a report with the access the visitor has, and the gate if needed.
function presentReport(report) {
  lastReport = report;
  const access = report.ok ? accessFor(report) : "full";
  renderReportInto(report, access);
  if (access === "full") logReport(report);
  if (access !== "full") mountGateFor(report, access);
  // the first auth check may still be running: re-render once it answers
  if (access !== "full" && accessReady) {
    accessReady.then(() => {
      if (lastReport === report && accessFor(report) === "full") presentReport(rebuildReport(userDetails && userDetails.stage));
    });
  }
}

// Paint a report into the result box and focus it.
function renderReportInto(report, access = "full") {
  const box = $("fm-result");
  const banner = report.mode === "quick" && reportSource === "profile" ? accountBannerHTML() : "";
  box.innerHTML = accountOfferHTML() + banner + renderReportHTML(report, { access, features: FEATURES });
  if (access === "full" && report.ok) showWorkProfiles(report);
  show("fm-result");
  window.scrollTo({ top: box.getBoundingClientRect().top + window.scrollY - 80, behavior: reduceMotion ? "auto" : "smooth" });
  $("fm-report-title")?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- work profiles
// The full report has an empty #fm-wp-slot (when findmeWorkProfiles is on).
// One call per report and stage; re-renders (language switch) reuse the
// answer, so only a retry after an error calls again.
const workProfiles = new Map(); // key -> { status, result?, code? }
const workProfileKey = (report) => `${reportKey(report)}:${report.stage || "-"}`;

function paintWorkProfiles(key) {
  const slot = $("fm-wp-slot");
  if (!slot || slot.dataset.wpKey !== key) return; // a different report is showing now
  slot.innerHTML = renderWorkProfilesHTML(workProfiles.get(key), { lang, bank });
}

function showWorkProfiles(report, { retry = false } = {}) {
  const slot = $("fm-wp-slot");
  if (!slot) return;
  const key = workProfileKey(report);
  slot.dataset.wpKey = key;
  const known = workProfiles.get(key);
  if (!known || (retry && known.status === "error")) {
    workProfiles.set(key, { status: "loading" });
    const started = Date.now();
    fetchWorkProfiles(workProfileRequest(report))
      .then((result) => {
        workProfiles.set(key, { status: "ready", result });
        track("findme_work_profiles", { status: "ready", count: result.profiles.length, mode: report.mode, ms: Date.now() - started });
      })
      .catch((err) => {
        const code = String((err && err.code) || "unknown").slice(0, 40);
        console.warn("Findme: could not load work profiles.", err);
        workProfiles.set(key, { status: "error", code });
        track("findme_work_profiles", { status: "error", code, mode: report.mode });
      })
      .finally(() => paintWorkProfiles(key));
  }
  paintWorkProfiles(key);
}

function mountGateFor(report, access) {
  const slot = $("fm-gate-slot");
  if (!slot) return;
  if (!gateShownAt) gateShownAt = Date.now();
  const waiting = pending.get();
  // prefill: stage from the quiz, then saved details, then what was typed
  // before an email login (empty values don't overwrite)
  const typed = Object.fromEntries(Object.entries((waiting && waiting.details) || {}).filter(([, v]) => v !== "" && v != null && v !== false));
  const defaults = {
    stage: (session && session.stage) || (quickInputs && quickInputs.stage) || null,
    ...(userDetails || {}),
    ...typed,
  };
  const gate = mountGate(slot, {
    lang,
    mode: report.mode,
    user: authUser,
    defaults,
    track,
    onUnlock: (details, user) => unlock(details, user, access),
    // after a Google login: if this person's details are on file, unlock now
    onLogin: async (user) => {
      authUser = user;
      userDetails = await loadDetails(user);
      if (isComplete(userDetails)) {
        await unlock(userDetails, user, access);
        return true;
      }
      prefillFromAccount(gate, user);
      return false;
    },
  });
  track("findme_gate_view", { mode: report.mode, access, logged_in: !!authUser });
  if (authUser) prefillFromAccount(gate, authUser);
  return gate;
}

// Empty fields of the details form <- My Account profile (with a note).
function prefillFromAccount(gate, user) {
  myAccount(user).then((acc) => {
    if (!acc || !acc.profile || !document.contains($("fm-gate-form"))) return;
    gate.fillFromAccount(hintsFromProfile(acc.profile));
  });
}

// ---------------------------------------------------------------- save back to My Account
// After the details form: offer to add what My Account doesn't have yet
// (name, mobile, state, city). Only with a click; never overwrites.
let accountOffer = null; // { uid, save, state: "ask" | "saving" | "done" | "error" }
const OFFER_OFF = "findme_account_offer_off";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

async function offerAccountSave(details, user) {
  accountOffer = null;
  try {
    if ((JSON.parse(localStorage.getItem(OFFER_OFF) || "[]") || []).includes(user.uid)) return;
  } catch (_) {}
  const acc = await myAccount(user);
  if (!acc) return;
  const save = accountSaveFromDetails(acc.profile, details, { email: user.email });
  if (!save) return;
  accountOffer = { uid: user.uid, save, state: "ask" };
  paintAccountOffer();
  track("findme_account_offer", { fields: save.fields.join(","), kind: save.kind });
}

function accountOfferHTML() {
  const o = accountOffer;
  if (!o || !authUser || o.uid !== authUser.uid) return "";
  const hi = lang === "hi";
  let body;
  if (o.state === "done") body = `<p>${esc(t("offerDone"))} <a href="/myaccount/" data-ga-name="findme_account_open">${esc(t("offerOpen"))}</a></p>`;
  else if (o.state === "error") body = `<p>${esc(t("offerFail"))}</p>`;
  else {
    body = `<p><strong>${esc(t("offerTitle"))}</strong> ${esc(t("offerText", joinNames(o.save.fields, hi)))}</p>
      <p class="fm-acct-actions"><button type="button" class="sd-btn sd-btn-primary" data-fm-action="acct-save" data-ga-name="findme_account_save"${o.state === "saving" ? " disabled" : ""}>${esc(o.state === "saving" ? t("offerSaving") : t("offerSave"))}</button>
      <button type="button" class="sd-btn sd-btn-ghost" data-fm-action="acct-no" data-ga-name="findme_account_no"${o.state === "saving" ? " disabled" : ""}>${esc(t("offerNo"))}</button></p>`;
  }
  return `<div class="fm-acct-offer" id="fm-acct-offer" role="region" aria-label="My Account">${body}</div>`;
}

function paintAccountOffer() {
  const box = $("fm-result");
  const html = accountOfferHTML();
  const old = $("fm-acct-offer");
  if (old) old.outerHTML = html;
  else if (html && box) box.insertAdjacentHTML("afterbegin", html);
}

async function saveAccountOffer() {
  const o = accountOffer;
  if (!o || o.state !== "ask" || !authUser) return;
  o.state = "saving";
  paintAccountOffer();
  try {
    const ref = window.doc(window.db, "user_profile", authUser.email);
    if (o.save.kind === "create") await window.setDoc(ref, o.save.data);
    else await window.updateDoc(ref, o.save.patch);
    o.state = "done";
    accountCache = null; // read it again next time
    track("findme_account_saved", { fields: o.save.fields.join(","), kind: o.save.kind });
  } catch (err) {
    o.state = "error";
    track("findme_account_save_error", { code: String((err && err.code) || "failed").slice(0, 40) });
  }
  paintAccountOffer();
}

function declineAccountOffer() {
  const o = accountOffer;
  if (!o) return;
  try {
    const off = JSON.parse(localStorage.getItem(OFFER_OFF) || "[]") || [];
    if (!off.includes(o.uid)) off.push(o.uid);
    localStorage.setItem(OFFER_OFF, JSON.stringify(off.slice(-20)));
  } catch (_) {}
  accountOffer = null;
  paintAccountOffer();
  $("fm-acct-offer")?.remove();
  track("findme_account_declined", {});
}

async function unlock(details, user, accessBefore) {
  authUser = user;
  userDetails = details;
  const report = rebuildReport(details.stage);
  loggedReports.add(reportKey(report)); // saved right here, not again by presentReport
  const res = await saveUnlock({
    user, details, report, session, mode: report.mode, source: reportSource, accessBefore,
    gateShownAtMs: gateShownAt, utm, lang, bankVersion: bank.version, device,
  });
  pending.clear();
  gateShownAt = 0;
  track("findme_unlock_done", { mode: report.mode, saved_to: res.savedTo });
  presentReport(report);
  offerAccountSave(details, user);
}

// Back from /login/ or /signup/ (?unlock=1): finish the unlock with the
// details the visitor filled before leaving.
async function resumeUnlock() {
  const waiting = pending.get();
  const saved = loadLocal();
  if (!saved || !saved.session || !saved.session.responses.length) return false;
  session = { ...saved.session, lang };
  quickInputs = null;
  reportSource = "quiz";
  await accessReady;
  const report = buildReport(bank, session, { lang });
  if (!report.ok) return false;
  lastMode = report.mode;
  const v = validateDetails((waiting && waiting.details) || {});
  if (authUser && v.ok) {
    await unlock(v.clean, authUser, report.mode === "quick" ? "preview" : "half");
  } else if (authUser && isComplete(userDetails)) {
    await unlock(userDetails, authUser, report.mode === "quick" ? "preview" : "half");
  } else presentReport(report); // logged in but details missing, or not logged in: show the gate
  return true;
}

// ---------------------------------------------------------------- feedback
let toastTimer = null;
function toast(text) {
  const el = $("fm-toast");
  clearTimeout(toastTimer);
  el.textContent = text || "";
  el.classList.toggle("fm-toast-on", !!text);
  if (text) toastTimer = setTimeout(() => el.classList.remove("fm-toast-on"), 2600);
}

function feedbackFor(q, value) {
  if (["scenario", "this_or_that", "image_choice"].includes(q.type)) {
    const o = q.options.find((x) => x.id === value);
    return o ? qt(o, "fb") : "";
  }
  if (q.type === "slider") {
    const s = q.scale;
    if (value >= 0.75) return qt(s, "fb_high");
    if (value <= 0.25) return qt(s, "fb_low");
    return qt(s, "fb_mid");
  }
  return qt(q, "fb");
}

// ---------------------------------------------------------------- rendering
function renderQuestion(q, { keepDraft = false, animate = true, direction = "fwd" } = {}) {
  current = q;
  stageStep = false;
  $("fm-skip").hidden = false;
  if (!keepDraft) draft = initialDraft(q);
  const progress = getProgress(bank, session);
  $("fm-phase").textContent = lang === "hi" ? progress.label_hi : progress.label;
  $("fm-progress-bar").style.width = Math.round(progress.fill * 100) + "%";
  $("fm-back").disabled = false;
  updateLivePrediction(progress);

  const card = $("fm-card");
  const n = session.responses.length + 1;
  const build = () => {
    card.innerHTML = "";
    card.dataset.type = q.type;
    const h = document.createElement("h2");
    h.className = "fm-q";
    h.id = "fm-q";
    h.tabIndex = -1;
    h.textContent = qt(q, "text");
    const hint = document.createElement("p");
    hint.className = "fm-qhint";
    hint.id = "fm-qhint";
    card.append(h, hint);
    const body = document.createElement("div");
    body.className = "fm-body-" + q.type;
    card.append(body);
    RENDER[q.type](q, body, hint, n);
    updateNext();
    h.focus({ preventScroll: true });
  };
  if (!animate || reduceMotion || !card.childElementCount) {
    build();
    return;
  }
  card.classList.remove("fm-enter", "fm-enter-back");
  card.classList.add(direction === "back" ? "fm-leave-back" : "fm-leave");
  setTimeout(() => {
    card.classList.remove("fm-leave", "fm-leave-back");
    build();
    void card.offsetWidth;
    card.classList.add(direction === "back" ? "fm-enter-back" : "fm-enter");
  }, 160);
}

// Live prediction shown under the question. After the first answer it names the
// current top career match and a rough accuracy that climbs as the picture
// gets clearer. Hidden until there's at least one answer to go on.
function updateLivePrediction(progress) {
  const el = $("fm-live");
  if (!el) return;
  const answered = session ? session.responses.filter((r) => !r.skipped).length : 0;
  if (answered < 1) { el.hidden = true; return; }

  const top = getRanking(bank, session)[0];
  const cluster = top && bank.clusters[top.key];
  if (!cluster) { el.hidden = true; return; }

  // Accuracy climbs with how sure we are. Keep it modest early, cap below 100.
  const acc = Math.max(5, Math.min(97, Math.round((progress.confidence || 0) * 100)));
  const hi = lang === "hi";

  $("fm-live-emoji").textContent = cluster.emoji || "🎯";
  $("fm-live-label").textContent = hi ? "Abhi ka match" : "Looking like";
  $("fm-live-career").textContent = hi ? (cluster.hi || cluster.label) : cluster.label;
  $("fm-live-acc").textContent = acc + "%";
  $("fm-live-acc-cap").textContent = hi ? "sure" : "sure";
  el.hidden = false;
}

function initialDraft(q) {
  const prev = restoreFrom && restoreFrom.qid === q.id && !restoreFrom.skipped ? restoreFrom.answer : undefined;
  switch (q.type) {
    case "multi_select": return Array.isArray(prev) ? prev.slice() : [];
    case "ranking": return Array.isArray(prev) ? prev.slice() : q.options.map((o) => o.id);
    case "slider": return typeof prev === "number" ? prev : 0.5;
    case "open_short": return { text: "" }; // typed text is never restored or stored
    default: return prev ?? null;
  }
}

function updateNext() {
  const q = current;
  const btn = $("fm-next");
  const single = ["scenario", "this_or_that", "image_choice"].includes(q.type);
  btn.classList.toggle("sd-hidden", single);
  let ok = true;
  if (q.type === "multi_select") ok = draft.length >= (q.min || 1);
  if (q.type === "open_short") ok = draft.text.trim().length >= 2;
  btn.disabled = !ok;
  btn.textContent = t("next");
}

function gaAttrs(el, q, n) {
  // position and type only, never the answer
  el.setAttribute("data-ga-event", "quiz_answer");
  el.setAttribute("data-ga-name", "findme_q" + n);
  el.setAttribute("data-ga-private", "");
  el.setAttribute("data-ga-quiz-name", "findme");
  el.setAttribute("data-ga-question", String(n));
  el.setAttribute("data-ga-qtype", q.type);
}

function optionButton(q, o, n, extraClass = "") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "sd-opt fm-opt " + extraClass;
  b.dataset.id = o.id;
  gaAttrs(b, q, n);
  return b;
}

const RENDER = {
  scenario(q, body, hint, n) {
    hint.textContent = t("pickOne");
    body.setAttribute("role", "group");
    body.setAttribute("aria-labelledby", "fm-q");
    q.options.forEach((o) => {
      const b = optionButton(q, o, n);
      b.textContent = qt(o, "text");
      b.setAttribute("aria-pressed", String(draft === o.id));
      b.addEventListener("click", () => pickSingle(body, o.id));
      body.append(b);
    });
  },
  this_or_that(q, body, hint, n) {
    hint.textContent = t("pickOne");
    body.setAttribute("role", "group");
    body.setAttribute("aria-labelledby", "fm-q");
    q.options.forEach((o, i) => {
      if (i === 1) {
        const or = document.createElement("span");
        or.className = "fm-or";
        or.setAttribute("aria-hidden", "true");
        or.textContent = t("or");
        body.append(or);
      }
      const b = optionButton(q, o, n, "fm-tot");
      b.textContent = qt(o, "text");
      b.setAttribute("aria-pressed", String(draft === o.id));
      b.addEventListener("click", () => pickSingle(body, o.id));
      body.append(b);
    });
  },
  image_choice(q, body, hint, n) {
    hint.textContent = t("pickOne");
    body.setAttribute("role", "group");
    body.setAttribute("aria-labelledby", "fm-q");
    q.options.forEach((o) => {
      const b = optionButton(q, o, n, "fm-img");
      const em = document.createElement("span");
      em.className = "fm-emoji";
      em.setAttribute("aria-hidden", "true");
      em.textContent = o.emoji;
      const lab = document.createElement("span");
      lab.className = "fm-img-label";
      lab.textContent = qt(o, "text");
      b.append(em, lab);
      b.setAttribute("aria-pressed", String(draft === o.id));
      b.addEventListener("click", () => pickSingle(body, o.id));
      body.append(b);
    });
  },
  multi_select(q, body, hint, n) {
    const refresh = () => {
      hint.textContent = `${t("pickUpTo", q.max)} · ${t("picked", draft.length, q.max)}`;
      [...body.children].forEach((b) => {
        const on = draft.includes(b.dataset.id);
        b.setAttribute("aria-pressed", String(on));
        const full = !on && draft.length >= q.max;
        b.classList.toggle("fm-full", full);
        b.setAttribute("aria-disabled", String(full));
      });
      updateNext();
    };
    body.setAttribute("role", "group");
    body.setAttribute("aria-labelledby", "fm-q");
    body.setAttribute("aria-describedby", "fm-qhint");
    q.options.forEach((o) => {
      const b = optionButton(q, o, n, "fm-check");
      b.textContent = qt(o, "text");
      b.addEventListener("click", () => {
        const i = draft.indexOf(o.id);
        if (i >= 0) draft.splice(i, 1);
        else if (draft.length < q.max) draft.push(o.id);
        refresh();
      });
      body.append(b);
    });
    refresh();
  },
  ranking(q, body, hint, n) {
    hint.textContent = t("rankHint");
    const ol = document.createElement("ol");
    ol.className = "fm-rank";
    ol.setAttribute("aria-labelledby", "fm-q");
    ol.setAttribute("aria-describedby", "fm-qhint");
    body.append(ol);
    const live = document.createElement("p");
    live.className = "visually-hidden-h";
    live.setAttribute("aria-live", "polite");
    body.append(live);
    let dragId = null;
    const draw = (focusId, focusDir) => {
      ol.innerHTML = "";
      draft.forEach((id, i) => {
        const o = q.options.find((x) => x.id === id);
        const li = document.createElement("li");
        li.className = "fm-rank-item";
        li.draggable = true;
        li.dataset.id = id;
        const pos = document.createElement("span");
        pos.className = "fm-rank-pos";
        pos.textContent = String(i + 1);
        pos.setAttribute("aria-hidden", "true");
        const label = document.createElement("span");
        label.className = "fm-rank-label";
        label.textContent = qt(o, "text");
        const ctr = document.createElement("span");
        ctr.className = "fm-rank-ctrl";
        const mk = (dir, sym, disabled) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "fm-rank-btn";
          b.textContent = sym;
          b.disabled = disabled;
          b.dataset.dir = dir;
          b.setAttribute("aria-label", `${dir === "up" ? t("up") : t("down")}: ${qt(o, "text")}`);
          gaAttrs(b, q, n);
          b.addEventListener("click", () => move(id, dir === "up" ? -1 : 1));
          return b;
        };
        ctr.append(mk("up", "▲", i === 0), mk("down", "▼", i === draft.length - 1));
        li.append(pos, label, ctr);
        li.addEventListener("dragstart", (e) => {
          dragId = id;
          li.classList.add("fm-dragging");
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", id);
        });
        li.addEventListener("dragend", () => li.classList.remove("fm-dragging"));
        li.addEventListener("dragover", (e) => e.preventDefault());
        li.addEventListener("drop", (e) => {
          e.preventDefault();
          if (!dragId || dragId === id) return;
          // dragged item takes the drop target's place (works up and down)
          const from = draft.indexOf(dragId);
          const to = draft.indexOf(id);
          draft.splice(from, 1);
          draft.splice(to, 0, dragId);
          dragId = null;
          draw();
        });
        ol.append(li);
      });
      if (focusId) {
        const btn = ol.querySelector(`li[data-id="${focusId}"] button[data-dir="${focusDir}"]`);
        const alt = ol.querySelector(`li[data-id="${focusId}"] button:not(:disabled)`);
        (btn && !btn.disabled ? btn : alt)?.focus();
      }
    };
    const move = (id, delta) => {
      const i = draft.indexOf(id);
      const j = i + delta;
      if (j < 0 || j >= draft.length) return;
      [draft[i], draft[j]] = [draft[j], draft[i]];
      const o = q.options.find((x) => x.id === id);
      live.textContent = `${qt(o, "text")}: ${j + 1}`;
      draw(id, delta < 0 ? "up" : "down");
    };
    draw();
  },
  slider(q, body, hint, n) {
    const s = q.scale;
    const steps = (s.steps || 5) - 1;
    hint.textContent = t("sliderHint");
    const wrap = document.createElement("div");
    wrap.className = "fm-slider";
    const input = document.createElement("input");
    input.type = "range";
    input.min = "0";
    input.max = String(steps);
    input.step = "1";
    input.value = String(Math.round(draft * steps));
    input.id = "fm-range";
    input.setAttribute("aria-labelledby", "fm-q");
    gaAttrs(input, q, n);
    const ends = document.createElement("div");
    ends.className = "fm-slider-ends";
    const lo = document.createElement("span");
    lo.textContent = qt(s, "min_label");
    const hi = document.createElement("span");
    hi.textContent = qt(s, "max_label");
    ends.append(lo, hi);
    const val = document.createElement("output");
    val.className = "fm-slider-val";
    val.setAttribute("for", "fm-range");
    const valueText = (v) => (v <= 0.25 ? qt(s, "min_label") : v >= 0.75 ? qt(s, "max_label") : lang === "hi" ? "Beech mein" : "Somewhere in between");
    const sync = () => {
      draft = Number(input.value) / steps;
      input.style.setProperty("--fm-fill", `${draft * 100}%`);
      val.textContent = valueText(draft);
      input.setAttribute("aria-valuetext", valueText(draft));
    };
    input.addEventListener("input", sync);
    sync();
    wrap.append(input, ends, val);
    body.append(wrap);
  },
  open_short(q, body, hint, n) {
    hint.textContent = t("openHint");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "fm-text";
    input.maxLength = 120;
    input.autocomplete = "off";
    input.placeholder = qt(q, "placeholder");
    input.setAttribute("aria-labelledby", "fm-q");
    input.setAttribute("aria-describedby", "fm-qhint");
    input.value = draft.text;
    input.setAttribute("data-ga-ignore", "");
    input.addEventListener("input", () => {
      draft.text = input.value;
      updateNext();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !$("fm-next").disabled) {
        e.preventDefault();
        $("fm-next").click();
      }
    });
    body.append(input);
    setTimeout(() => input.focus({ preventScroll: true }), 50);
  },
};

function pickSingle(body, id) {
  if (busy) return;
  draft = id;
  [...body.querySelectorAll(".fm-opt")].forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
  submit(id);
}

function onNext() {
  const q = current;
  if (!q || $("fm-next").disabled) return;
  if (q.type === "open_short") {
    // the raw text never leaves this function: only matched topic tags are kept
    const tags = matchKeywords(bank, draft.text);
    draft = { text: "" };
    return submit({ tags });
  }
  submit(Array.isArray(draft) ? draft.slice() : draft);
}

// ---------------------------------------------------------------- report actions
async function shareCard() {
  if (!lastReport?.ok) return;
  const canvas = drawShareCard(lastReport, document);
  const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
  const file = new File([blob], "my-findme-card.png", { type: "image/png" });
  track("share", { method: navigator.canShare ? "native" : "download", content_type: "findme_card" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "My Findme career match", text: lastReport.summary + " Try yours: https://jobsdoor360.in/findme/" });
      return;
    }
  } catch (err) {
    if (err && err.name === "AbortError") return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "my-findme-card.png";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  const btn = document.querySelector('[data-fm-action="share"]');
  if (btn) {
    const old = btn.textContent;
    btn.textContent = t("downloaded");
    setTimeout(() => (btn.textContent = old), 2500);
  }
}

function restart() {
  clearLocal();
  session = null;
  current = null;
  lastReport = null;
  quickInputs = null;
  gateShownAt = 0;
  pending.clear();
  $("fm-result").innerHTML = "";
  if ($("fm-quick-status")) $("fm-quick-status").hidden = true;
  updateResumeButton();
  show("fm-start");
  $("fm-start-title").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  $("fm-quick").focus({ preventScroll: true });
}

// Load the question + cluster bank from Firestore (tests/findme_career_v1).
// The database is the single source of truth: questions, keywords and the
// cluster/dimension data the engine and report need all live in the `payload`
// field of that document. There is no bundled fallback — if the read fails,
// Findme shows its load-error panel.
const FINDME_TEST_ID = "findme_career_v1";

function usableBank(b) {
  return b && Array.isArray(b.questions) && b.questions.length
    && b.clusters && Object.keys(b.clusters).length
    && b.dim_groups && Object.keys(b.dim_groups).length;
}

async function loadQuestionBank() {
  try {
    if (!(window.db && window.doc && window.getDoc)) {
      console.warn("Findme: Firestore is not available on this page.");
      return null;
    }
    const snap = await window.getDoc(window.doc(window.db, "tests", FINDME_TEST_ID));
    if (!snap.exists()) {
      console.warn(`Findme: tests/${FINDME_TEST_ID} not found in the database.`);
      return null;
    }
    const data = snap.data();
    const payload = data.payload || data;
    if (!usableBank(payload)) {
      console.warn("Findme: the database document is missing questions or cluster data.");
      return null;
    }
    return payload;
  } catch (err) {
    console.warn("Findme: could not read the question bank from the database.", err);
    return null;
  }
}

// ---------------------------------------------------------------- boot
async function boot() {
  try {
    lang = localStorage.getItem(LANG_KEY) === "hi" ? "hi" : "en";
  } catch (_) {}
  applyLang();
  document.querySelectorAll(".fm-lang-btn").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));
  $("fm-lang-mini").addEventListener("click", () => setLang(lang === "hi" ? "en" : "hi"));
  document.querySelectorAll('input[name="fm-stage"]').forEach((r) =>
    r.addEventListener("change", () => {
      $("fm-stage-hint").hidden = true;
      const note = $("fm-stage-note");
      if (note) note.hidden = true;
    })
  );
  $("fm-begin").disabled = true;
  bank = await loadQuestionBank();
  if (!bank) {
    $("fm-load-error").hidden = false;
    return;
  }
  $("fm-begin").disabled = false;
  $("fm-quick").disabled = false;
  $("fm-begin").addEventListener("click", begin);
  $("fm-quick").addEventListener("click", quickFindme);
  $("fm-resume").addEventListener("click", resume);
  $("fm-next").addEventListener("click", onNext);
  $("fm-skip").addEventListener("click", doSkip);
  $("fm-back").addEventListener("click", goBack);
  $("fm-result").addEventListener("click", (e) => {
    const action = e.target.closest("[data-fm-action]")?.dataset.fmAction;
    if (action === "share") shareCard();
    if (action === "pdf") {
      track("findme_pdf", { mode: lastMode });
      window.print();
    }
    if (action === "restart") restart();
    if (action === "wp-retry" && lastReport) showWorkProfiles(lastReport, { retry: true });
    if (action === "detailed") {
      track("findme_quick_to_detailed", {});
      goDetailed();
    }
    if (action === "quick-quiz") {
      track("findme_quick_profile_to_quiz", {});
      startQuiz("quick");
    }
    if (action === "acct-save") saveAccountOffer();
    if (action === "acct-no") declineAccountOffer();
  });
  // PDF: open every "Next steps" panel while printing, then restore
  let closed = [];
  window.addEventListener("beforeprint", () => {
    closed = [...document.querySelectorAll("#fm-result details:not([open])")];
    closed.forEach((d) => (d.open = true));
  });
  window.addEventListener("afterprint", () => closed.forEach((d) => (d.open = false)));
  updateResumeButton();

  // who is logged in (and their details); retry anything saved offline
  accessReady = refreshAccess().then((a) => {
    if (authUser) {
      flushUnsynced(authUser).catch(() => {});
      preselectStage().catch(() => {});
    }
    return a;
  });

  // links: /findme/?mode=quick | detailed, and /findme/?unlock=1 after login
  const params = new URLSearchParams(location.search);
  if (params.get("unlock") === "1") {
    history.replaceState(null, "", location.pathname);
    if (await resumeUnlock()) return;
  }
  if (params.get("mode") === "quick") quickFindme();
  else if (params.get("mode") === "detailed") goDetailed();
}

// Detailed Findme starts with the stage question on the start screen.
function goDetailed() {
  $("fm-result").innerHTML = "";
  startQuiz("detailed"); // asks the stage first if it wasn't picked
}

// Detailed Findme needs the stage (exams, courses and products depend on
// it). If it wasn't picked on the start screen, it is the quiz's first screen.
let stageStep = false;
const STAGE_KEYS = ["school_8_10", "school_11_12", "college", "graduate"];
function showStageStep() {
  stageStep = true;
  current = null;
  $("fm-stage-hint").hidden = true;
  $("fm-quick-status").hidden = true;
  show("fm-quiz");
  scrollToPanel("fm-quiz");
  $("fm-phase").textContent = lang === "hi" ? "Tumhe jaan rahe hain" : "Getting to know you";
  $("fm-progress-bar").style.width = "3%";
  $("fm-skip").hidden = true;
  $("fm-next").classList.add("sd-hidden");
  toast("");
  const card = $("fm-card");
  card.dataset.type = "stage";
  card.innerHTML =
    `<h2 class="fm-q" id="fm-q" tabindex="-1">${t("stageFirst")}</h2>` +
    `<p class="fm-qhint" id="fm-qhint">${t("stageWhy")}</p>` +
    `<div class="fm-body-scenario" role="group" aria-labelledby="fm-q">` +
    STAGE_KEYS.map((k) => `<button type="button" class="sd-opt fm-opt" data-stage="${k}" data-ga-name="findme_stage_${k}">${t("st_" + k)}</button>`).join("") +
    `</div>`;
  card.querySelectorAll("[data-stage]").forEach((b) =>
    b.addEventListener("click", () => {
      const radio = document.querySelector(`input[name="fm-stage"][value="${b.dataset.stage}"]`);
      if (radio) radio.checked = true;
      startQuiz("detailed");
    })
  );
  $("fm-q").focus({ preventScroll: true });
}

function scrollToPanel(id) {
  const el = $(id);
  const top = el.getBoundingClientRect().top + window.scrollY - 80;
  if (window.scrollY > top) window.scrollTo({ top, behavior: reduceMotion ? "auto" : "smooth" });
}

boot();
