// ============================================================
// My Account page: one profile page with every section.
//   mount({ root, store, user, readCv })
//     store   loadProfile(user) / save(email, patch, doc) / upload(kind, email, file, onProgress)
//             / loadAssessments(email)   (account-store.js, or an in-memory one for previews)
//     readCv  file -> { lines }            (account-cv-text.js)
// Every value from the profile or a CV is escaped before it goes into HTML,
// and links are only used when they are http(s).
// ============================================================
import * as M from "/staticfiles/mainfiles/myaccount/profile/account-model.js";
import { suggestSkills, canonicalSkill } from "/staticfiles/mainfiles/myaccount/profile/account-skills.js";
import { parseCv } from "/staticfiles/mainfiles/myaccount/profile/account-cv-parse.js";

const SECTIONS = [
  { key: "cv", title: "CV", icon: "fa-solid fa-file-lines", sub: "Upload your CV. We can fill your profile from it." },
  { key: "personal", title: "Personal details", icon: "fa-solid fa-user", sub: "Your name, contact number and basic details." },
  { key: "about", title: "About you", icon: "fa-solid fa-quote-left", sub: "A short summary recruiters read first." },
  { key: "links", title: "Profile links", icon: "fa-solid fa-link", sub: "LinkedIn, GitHub, Twitter / X, LeetCode and more." },
  { key: "skills", title: "Skills", icon: "fa-solid fa-bolt", sub: "What you can do. Add at least 5." },
  { key: "education", title: "Education", icon: "fa-solid fa-graduation-cap", sub: "Degrees, diplomas and school." },
  { key: "experience", title: "Experience", icon: "fa-solid fa-briefcase", sub: "Jobs, internships and freelance work." },
  { key: "projects", title: "Projects", icon: "fa-solid fa-diagram-project", sub: "Things you've built: college, personal or work projects." },
  { key: "address", title: "Address", icon: "fa-solid fa-location-dot", sub: "Where you live now, and your permanent address." },
  { key: "preferences", title: "Job preferences", icon: "fa-solid fa-sliders", sub: "Tell us what you're looking for." },
  { key: "assessments", title: "Assessments", icon: "fa-solid fa-clipboard-check", sub: "Skill tests you've taken on JobsDoor360." },
];
const EDITABLE = new Set(["personal", "about", "links", "skills", "address"]);
const LISTS = new Set(["education", "experience", "projects"]);
const CHECK = { education: M.checkEducation, experience: M.checkExperience, projects: M.checkProject };
const ITEM_NAME = { education: "education", experience: "experience", projects: "project" };
const DEGREES = ["B.Tech", "B.E.", "B.Sc", "B.Com", "B.A.", "BCA", "BBA", "B.Pharm", "B.Arch", "B.Ed", "LLB", "MBBS", "M.Tech", "M.E.", "M.Sc", "M.Com", "M.A.", "MCA", "MBA", "M.Pharm", "PhD", "Diploma", "Polytechnic Diploma", "ITI", "Class 12", "Class 10"];
const POPULAR = ["Communication", "MS Excel", "Python", "Java", "JavaScript", "SQL", "HTML", "CSS", "React", "Teamwork", "Tally", "Data Analysis"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ---- small helpers ------------------------------------------------------------------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const str = (v) => (v === undefined || v === null ? "" : String(v));
const idOf = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, "-");
const missing = (text = "Not added") => `<span class="ma-missing">${esc(text)}</span>`;
const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(iso));
  return m ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : str(iso);
}
function fmtMonth(iso) {
  const m = /^(\d{4})-(\d{2})/.exec(str(iso));
  return m ? `${MONTHS[+m[2] - 1]} ${m[1]}` : "";
}
function duration(start, end, today) {
  const s = /^(\d{4})-(\d{2})/.exec(str(start));
  const e = end ? /^(\d{4})-(\d{2})/.exec(str(end)) : [null, String(today.getUTCFullYear()), String(today.getUTCMonth() + 1).padStart(2, "0")];
  if (!s || !e) return "";
  const months = (+e[1] - +s[1]) * 12 + (+e[2] - +s[2]) + 1;
  if (months <= 0) return "";
  const y = Math.floor(months / 12);
  const mo = months % 12;
  return [y ? `${y} yr${y > 1 ? "s" : ""}` : "", mo ? `${mo} mo${mo > 1 ? "s" : ""}` : ""].filter(Boolean).join(" ");
}
function initials(name, email) {
  const parts = str(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length) return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  return str(email).slice(0, 1).toUpperCase() || "?";
}
function strengthLabel(p) {
  if (p >= 100) return "All-star";
  if (p >= 70) return "Strong";
  if (p >= 40) return "Intermediate";
  return "Getting started";
}
function hostLabel(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, "");
    return (u.hostname.replace(/^www\./, "") + path).slice(0, 60);
  } catch (_) {
    return url;
  }
}

// One form field. p = id prefix, so the same form can appear more than once.
function field(o) {
  const id = "ma-" + idOf((o.p || "") + o.name);
  const err = o.error ? `<p class="ma-error" id="${id}-err">${esc(o.error)}</p>` : "";
  const hint = o.hint ? `<p class="ma-hint" id="${id}-hint">${esc(o.hint)}</p>` : "";
  const described = [o.error ? id + "-err" : "", o.hint ? id + "-hint" : ""].filter(Boolean).join(" ");
  const common = `id="${id}" name="${esc(o.name)}"${o.error ? ' aria-invalid="true"' : ""}${described ? ` aria-describedby="${described}"` : ""}${o.required ? ' aria-required="true"' : ""}${o.disabled ? " disabled" : ""}`;
  const value = str(o.value);
  let control;
  if (o.type === "select") {
    control = `<select ${common}><option value="">${esc(o.empty || "Select")}</option>${o.options.map((x) => `<option value="${esc(x)}"${x === value ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  } else if (o.type === "textarea") {
    const counter = o.maxlength ? `<span class="ma-counter" aria-hidden="true"><span data-counter-of="${id}">${value.length}</span>/${o.maxlength}</span>` : "";
    control = `<textarea ${common} rows="${o.rows || 4}"${o.maxlength ? ` maxlength="${o.maxlength}"` : ""}${o.placeholder ? ` placeholder="${esc(o.placeholder)}"` : ""}>${esc(value)}</textarea>${counter}`;
  } else if (o.type === "checkbox") {
    return `<div class="ma-field ma-check ${o.full ? "ma-full" : ""}"><label><input type="checkbox" ${common}${o.value ? " checked" : ""}${o.act ? ` data-change="${o.act}"` : ""}> <span>${esc(o.label)}</span></label>${hint}${err}</div>`;
  } else {
    control = `<input type="${o.type || "text"}" ${common} value="${esc(value)}"${o.maxlength ? ` maxlength="${o.maxlength}"` : ""}${o.placeholder ? ` placeholder="${esc(o.placeholder)}"` : ""}${o.list ? ` list="${o.list}"` : ""}${o.inputmode ? ` inputmode="${o.inputmode}"` : ""}${o.autocomplete ? ` autocomplete="${o.autocomplete}"` : ""}${o.min ? ` min="${o.min}"` : ""}${o.max ? ` max="${o.max}"` : ""}${o.pattern ? ` pattern="${o.pattern}"` : ""}>`;
  }
  const req = o.required ? ' <span class="ma-req" aria-hidden="true">*</span>' : "";
  return `<div class="ma-field ${o.full ? "ma-full" : ""}"><label for="${id}">${esc(o.label)}${req}</label>${control}${hint}${err}</div>`;
}

// Values of every named control inside an element; "a.b" names become nested objects.
function readFields(container) {
  const out = {};
  for (const el of container.querySelectorAll("input[name], select[name], textarea[name]")) {
    const keys = el.name.split(".");
    let node = out;
    for (const k of keys.slice(0, -1)) node = node[k] = node[k] && typeof node[k] === "object" ? node[k] : {};
    node[keys[keys.length - 1]] = el.type === "checkbox" ? el.checked : el.value;
  }
  return out;
}

function entryFields(kind, v, errors, p, today) {
  const e = errors || {};
  const isoToday = M.nowIso(today).slice(0, 10);
  if (kind === "education") {
    return [
      field({ p, name: "degree", label: "Degree or class", value: v.degree, error: e.degree, required: true, list: "ma-degrees", placeholder: "e.g. B.Tech, B.Com, Class 12", maxlength: M.LIMITS.degree }),
      field({ p, name: "field", label: "Field of study", value: v.field, error: e.field, placeholder: "e.g. Computer Science", maxlength: M.LIMITS.field }),
      field({ p, name: "institution", label: "College or school", value: v.institution, error: e.institution, required: true, full: true, maxlength: M.LIMITS.institution, placeholder: "e.g. Delhi University" }),
      field({ p, name: "year", label: "Year of passing", value: v.year, error: e.year, required: true, inputmode: "numeric", maxlength: 4, placeholder: "e.g. 2025", hint: "The expected year if you're still studying." }),
      field({ p, name: "score", label: "Score", value: v.score, error: e.score, placeholder: "e.g. 8.2 CGPA or 85%", maxlength: M.LIMITS.score }),
    ].join("");
  }
  if (kind === "experience") {
    const current = v.current === true || v.current === "on";
    return [
      field({ p, name: "jobTitle", label: "Role", value: v.jobTitle, error: e.jobTitle, required: true, placeholder: "e.g. Software Developer Intern", maxlength: M.LIMITS.jobTitle }),
      field({ p, name: "companyName", label: "Company or organisation", value: v.companyName, error: e.companyName, required: true, maxlength: M.LIMITS.companyName }),
      field({ p, name: "employmentType", label: "Type", type: "select", options: M.EMPLOYMENT_TYPES, value: v.employmentType, error: e.employmentType }),
      field({ p, name: "location", label: "Location", value: v.location, error: e.location, placeholder: "e.g. Pune or Remote", maxlength: M.LIMITS.location }),
      field({ p, name: "startDate", label: "Start date", type: "date", value: v.startDate, error: e.startDate, required: true, min: "1960-01-01" }),
      field({ p, name: "endDate", label: "End date", type: "date", value: current ? "" : v.endDate, error: e.endDate, required: !current, disabled: current, max: isoToday }),
      field({ p, name: "current", label: "I currently work here", type: "checkbox", value: current, full: true, act: "toggle-current" }),
      field({ p, name: "jobDescription", label: "What did you do?", type: "textarea", rows: 5, value: v.jobDescription, error: e.jobDescription, full: true, maxlength: M.LIMITS.description, placeholder: "Your work, the tools you used and the results. One point per line." }),
    ].join("");
  }
  return [
    field({ p, name: "title", label: "Project name", value: v.title, error: e.title, required: true, full: true, maxlength: M.LIMITS.projectTitle, placeholder: "e.g. College event booking app" }),
    field({ p, name: "techStack", label: "Tools and technologies", value: Array.isArray(v.techStack) ? v.techStack.join(", ") : v.techStack, error: e.techStack, full: true, placeholder: "e.g. React, Node.js, MongoDB", hint: "Separate them with commas." }),
    field({ p, name: "link", label: "Live link", type: "url", value: v.link, error: e.link, placeholder: "https://...", inputmode: "url" }),
    field({ p, name: "repoUrl", label: "Code link (GitHub etc.)", type: "url", value: v.repoUrl, error: e.repoUrl, placeholder: "https://github.com/you/project", inputmode: "url" }),
    field({ p, name: "startDate", label: "Started", type: "month", value: v.startDate, error: e.startDate, placeholder: "YYYY-MM", pattern: "\\d{4}-\\d{2}" }),
    field({ p, name: "endDate", label: "Finished", type: "month", value: v.endDate, error: e.endDate, placeholder: "YYYY-MM", pattern: "\\d{4}-\\d{2}", hint: "Leave empty if you're still working on it." }),
    field({ p, name: "description", label: "What is it, and what did you do?", type: "textarea", rows: 5, value: v.description, error: e.description, full: true, maxlength: M.LIMITS.description, placeholder: "The problem, what you built, your part in it and the result." }),
  ].join("");
}

function entryTitle(kind, x) {
  if (kind === "education") return { title: [x.degree, x.field && `(${x.field})`].filter(Boolean).join(" ") || "Education", sub: [x.institution, x.year].filter(Boolean).join(" · ") };
  if (kind === "experience") return { title: x.jobTitle || "Experience", sub: [x.companyName, [fmtMonth(x.startDate), x.current ? "Present" : fmtMonth(x.endDate)].filter(Boolean).join(" – ")].filter(Boolean).join(" · ") };
  return { title: x.title || "Project", sub: (Array.isArray(x.techStack) ? x.techStack : []).slice(0, 5).join(", ") };
}

// ---- the page ---------------------------------------------------------------------------
export function mount({ root, store, user, readCv, today = new Date() }) {
  const email = user.email;
  const state = {
    doc: null,
    editing: null, // { sec, id }
    formValues: null,
    formErrors: {},
    formError: "",
    dirty: false,
    busy: false,
    confirmDelete: null,
    skillDraft: [],
    skillActive: -1,
    cv: { phase: "idle" },
    photo: null,
    assessments: null,
    prefStatus: "",
  };
  const $ = (sel) => root.querySelector(sel);
  const view = () => M.readProfile(state.doc, { email });

  root.innerHTML = `<div class="ma-loading" role="status"><span class="ma-spinner" aria-hidden="true"></span> Loading your profile…</div>`;
  root.setAttribute("aria-busy", "true");

  // ---- rendering ---------------------------------------------------------------------
  function shell() {
    root.innerHTML = `
      <section class="ma-hero" id="ma-hero" data-ga-section="hero"></section>
      <div class="sd-wrap ma-layout">
        <nav class="ma-nav" id="ma-nav" aria-label="Profile sections"></nav>
        <div class="ma-content">
          ${SECTIONS.map((s) => `<section class="ma-card" id="ma-${s.key}" aria-labelledby="ma-${s.key}-title" tabindex="-1" data-ga-section="${s.key}"></section>`).join("")}
        </div>
      </div>
      <div class="ma-toast" id="ma-toast" role="status" aria-live="polite"></div>
      <dialog class="ma-dialog" id="ma-review" aria-labelledby="ma-review-title"></dialog>
      <input type="file" id="ma-photo-input" accept="image/jpeg,image/png,image/webp" hidden>
      <input type="file" id="ma-cv-input" accept=".pdf,.docx,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword" hidden>
      <datalist id="ma-degrees">${DEGREES.map((d) => `<option value="${esc(d)}">`).join("")}</datalist>
      <datalist id="ma-states">${M.INDIAN_STATES.map((d) => `<option value="${esc(d)}">`).join("")}</datalist>`;
    root.removeAttribute("aria-busy");
    const dlg = $("#ma-review");
    dlg.addEventListener("cancel", (ev) => { if (state.busy) ev.preventDefault(); });
    dlg.addEventListener("close", () => document.documentElement.classList.remove("ma-noscroll"));
  }

  function renderHero() {
    const v = view();
    const c = M.completion(v);
    const a = v.about;
    const photoSrc = state.photo ? state.photo.preview : M.safeHref(a.image);
    const avatar = photoSrc
      ? `<img class="ma-avatar" src="${esc(photoSrc)}" alt="Your profile photo">`
      : `<div class="ma-avatar ma-avatar-initials" aria-hidden="true">${esc(initials(a.name, a.email))}</div>`;
    const uploading = state.photo ? `<div class="ma-avatar-progress" role="status">${Math.round((state.photo.progress || 0) * 100)}%</div>` : "";
    const C = 2 * Math.PI * 52;
    const next = c.todo.slice(0, 3).map((t) => `<li><button type="button" class="ma-next-btn" data-act="goto" data-sec="${t.section}" data-item="${t.key}" data-ga-name="myaccount_next_${t.key}"><span>${esc(t.hint)}</span><span class="ma-next-pts">+${Math.round(t.weight * (1 - t.score))}%</span></button></li>`).join("");
    $("#ma-hero").innerHTML = `
      <div class="sd-wrap ma-hero-in">
        <div class="ma-id">
          <div class="ma-avatar-wrap">${avatar}${uploading}
            <button type="button" class="ma-avatar-btn" data-act="photo" aria-label="${a.image ? "Change" : "Add"} profile photo" data-ga-name="myaccount_photo"><i class="fa-solid fa-camera" aria-hidden="true"></i></button>
          </div>
          <div class="ma-id-text">
            <p class="ma-kicker">My Account</p>
            <h1 class="ma-name">${a.name ? esc(a.name) : "Your profile"}</h1>
            <p class="ma-headline">${a.headline ? esc(a.headline) : `<button type="button" class="ma-link-light" data-act="goto" data-sec="personal">+ Add a headline</button>`}</p>
            <p class="ma-contact"><span><i class="fa-solid fa-envelope" aria-hidden="true"></i> ${esc(a.email)}</span>${a.phoneNo ? `<span><i class="fa-solid fa-phone" aria-hidden="true"></i> ${esc(a.phoneNo)}</span>` : ""}</p>
          </div>
        </div>
        <div class="ma-strength">
          <div class="ma-ring-wrap" role="img" aria-label="Profile ${c.percent}% complete">
            <svg class="ma-ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="ma-ring-bg"/><circle cx="60" cy="60" r="52" class="ma-ring-fg" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - c.percent / 100)).toFixed(1)}"/></svg>
            <span class="ma-ring-num">${c.percent}%</span>
          </div>
          <div class="ma-strength-text">
            <p class="ma-strength-title">Profile strength: <strong>${strengthLabel(c.percent)}</strong></p>
            ${next ? `<ul class="ma-next">${next}</ul>` : `<p class="ma-strength-done">Your profile is complete. Keep it up to date when something changes.</p>`}
          </div>
        </div>
      </div>`;
  }

  function renderNav() {
    const c = M.completion(view());
    const current = $("#ma-nav .ma-nav-link[aria-current]")?.dataset.sec || "cv";
    $("#ma-nav").innerHTML = `<ul>${SECTIONS.map((s) => {
      let status = "";
      if (s.key === "assessments") status = state.assessments && !state.assessments.error ? `<span class="ma-nav-count">${state.assessments.done}</span>` : "";
      else if (c.done[s.key]) status = `<i class="fa-solid fa-circle-check ma-ok" aria-hidden="true"></i><span class="ma-sr">(complete)</span>`;
      else status = `<span class="ma-dot" aria-hidden="true"></span>`;
      return `<li><a class="ma-nav-link" href="#ma-${s.key}" data-sec="${s.key}"${s.key === current ? ' aria-current="true"' : ""}><i class="${s.icon} ma-nav-ico" aria-hidden="true"></i><span>${esc(s.title)}</span>${status}</a></li>`;
    }).join("")}</ul>`;
  }

  function headHtml(s, v, c) {
    let action = "";
    const editing = state.editing && state.editing.sec === s.key;
    if (EDITABLE.has(s.key) && !editing) {
      const empty = s.key === "skills" ? !v.skills.length : s.key === "about" ? !v.about.summary : s.key === "links" ? !M.LINKS.some((l) => v.social[l.key]) : s.key === "address" ? !v.address.present.city : false;
      action = `<button type="button" class="ma-btn ma-btn-soft" data-act="edit" data-sec="${s.key}" data-ga-name="myaccount_edit_${s.key}"><i class="fa-solid ${empty ? "fa-plus" : "fa-pen"}" aria-hidden="true"></i> ${empty ? "Add" : "Edit"}<span class="ma-sr"> ${esc(s.title.toLowerCase())}</span></button>`;
    } else if (LISTS.has(s.key) && !(editing && state.editing.id === "new")) {
      action = `<button type="button" class="ma-btn ma-btn-soft" data-act="add" data-sec="${s.key}" data-ga-name="myaccount_add_${s.key}"><i class="fa-solid fa-plus" aria-hidden="true"></i> Add<span class="ma-sr"> ${esc(ITEM_NAME[s.key])}</span></button>`;
    }
    const done = s.key === "assessments" || s.key === "preferences" ? null : c.done[s.key];
    const pill = done === null ? "" : done ? `<span class="ma-pill ma-pill-ok">Complete</span>` : `<span class="ma-pill">To do</span>`;
    return `<header class="ma-card-head">
        <span class="ma-card-ico" aria-hidden="true"><i class="${s.icon}"></i></span>
        <div class="ma-card-titles"><h2 id="ma-${s.key}-title">${esc(s.title)} ${pill}</h2><p>${esc(s.sub)}</p></div>
        ${action}
      </header>`;
  }

  function renderSection(key) {
    const s = SECTIONS.find((x) => x.key === key);
    const v = view();
    const c = M.completion(v);
    const el = $(`#ma-${key}`);
    if (!el) return;
    el.classList.toggle("is-editing", !!(state.editing && state.editing.sec === key));
    el.innerHTML = headHtml(s, v, c) + `<div class="ma-card-body">${bodyHtml(key, v)}</div>`;
  }

  function renderAll() {
    renderHero();
    renderNav();
    for (const s of SECTIONS) renderSection(s.key);
  }

  function refreshAround(key) {
    renderHero();
    renderNav();
    renderSection(key);
  }

  // ---- section bodies ---------------------------------------------------------------------
  function bodyHtml(key, v) {
    const editing = state.editing && state.editing.sec === key ? state.editing : null;
    switch (key) {
      case "cv": return cvBody(v);
      case "personal": return editing ? personalForm(v) : personalView(v);
      case "about": return editing ? aboutForm(v) : aboutView(v);
      case "links": return editing ? linksForm(v) : linksView(v);
      case "skills": return editing ? skillsForm() : skillsView(v);
      case "education":
      case "experience":
      case "projects": return listBody(key, v, editing);
      case "address": return editing ? addressForm(v) : addressView(v);
      case "preferences": return preferencesBody(v);
      case "assessments": return assessmentsBody();
      default: return "";
    }
  }

  function formWrap(sec, id, inner, { submit = "Save" } = {}) {
    return `<form class="ma-form" data-form="${sec}" data-id="${esc(id || "")}" novalidate>
        ${inner}
        <p class="ma-form-error" role="alert">${esc(state.formError)}</p>
        <div class="ma-actions">
          <button type="submit" class="ma-btn ma-btn-primary"${state.busy ? " disabled" : ""}>${state.busy ? '<span class="ma-spinner ma-spinner-sm" aria-hidden="true"></span> Saving…' : esc(submit)}</button>
          <button type="button" class="ma-btn ma-btn-ghost" data-act="cancel"${state.busy ? " disabled" : ""}>Cancel</button>
        </div>
      </form>`;
  }

  // CV
  function cvBody(v) {
    const a = v.about;
    const cv = state.cv;
    const err = cv.error ? `<p class="ma-alert ma-alert-err" role="alert"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i> ${esc(cv.error)}</p>` : "";
    if (cv.phase === "uploading") {
      const pct = Math.round((cv.progress || 0) * 100);
      return `<div class="ma-cv-busy" role="status">
          <div class="ma-file"><i class="fa-solid fa-file-arrow-up ma-file-ico" aria-hidden="true"></i><div><strong>${esc(cv.file.name)}</strong><span>Uploading… <span data-cv-pct>${pct}</span>%</span></div></div>
          <div class="ma-bar" aria-hidden="true"><span data-cv-bar style="width:${pct}%"></span></div>
        </div>`;
    }
    if (cv.phase === "reading") {
      return `<div class="ma-cv-busy" role="status"><span class="ma-spinner" aria-hidden="true"></span><div><strong data-cv-status-title>Reading your CV…</strong><span data-cv-status>This happens in your browser and takes a few seconds.</span></div></div>`;
    }
    if (cv.phase === "choice") {
      const canRead = cv.kind === "pdf" || cv.kind === "docx";
      const head = cv.uploaded
        ? `<p class="ma-alert ma-alert-ok"><i class="fa-solid fa-circle-check" aria-hidden="true"></i> <span><strong>${esc(cv.file.name)}</strong> is uploaded. How do you want to fill your profile?</span></p>`
        : "";
      const retry = cv.uploaded ? "" : `<button type="button" class="ma-btn ma-btn-soft" data-act="cv-retry"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> Try the upload again</button>`;
      const review = cv.proposal && cv.proposal.total ? `<button type="button" class="ma-btn ma-btn-soft" data-act="cv-review-open">Open the review again</button>` : "";
      return `${head}${err}
        <div class="ma-choices">
          <button type="button" class="ma-choice ma-choice-main" data-act="cv-fill"${canRead ? "" : " disabled"} data-ga-name="myaccount_cv_autofill">
            <span class="ma-choice-ico" aria-hidden="true"><i class="fa-solid fa-wand-magic-sparkles"></i></span>
            <span class="ma-choice-title">Fill my profile from this CV</span>
            <span class="ma-choice-desc">${canRead ? "We read your CV and show you what we found. You choose what to keep, then add the rest yourself." : "Auto-fill works with PDF and .docx files. Upload your CV as a PDF to use it."}</span>
          </button>
          <button type="button" class="ma-choice" data-act="manual" data-ga-name="myaccount_cv_manual">
            <span class="ma-choice-ico" aria-hidden="true"><i class="fa-solid fa-keyboard"></i></span>
            <span class="ma-choice-title">I'll fill it myself</span>
            <span class="ma-choice-desc">Enter your details section by section. You can come back to auto-fill any time by uploading your CV again.</span>
          </button>
        </div>
        <div class="ma-row-actions">${retry}${review}<button type="button" class="ma-btn ma-btn-link" data-act="cv-done">Close</button></div>`;
    }
    const result = cv.result ? resultHtml(cv.result) : "";
    if (a.cv) {
      const href = M.safeHref(a.cv);
      const when = a.cvUpdatedAt ? `Uploaded ${fmtDate(a.cvUpdatedAt.slice(0, 10))}` : "Uploaded";
      return `${result}${err}
        <div class="ma-file ma-file-row">
          <i class="fa-solid fa-file-pdf ma-file-ico" aria-hidden="true"></i>
          <div><strong>${esc(a.cvName || "Your CV")}</strong><span>${esc(when)}</span></div>
          <div class="ma-file-actions">
            ${href ? `<a class="ma-btn ma-btn-soft" href="${esc(href)}" target="_blank" rel="noopener noreferrer" data-ga-name="myaccount_cv_view"><i class="fa-solid fa-eye" aria-hidden="true"></i> View</a>` : ""}
            <button type="button" class="ma-btn ma-btn-soft" data-act="cv-pick" data-ga-name="myaccount_cv_replace"><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i> Replace</button>
          </div>
        </div>
        <p class="ma-note"><i class="fa-solid fa-lightbulb" aria-hidden="true"></i> Updated your CV? Upload the new one and we'll offer to fill your profile from it.</p>`;
    }
    return `${result}${err}
      <div class="ma-drop" data-drop>
        <i class="fa-solid fa-cloud-arrow-up ma-drop-ico" aria-hidden="true"></i>
        <p class="ma-drop-title">Upload your CV</p>
        <p class="ma-drop-sub">PDF or Word, up to 5 MB</p>
        <button type="button" class="ma-btn ma-btn-primary" data-act="cv-pick" data-ga-name="myaccount_cv_upload">Choose a file</button>
        <p class="ma-drop-or">or drag it here</p>
      </div>
      <ol class="ma-steps">
        <li><span>1</span> Upload your CV</li>
        <li><span>2</span> We read it in your browser, no AI</li>
        <li><span>3</span> You check what we found and save</li>
      </ol>
      <p class="ma-center"><button type="button" class="ma-btn ma-btn-link" data-act="manual">Skip, I'll fill my profile myself</button></p>`;
  }

  function resultHtml(r) {
    const text = M.describeCounts(r.counts);
    const skipped = r.skipped && r.skipped.length
      ? `<p class="ma-alert-sub">Not added because some details were missing: ${r.skipped.map((s) => esc(s.label)).join(", ")}. You can add them below.</p>`
      : "";
    return `<div class="ma-alert ma-alert-ok" role="status"><i class="fa-solid fa-circle-check" aria-hidden="true"></i><div><strong>${text ? `Added ${esc(text)} from your CV.` : "Nothing was added."}</strong> Check the sections below and fill in anything missing.${skipped}</div><button type="button" class="ma-x ma-x-sm" data-act="cv-result-close" aria-label="Dismiss">×</button></div>`;
  }

  // Personal
  function personalView(v) {
    const a = v.about;
    const age = a.dob && /^\d{4}-\d{2}-\d{2}$/.test(a.dob) ? ` (${M.yearsBetween(a.dob, today)} years)` : "";
    const row = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
    return `<dl class="ma-dl">
        ${row("Full name", a.name ? esc(a.name) : missing())}
        ${row("Email", `${esc(a.email)} <span class="ma-muted">(used to log in)</span>`)}
        ${row("Mobile", a.phoneNo ? esc(a.phoneNo) : missing())}
        ${row("Date of birth", a.dob ? esc(fmtDate(a.dob) + age) : missing())}
        ${row("Gender", a.gender ? esc(a.gender) : missing())}
        ${row("Headline", a.headline ? esc(a.headline) : missing())}
        ${row("Profile photo", a.image ? `Added <button type="button" class="ma-btn ma-btn-link" data-act="photo">Change</button>` : `${missing()} <button type="button" class="ma-btn ma-btn-link" data-act="photo">Add a photo</button>`)}
      </dl>`;
  }
  function personalForm(v) {
    const a = v.about;
    const f = state.formValues || { name: a.name, phoneNo: a.phoneNo, dob: a.dob, gender: a.gender, headline: a.headline };
    const e = state.formErrors;
    const maxDob = `${today.getUTCFullYear() - 10}-12-31`;
    return formWrap("personal", "", `
      <p class="ma-muted ma-form-note">Email: <strong>${esc(a.email)}</strong> (used to log in, can't be changed here)</p>
      <div class="ma-grid">
        ${field({ name: "name", label: "Full name", value: f.name, error: e.name, required: true, autocomplete: "name", maxlength: M.LIMITS.name })}
        ${field({ name: "phoneNo", label: "Mobile number", type: "tel", value: f.phoneNo, error: e.phoneNo, inputmode: "tel", autocomplete: "tel-national", placeholder: "10-digit mobile number", maxlength: 16 })}
        ${field({ name: "dob", label: "Date of birth", type: "date", value: f.dob, error: e.dob, min: "1920-01-01", max: maxDob, autocomplete: "bday" })}
        ${field({ name: "gender", label: "Gender", type: "select", options: M.GENDERS, value: f.gender, error: e.gender })}
        ${field({ name: "headline", label: "Headline", value: f.headline, error: e.headline, full: true, maxlength: M.LIMITS.headline, placeholder: "e.g. Final-year B.Tech student | Java developer", hint: "One line that says who you are. It shows under your name." })}
      </div>`);
  }

  // About
  function aboutView(v) {
    return v.about.summary
      ? `<p class="ma-summary">${esc(v.about.summary)}</p>`
      : `<div class="ma-empty"><p>Write 2 to 4 lines about yourself: what you study or do, what you're good at, and the kind of work you want.</p><button type="button" class="ma-btn ma-btn-primary" data-act="edit" data-sec="about">Write a summary</button></div>`;
  }
  function aboutForm(v) {
    const f = state.formValues || { summary: v.about.summary };
    return formWrap("about", "", `<div class="ma-grid">
        ${field({ name: "summary", label: "Summary", type: "textarea", rows: 6, value: f.summary, error: state.formErrors.summary, full: true, maxlength: M.LIMITS.summary, placeholder: "e.g. Final-year B.Com student with hands-on Tally and GST experience from a 6-month internship. Looking for an accounts executive role in Indore." })}
      </div>`);
  }

  // Links
  function linksView(v) {
    return `<ul class="ma-links">${M.LINKS.map((l) => {
      const href = M.safeHref(v.social[l.key]);
      const value = href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer nofollow">${esc(hostLabel(href))}</a>` : missing();
      return `<li><i class="${l.icon} ma-link-ico" aria-hidden="true"></i><span class="ma-link-label">${esc(l.label)}</span><span class="ma-link-value">${value}</span></li>`;
    }).join("")}</ul>`;
  }
  function linksForm(v) {
    const f = state.formValues || v.social;
    return formWrap("links", "", `<div class="ma-grid">
        ${M.LINKS.map((l) => field({ name: l.key, label: l.label, type: "url", value: f[l.key], error: state.formErrors[l.key], placeholder: l.example, inputmode: "url", autocomplete: "url" })).join("")}
      </div>
      <p class="ma-hint">Paste the link to your profile page. We add https:// if it's missing.</p>`);
  }

  // Skills
  function skillsView(v) {
    if (!v.skills.length) {
      return `<div class="ma-empty"><p>Add the skills you have, like tools, languages and subjects. Recruiters search by skills.</p><button type="button" class="ma-btn ma-btn-primary" data-act="edit" data-sec="skills">Add skills</button></div>`;
    }
    return `<ul class="ma-chips">${v.skills.map((s) => `<li class="ma-chip">${esc(s)}</li>`).join("")}</ul>`;
  }
  function chipsHtml() {
    return state.skillDraft.map((s, i) => `<li class="ma-chip ma-chip-edit">${esc(s)}<button type="button" class="ma-chip-x" data-act="skill-remove" data-i="${i}" aria-label="Remove ${esc(s)}">×</button></li>`).join("");
  }
  function popularHtml() {
    const have = new Set(state.skillDraft.map((s) => s.toLowerCase()));
    const names = POPULAR.map((n) => canonicalSkill(n) || n).filter((n) => !have.has(n.toLowerCase())).slice(0, 8);
    return names.length ? `<span class="ma-muted">Popular:</span> ${names.map((n) => `<button type="button" class="ma-chip ma-chip-add" data-act="skill-quick" data-name="${esc(n)}">+ ${esc(n)}</button>`).join("")}` : "";
  }
  function skillsForm() {
    return formWrap("skills", "", `
      <ul class="ma-chips" id="ma-skill-chips" aria-label="Your skills">${chipsHtml()}</ul>
      <div class="ma-combo">
        <label for="ma-skill-input">Add a skill</label>
        <div class="ma-combo-row">
          <input id="ma-skill-input" type="text" role="combobox" aria-expanded="false" aria-controls="ma-skill-list" aria-autocomplete="list" autocomplete="off" maxlength="${M.LIMITS.skill}" placeholder="Type a skill, e.g. Python, Tally, Excel" aria-describedby="ma-skill-help">
          <button type="button" class="ma-btn ma-btn-soft" data-act="skill-add">Add</button>
        </div>
        <ul class="ma-suggest" id="ma-skill-list" role="listbox" aria-label="Suggestions" hidden></ul>
        <p class="ma-hint" id="ma-skill-help">Press Enter to add. <span id="ma-skill-count">${state.skillDraft.length}</span>/${M.LIMITS.skills} skills.</p>
        <p class="ma-error" id="ma-skill-error" role="alert"></p>
      </div>
      <p class="ma-popular" id="ma-skill-popular">${popularHtml()}</p>`);
  }

  // Education / Experience / Projects
  function listBody(kind, v, editing) {
    const list = M.sortEntries(kind, v[kind]);
    const formFor = (id) => {
      const item = id === "new" ? {} : v[kind].find((x) => String(x.id) === String(id)) || {};
      const values = state.formValues || item;
      return `<div class="ma-entry-form">${formWrap(kind, id, `<h3 class="ma-form-title">${id === "new" ? "Add" : "Edit"} ${esc(ITEM_NAME[kind])}</h3><div class="ma-grid">${entryFields(kind, values, state.formErrors, kind + "-", today)}</div>`)}</div>`;
    };
    const items = list.map((x) => (editing && String(editing.id) === String(x.id) ? formFor(x.id) : entryHtml(kind, x, !!editing))).join("");
    const top = editing && editing.id === "new" ? formFor("new") : "";
    if (!list.length && !top) {
      const empty = {
        education: "Add your highest degree first, then the others. Class 10 and 12 count too.",
        experience: "Internships, part-time jobs, freelance work and volunteering all count. Freshers can skip this.",
        projects: "Show what you've built: college projects, apps, websites, research or a business idea. Recruiters love projects.",
      }[kind];
      return `<div class="ma-empty"><p>${esc(empty)}</p><button type="button" class="ma-btn ma-btn-primary" data-act="add" data-sec="${kind}">Add ${esc(ITEM_NAME[kind])}</button></div>`;
    }
    return `${top}<div class="ma-entries">${items}</div>`;
  }

  function entryHtml(kind, x, locked) {
    const id = esc(x.id);
    const { title } = entryTitle(kind, x);
    let body = "";
    if (kind === "education") {
      body = `<p class="ma-entry-sub">${esc(x.institution || "")}</p>
        <p class="ma-entry-meta">${[x.year && `Passing year ${esc(x.year)}`, x.score && `<span class="ma-badge">${esc(x.score)}</span>`].filter(Boolean).join(" · ")}</p>`;
    } else if (kind === "experience") {
      const dates = [fmtMonth(x.startDate), x.current ? "Present" : fmtMonth(x.endDate)].filter(Boolean).join(" – ");
      const len = duration(x.startDate, x.current ? "" : x.endDate, today);
      body = `<p class="ma-entry-sub">${[x.companyName, x.employmentType, x.location].filter(Boolean).map(esc).join(" · ")}</p>
        <p class="ma-entry-meta">${esc([dates, len].filter(Boolean).join(" · "))}</p>
        ${x.jobDescription ? `<p class="ma-entry-desc">${esc(x.jobDescription)}</p>` : ""}`;
    } else {
      const link = M.safeHref(x.link);
      const repo = M.safeHref(x.repoUrl);
      const dates = [fmtMonth(x.startDate), x.endDate ? fmtMonth(x.endDate) : x.startDate ? "Ongoing" : ""].filter(Boolean).join(" – ");
      const tech = Array.isArray(x.techStack) && x.techStack.length ? `<ul class="ma-chips ma-chips-sm">${x.techStack.map((t) => `<li class="ma-chip">${esc(t)}</li>`).join("")}</ul>` : "";
      body = `${dates ? `<p class="ma-entry-meta">${esc(dates)}</p>` : ""}
        ${x.description ? `<p class="ma-entry-desc">${esc(x.description)}</p>` : ""}${tech}
        ${link || repo ? `<p class="ma-entry-links">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer nofollow"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i> Live</a>` : ""}${repo ? `<a href="${esc(repo)}" target="_blank" rel="noopener noreferrer nofollow"><i class="fa-brands fa-github" aria-hidden="true"></i> Code</a>` : ""}</p>` : ""}`;
    }
    const confirming = state.confirmDelete && state.confirmDelete.sec === kind && String(state.confirmDelete.id) === String(x.id);
    const actions = locked ? "" : confirming
      ? `<div class="ma-confirm" role="group" aria-label="Delete ${esc(title)}?"><span>Delete this?</span><button type="button" class="ma-btn ma-btn-danger" data-act="delete" data-sec="${kind}" data-id="${id}"${state.busy ? " disabled" : ""}>Delete</button><button type="button" class="ma-btn ma-btn-ghost" data-act="cancel-delete">Keep</button></div>`
      : `<div class="ma-entry-actions"><button type="button" class="ma-icon-btn" data-act="edit-item" data-sec="${kind}" data-id="${id}" aria-label="Edit ${esc(title)}"><i class="fa-solid fa-pen" aria-hidden="true"></i></button><button type="button" class="ma-icon-btn" data-act="ask-delete" data-sec="${kind}" data-id="${id}" aria-label="Delete ${esc(title)}"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button></div>`;
    const mark = kind === "education" ? (x.institution || x.degree || "?") : kind === "experience" ? (x.companyName || x.jobTitle || "?") : (x.title || "?");
    return `<article class="ma-entry">
        <span class="ma-entry-mark" aria-hidden="true">${esc(mark.trim().slice(0, 1).toUpperCase())}</span>
        <div class="ma-entry-main"><h3 class="ma-entry-title">${esc(title)}</h3>${body}</div>
        ${actions}
      </article>`;
  }

  // Address
  function addressBlock(a) {
    if (!a.address && !a.city) return missing();
    return `<address class="ma-address">${esc(a.address)}${a.address ? "<br>" : ""}${esc([a.city, a.state].filter(Boolean).join(", "))}${a.zip ? ` – ${esc(a.zip)}` : ""}</address>`;
  }
  function addressView(v) {
    const ad = v.address;
    return `<div class="ma-two">
        <div><h3 class="ma-mini-title">Current address</h3>${addressBlock(ad.present)}</div>
        <div><h3 class="ma-mini-title">Permanent address</h3>${ad.sameAsPresent && (ad.present.address || ad.present.city) ? `<p>Same as current address</p>` : addressBlock(ad.permanent)}</div>
      </div>`;
  }
  function addressForm(v) {
    const f = state.formValues || { present: v.address.present, permanent: v.address.permanent, sameAsPresent: v.address.sameAsPresent };
    const e = state.formErrors;
    const same = f.sameAsPresent === true || f.sameAsPresent === "on";
    const group = (k, legend) => `<fieldset class="ma-fieldset" id="ma-addr-${k}"${k === "permanent" && same ? " hidden" : ""}><legend>${legend}</legend><div class="ma-grid">
        ${field({ name: `${k}.address`, label: "House, street, area", value: f[k] && f[k].address, error: e[`${k}.address`], full: true, maxlength: M.LIMITS.addressLine, autocomplete: k === "present" ? "street-address" : "off" })}
        ${field({ name: `${k}.city`, label: "City", value: f[k] && f[k].city, error: e[`${k}.city`], maxlength: M.LIMITS.city, autocomplete: k === "present" ? "address-level2" : "off" })}
        ${field({ name: `${k}.state`, label: "State", value: f[k] && f[k].state, error: e[`${k}.state`], list: "ma-states", maxlength: M.LIMITS.state })}
        ${field({ name: `${k}.zip`, label: "PIN code", value: f[k] && f[k].zip, error: e[`${k}.zip`], inputmode: "numeric", maxlength: 6, autocomplete: k === "present" ? "postal-code" : "off" })}
      </div></fieldset>`;
    return formWrap("address", "", `${group("present", "Current address")}
      ${field({ name: "sameAsPresent", label: "My permanent address is the same", type: "checkbox", value: same, full: true, act: "toggle-same" })}
      ${group("permanent", "Permanent address")}`);
  }

  // Preferences
  function preferencesBody(v) {
    return `<div class="ma-switches">${M.PREFERENCES.map((p) => `
        <label class="ma-switch">
          <input type="checkbox" role="switch" value="${p.value}" data-change="pref"${v.preferences.includes(p.value) ? " checked" : ""} data-ga-name="myaccount_pref_${p.value}">
          <span class="ma-switch-ui" aria-hidden="true"></span>
          <span class="ma-switch-label">${esc(p.label)}</span>
        </label>`).join("")}</div>
      <p class="ma-hint" id="ma-pref-status" aria-live="polite">${esc(state.prefStatus || "Changes save automatically.")}</p>`;
  }

  // Assessments
  function assessmentsBody() {
    const a = state.assessments;
    const links = `<div class="ma-row-actions"><a class="ma-btn ma-btn-primary" href="/test/" data-ga-name="myaccount_take_test">Take an assessment</a><a class="ma-btn ma-btn-soft" href="/myaccount/test-report/" data-ga-name="myaccount_test_report">See your full report</a></div>`;
    if (!a) return `<p class="ma-muted"><span class="ma-spinner ma-spinner-sm" aria-hidden="true"></span> Loading your results…</p>`;
    if (a.error) return `<p class="ma-muted">Your results couldn't be loaded right now.</p>${links}`;
    const pct = a.total ? Math.round((a.done / a.total) * 100) : 0;
    const recent = a.recent.length
      ? `<ul class="ma-results">${a.recent.map((r) => `<li><span class="ma-result-name">${esc(r.code)}</span>${r.percent === null ? "" : `<span class="ma-badge ${r.percent >= 60 ? "ma-badge-ok" : ""}">${r.percent}%</span>`}<span class="ma-muted">${esc(fmtDate(r.date))}</span></li>`).join("")}</ul>`
      : `<p class="ma-muted">You haven't taken an assessment yet. A good score shows recruiters you really know the skill.</p>`;
    return `<p class="ma-assess-count"><strong>${a.done}</strong> of ${a.total || a.done} assessments completed</p>
      <div class="ma-bar" aria-hidden="true"><span style="width:${pct}%"></span></div>
      ${recent}${links}`;
  }

  // ---- CV review dialog ----------------------------------------------------------------
  function reviewValueControl(f, i, kind, error) {
    const id = `ma-rv-${kind}-${i}`;
    const aria = `id="${id}" data-rv-value${error ? ` aria-invalid="true" aria-describedby="${id}-err"` : ""} aria-label="${esc(f.label)}"`;
    if (kind === "link") return `<input type="url" ${aria} value="${esc(f.value)}" inputmode="url">`;
    if (f.key === "summary") return `<textarea ${aria} rows="4" maxlength="${M.LIMITS.summary}">${esc(f.value)}</textarea>`;
    if (f.key === "gender") return `<select ${aria}>${M.GENDERS.map((g) => `<option${g === f.value ? " selected" : ""}>${g}</option>`).join("")}</select>`;
    if (f.key === "dob") return `<input type="date" ${aria} value="${esc(f.value)}">`;
    if (f.key === "phoneNo") return `<input type="tel" ${aria} value="${esc(f.value)}" inputmode="tel">`;
    if (f.key === "address") return `<p class="ma-rv-static" id="${id}">${esc(f.value)}</p>`;
    return `<input type="text" ${aria} value="${esc(f.value)}" maxlength="${f.key === "headline" ? M.LIMITS.headline : M.LIMITS.name}">`;
  }

  function reviewRow(f, i, kind, errors) {
    const error = errors[`${kind}-${i}`];
    return `<div class="ma-rv-row" data-rv="${kind}" data-i="${i}">
        <input type="checkbox" class="ma-rv-check" id="ma-rv-${kind}-${i}-c" data-rv-check${f.checked ? " checked" : ""} aria-label="Add ${esc(f.label)}">
        <label class="ma-rv-label" for="ma-rv-${kind}-${i}-c">${esc(f.label)}</label>
        <div class="ma-rv-value">${reviewValueControl(f, i, kind, error)}
          ${f.current ? `<p class="ma-rv-current">Now in your profile: ${esc(f.current)}${f.checked ? "" : " (ticking this replaces it)"}</p>` : ""}
          ${error ? `<p class="ma-error" id="ma-rv-${kind}-${i}-err">${esc(error)}</p>` : ""}
        </div>
      </div>`;
  }

  function reviewEntry(kind, e, i, errors) {
    const errs = errors[`${kind}-${i}`];
    const check = CHECK[kind](e.item, { today });
    const { title, sub } = entryTitle(kind, e.item);
    const open = !!errs || e.open;
    const needs = !check.ok;
    return `<div class="ma-rv-entry${e.duplicate ? " is-dup" : ""}${errs ? " has-error" : ""}" data-rv="entry" data-kind="${kind}" data-i="${i}">
        <div class="ma-rv-entry-top">
          <input type="checkbox" class="ma-rv-check" id="ma-rv-${kind}-${i}-c" data-rv-check${e.checked ? " checked" : ""}>
          <label for="ma-rv-${kind}-${i}-c" class="ma-rv-entry-label"><strong>${esc(title)}</strong>${sub ? `<span>${esc(sub)}</span>` : ""}</label>
          <span class="ma-rv-badges">${e.duplicate ? `<span class="ma-badge">Already in your profile</span>` : ""}${needs ? `<span class="ma-badge ma-badge-warn">Needs details</span>` : ""}</span>
          <button type="button" class="ma-btn ma-btn-link" data-act="rv-toggle" aria-expanded="${open}" aria-controls="ma-rv-${kind}-${i}-form">${open ? "Hide details" : "Edit details"}</button>
        </div>
        ${needs && !errs ? `<p class="ma-rv-needs">To add this, fill: ${esc(Object.values(check.errors).map((m) => m.split(",")[0].replace(/^(Enter|Pick|Give) (the |your )?/i, "")).join("; "))}</p>` : ""}
        ${errs ? `<p class="ma-error">Complete the fields marked below, or untick this entry.</p>` : ""}
        <div class="ma-rv-entry-form" id="ma-rv-${kind}-${i}-form"${open ? "" : " hidden"}><div class="ma-grid">${entryFields(kind, e.item, errs || {}, `rv-${kind}-${i}-`, today)}</div></div>
      </div>`;
  }

  function reviewHtml(p, errors = {}, message = "") {
    const group = (title, inner, extra = "") => (inner ? `<section class="ma-rv-group"><h3>${title}${extra}</h3>${inner}</section>` : "");
    const fields = p.fields.map((f, i) => reviewRow(f, i, "field", errors)).join("");
    const links = p.links.map((f, i) => reviewRow(f, i, "link", errors)).join("");
    const skills = p.skills.length
      ? `<div class="ma-rv-skills">${p.skills.map((s, i) => `<label class="ma-rv-chip" data-rv="skill" data-i="${i}"><input type="checkbox" data-rv-check${s.checked ? " checked" : ""}><span>${esc(s.name)}</span></label>`).join("")}</div>`
      : "";
    const entries = (kind) => p[kind].map((e, i) => reviewEntry(kind, e, i, errors)).join("");
    return `<form class="ma-review" id="ma-review-form" method="dialog" novalidate>
        <header class="ma-review-head">
          <div>
            <h2 id="ma-review-title">Check what we found in your CV</h2>
            <p>Ticked items will be added to your profile. Anything that would replace details you've already filled is left unticked. You can change the text before adding it.</p>
            ${state.cv.ocrPages ? `<p class="ma-rv-scan"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Your CV is a scanned image, so we read it letter by letter. Check names, numbers and dates carefully.</p>` : ""}
          </div>
          <button type="button" class="ma-x" data-act="review-close" aria-label="Close">×</button>
        </header>
        <div class="ma-review-body">
          ${group("Personal details", fields)}
          ${group("Profile links", links)}
          ${group("Skills", skills, p.skills.length ? ` <span class="ma-rv-tools"><button type="button" class="ma-btn ma-btn-link" data-act="rv-skills" data-on="1">Select all</button><button type="button" class="ma-btn ma-btn-link" data-act="rv-skills" data-on="0">Clear</button></span>` : "")}
          ${group("Education", entries("education"))}
          ${group("Experience", entries("experience"))}
          ${group("Projects", entries("projects"))}
        </div>
        <footer class="ma-review-foot">
          <p class="ma-form-error" role="alert">${esc(message)}</p>
          <button type="button" class="ma-btn ma-btn-ghost" data-act="review-close">Cancel</button>
          <button type="submit" class="ma-btn ma-btn-primary" id="ma-review-apply"${state.busy ? " disabled" : ""}>${state.busy ? '<span class="ma-spinner ma-spinner-sm" aria-hidden="true"></span> Adding…' : `Add <span id="ma-review-count">0</span> selected`}</button>
        </footer>
      </form>`;
  }

  function reviewCount() {
    const n = root.querySelectorAll("#ma-review [data-rv-check]:checked").length;
    const out = $("#ma-review-count");
    if (out) out.textContent = String(n);
    const btn = $("#ma-review-apply");
    if (btn && !state.busy) btn.disabled = n === 0;
  }

  function openReview(errors = {}, message = "") {
    const dlg = $("#ma-review");
    dlg.innerHTML = reviewHtml(state.cv.proposal, errors, message);
    if (!dlg.open) {
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
      document.documentElement.classList.add("ma-noscroll");
    }
    reviewCount();
  }

  function closeReview() {
    const dlg = $("#ma-review");
    if (dlg.open && typeof dlg.close === "function") dlg.close();
    dlg.removeAttribute("open");
    document.documentElement.classList.remove("ma-noscroll");
  }

  // Reads the dialog back into the proposal (ticks, edited text, entry fields).
  function collectReview() {
    const p = state.cv.proposal;
    for (const row of root.querySelectorAll("#ma-review [data-rv]")) {
      const kind = row.dataset.rv;
      const i = +row.dataset.i;
      const checked = !!row.querySelector("[data-rv-check]")?.checked;
      if (kind === "field" || kind === "link") {
        const item = (kind === "field" ? p.fields : p.links)[i];
        item.checked = checked;
        const input = row.querySelector("[data-rv-value]");
        if (input && item.key !== "address") item.value = input.value;
      } else if (kind === "skill") {
        p.skills[i].checked = checked;
      } else if (kind === "entry") {
        const e = p[row.dataset.kind][i];
        e.checked = checked;
        const form = row.querySelector(".ma-rv-entry-form");
        e.open = !form.hidden;
        const vals = readFields(form);
        if (row.dataset.kind === "projects") vals.techStack = M.splitList(vals.techStack);
        e.item = { ...e.item, ...vals };
      }
    }
    return p;
  }

  function validateReview(p) {
    const errors = {};
    p.fields.forEach((f, i) => {
      if (!f.checked) return;
      if (f.key === "phoneNo" && !/^[6-9]\d{9}$/.test(M.normalizePhone(f.value))) errors[`field-${i}`] = "Enter a 10-digit mobile number, or untick it";
      if (f.key === "dob" && M.checkPersonal({ name: "A", dob: f.value }, { today }).errors.dob) errors[`field-${i}`] = "Check the date, or untick it";
      if (f.key === "name" && M.checkPersonal({ name: f.value }, { today }).errors.name) errors[`field-${i}`] = M.checkPersonal({ name: f.value }).errors.name;
    });
    p.links.forEach((l, i) => {
      if (l.checked && M.linkError(l.key, l.value)) errors[`link-${i}`] = M.linkError(l.key, l.value);
    });
    for (const kind of ["education", "experience", "projects"]) {
      p[kind].forEach((e, i) => {
        if (!e.checked) return;
        const r = CHECK[kind](e.item, { today });
        if (!r.ok) {
          errors[`${kind}-${i}`] = r.errors;
          e.open = true;
        }
      });
    }
    return errors;
  }

  async function applyReview() {
    const p = collectReview();
    const errors = validateReview(p);
    if (Object.keys(errors).length) {
      openReview(errors, "Fix the highlighted items, or untick them.");
      const first = $("#ma-review [aria-invalid='true']") || $("#ma-review .has-error");
      if (first) {
        first.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
        if (first.focus) first.focus({ preventScroll: true });
      }
      return;
    }
    const { patch, counts, skipped } = M.applyCvProposal(state.doc, p, { today });
    if (!Object.keys(patch).length) {
      closeReview();
      state.cv = { phase: "idle" };
      renderSection("cv");
      toast("Nothing was selected, so your profile wasn't changed.");
      return;
    }
    state.busy = true;
    openReview();
    try {
      await save(patch);
      state.busy = false;
      closeReview();
      state.editing = null; // the CV may have changed what an open form showed
      state.dirty = false;
      state.cv = { phase: "idle", result: { counts, skipped } };
      track("myaccount_cv_autofill_saved", { items: Object.values(counts).reduce((a, b) => a + b, 0) });
      renderAll();
      toast(`Added ${M.describeCounts(counts)} from your CV.`);
      $("#ma-cv")?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    } catch (err) {
      state.busy = false;
      openReview({}, saveErrorText(err));
    }
  }

  // ---- saving ------------------------------------------------------------------------
  async function save(patch) {
    const written = await store.save(email, patch, state.doc);
    state.doc = M.applyPatch(state.doc, written);
  }
  function saveErrorText(err) {
    const code = (err && err.code) || "";
    if (code === "permission-denied") return "You don't have permission to save this. Please log out and log in again.";
    if (code === "unavailable" || code === "timeout" || !navigator.onLine) return "Couldn't save: you seem to be offline. Check your connection and try again.";
    return "Couldn't save right now. Please try again.";
  }

  function track(name, params) {
    try {
      if (typeof window.jdTrack === "function") window.jdTrack(name, params || {});
      else if (typeof window.gtag === "function") window.gtag("event", name, params || {});
    } catch (_) { }
  }

  let toastTimer = null;
  function toast(msg, kind = "ok") {
    const t = $("#ma-toast");
    if (!t) return;
    t.textContent = msg;
    t.className = `ma-toast is-on ${kind === "err" ? "is-err" : ""}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = "ma-toast"; }, 4200);
  }

  // ---- editing ---------------------------------------------------------------------------
  function focusForm(sec) {
    const el = $(`#ma-${sec} form input:not([type=hidden]):not([disabled]), #ma-${sec} form select, #ma-${sec} form textarea`);
    if (el) {
      el.focus({ preventScroll: true });
      const card = $(`#ma-${sec} form`);
      const r = card.getBoundingClientRect();
      if (r.top < 0 || r.top > window.innerHeight - 120) card.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    }
  }

  function openEditor(sec, id = "") {
    if (state.editing && state.dirty && !(state.editing.sec === sec && String(state.editing.id) === String(id))) {
      toast("Save or cancel the form you're editing first.", "err");
      focusForm(state.editing.sec);
      return;
    }
    const prev = state.editing && state.editing.sec;
    state.editing = { sec, id };
    state.formValues = null;
    state.formErrors = {};
    state.formError = "";
    state.dirty = false;
    state.confirmDelete = null;
    if (sec === "skills") state.skillDraft = view().skills.slice();
    if (prev && prev !== sec) renderSection(prev);
    renderSection(sec);
    focusForm(sec);
  }

  function closeEditor(focusSec) {
    const sec = state.editing && state.editing.sec;
    state.editing = null;
    state.formValues = null;
    state.formErrors = {};
    state.formError = "";
    state.dirty = false;
    if (sec) renderSection(sec);
    const target = focusSec || sec;
    if (target) ($(`#ma-${target} .ma-card-head .ma-btn`) || $(`#ma-${target}`)).focus({ preventScroll: true });
  }

  async function submitForm(form) {
    const sec = form.dataset.form;
    const id = form.dataset.id;
    const values = readFields(form);
    const v = view();
    let r = { ok: true, errors: {} };
    let patch = null;
    if (sec === "personal") {
      r = M.checkPersonal(values, { today });
      if (r.ok) patch = M.personalPatch(r.value);
    } else if (sec === "about") {
      r = M.checkAbout(values);
      if (r.ok) patch = M.aboutPatch(r.value);
    } else if (sec === "links") {
      r = M.checkLinks(values);
      if (r.ok) patch = M.linksPatch(r.value);
    } else if (sec === "address") {
      r = M.checkAddress(values);
      if (r.ok) patch = M.addressPatch(r.value);
    } else if (sec === "skills") {
      const pending = $("#ma-skill-input");
      if (pending && pending.value.trim()) addSkill(pending.value);
      patch = M.skillsPatch(state.skillDraft, state.doc);
    } else if (LISTS.has(sec)) {
      r = CHECK[sec](values, { today });
      if (r.ok) patch = { [sec]: M.upsertItem(v[sec], { ...r.value, id: id === "new" ? M.newId() : id }) };
    }
    if (!r.ok) {
      state.formValues = values;
      state.formErrors = r.errors;
      state.formError = "Please fix the fields marked in red.";
      renderSection(sec);
      const bad = $(`#ma-${sec} [aria-invalid="true"]`);
      if (bad) bad.focus();
      return;
    }
    state.busy = true;
    state.formValues = sec === "skills" ? null : values;
    state.formErrors = {};
    state.formError = "";
    if (sec !== "skills") renderSection(sec);
    else form.querySelector("button[type=submit]").disabled = true;
    try {
      await save(patch);
      state.busy = false;
      state.editing = null;
      state.formValues = null;
      state.dirty = false;
      renderHero();
      renderNav();
      renderSection(sec);
      toast(sec === "skills" ? "Skills saved." : LISTS.has(sec) ? `${ITEM_NAME[sec][0].toUpperCase() + ITEM_NAME[sec].slice(1)} saved.` : "Saved.");
      track("myaccount_save", { section: sec });
      ($(`#ma-${sec} .ma-card-head .ma-btn`) || $(`#ma-${sec}`)).focus({ preventScroll: true });
    } catch (err) {
      state.busy = false;
      state.formError = saveErrorText(err);
      renderSection(sec);
    }
  }

  async function deleteItem(sec, id) {
    state.busy = true;
    renderSection(sec);
    try {
      await save({ [sec]: M.removeItem(view()[sec], id) });
      state.busy = false;
      state.confirmDelete = null;
      refreshAround(sec);
      toast("Deleted.");
      ($(`#ma-${sec} .ma-card-head .ma-btn`) || $(`#ma-${sec}`)).focus({ preventScroll: true });
    } catch (err) {
      state.busy = false;
      renderSection(sec);
      toast(saveErrorText(err), "err");
    }
  }

  // ---- skills editor ----------------------------------------------------------------------
  function updateSkillUi() {
    const chips = $("#ma-skill-chips");
    if (chips) chips.innerHTML = chipsHtml();
    const count = $("#ma-skill-count");
    if (count) count.textContent = String(state.skillDraft.length);
    const pop = $("#ma-skill-popular");
    if (pop) pop.innerHTML = popularHtml();
  }
  function addSkill(text) {
    const name = canonicalSkill(text) || String(text || "").trim();
    const r = M.checkSkill(name, state.skillDraft);
    const errEl = $("#ma-skill-error");
    if (!r.ok) {
      if (errEl) errEl.textContent = r.error;
      return false;
    }
    if (errEl) errEl.textContent = "";
    state.skillDraft.push(r.value);
    state.dirty = true;
    updateSkillUi();
    return true;
  }
  function renderSuggestions() {
    const input = $("#ma-skill-input");
    const list = $("#ma-skill-list");
    if (!input || !list) return;
    const items = suggestSkills(input.value, state.skillDraft, 8);
    state.skillActive = Math.min(state.skillActive, items.length - 1);
    if (!items.length || !input.value.trim()) {
      list.hidden = true;
      list.innerHTML = "";
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      return;
    }
    list.innerHTML = items.map((s, i) => `<li role="option" id="ma-sug-${i}" data-name="${esc(s)}"${i === state.skillActive ? ' aria-selected="true" class="is-active"' : ' aria-selected="false"'}>${esc(s)}</li>`).join("");
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (state.skillActive >= 0) input.setAttribute("aria-activedescendant", `ma-sug-${state.skillActive}`);
    else input.removeAttribute("aria-activedescendant");
  }
  function pickSkill(name) {
    const input = $("#ma-skill-input");
    if (addSkill(name) && input) {
      input.value = "";
      state.skillActive = -1;
      renderSuggestions();
      input.focus();
    }
  }

  // ---- uploads ---------------------------------------------------------------------------
  async function onPhotoFile(file) {
    const err = M.checkImageFile(file);
    if (err) {
      toast(err, "err");
      return;
    }
    const preview = URL.createObjectURL(file);
    state.photo = { preview, progress: 0 };
    renderHero();
    try {
      const { url } = await store.upload("image", email, file, (p) => {
        state.photo.progress = p;
        const el = $(".ma-avatar-progress");
        if (el) el.textContent = `${Math.round(p * 100)}%`;
      });
      await save({ "about.image": url });
      toast("Profile photo updated.");
      track("myaccount_photo_saved");
    } catch (e) {
      toast("Couldn't upload the photo. Please try again.", "err");
    } finally {
      URL.revokeObjectURL(preview);
      state.photo = null;
      renderHero();
      renderNav();
      renderSection("personal");
    }
  }

  async function onCvFile(file) {
    const err = M.checkCvFile(file);
    if (err) {
      state.cv = { phase: "idle", error: err };
      renderSection("cv");
      return;
    }
    const kind = file.name.toLowerCase().endsWith(".pdf") ? "pdf" : file.name.toLowerCase().endsWith(".docx") ? "docx" : "doc";
    state.cv = { phase: "uploading", file, kind, progress: 0 };
    renderSection("cv");
    $("#ma-cv").scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    try {
      const { url } = await store.upload("cv", email, file, (p) => {
        state.cv.progress = p;
        const pct = Math.round(p * 100);
        const a = $("[data-cv-pct]");
        const b = $("[data-cv-bar]");
        if (a) a.textContent = String(pct);
        if (b) b.style.width = pct + "%";
      });
      await save({ "about.cv": url, "about.cvName": file.name.slice(-120), "about.cvUpdatedAt": M.nowIso() });
      state.cv = { phase: "choice", file, kind, uploaded: true };
      track("myaccount_cv_uploaded", { type: kind });
    } catch (e) {
      state.cv = { phase: "choice", file, kind, uploaded: false, error: "Your CV couldn't be uploaded. You can still fill your profile from it, and try the upload again." };
    }
    refreshAround("cv");
    $("#ma-cv .ma-choice:not([disabled])")?.focus({ preventScroll: true });
  }

  async function fillFromCv() {
    const cv = state.cv;
    if (!cv.file) return;
    cv.phase = "reading";
    cv.error = "";
    renderSection("cv");
    try {
      const { lines, ocrPages = 0 } = await readCv(cv.file, {
        onProgress: (p) => {
          if (p.stage !== "ocr") return;
          const title = $("[data-cv-status-title]");
          const note = $("[data-cv-status]");
          if (title) title.textContent = `Reading your scanned CV… ${Math.round((p.progress || 0) * 100)}%`;
          if (note) note.textContent = `This CV is an image, so we're reading it letter by letter (page ${p.page} of ${p.pages}). It can take up to a minute.`;
        },
      });
      cv.ocrPages = ocrPages;
      const parsed = parseCv(lines, { now: today });
      const proposal = M.buildCvProposal(state.doc, parsed);
      cv.phase = "choice";
      cv.proposal = proposal;
      if (!proposal.total) {
        const found = parsed.name || parsed.skills.length || parsed.education.length || parsed.experience.length;
        cv.error = parsed.warnings.includes("no-text")
          ? "We couldn't read the text in this CV, even as a scanned image. Please fill your details yourself, or upload a clearer PDF (for example one saved from Word or Google Docs)."
          : found
            ? "Your profile already has everything we found in this CV."
            : "We couldn't find profile details in this CV. Please fill them in yourself.";
        renderSection("cv");
        return;
      }
      track("myaccount_cv_autofill_review", { items: proposal.total });
      renderSection("cv");
      openReview();
    } catch (e) {
      cv.phase = "choice";
      cv.error = (e && e.message) || "Your CV couldn't be read.";
      renderSection("cv");
    }
  }

  function goManual() {
    state.cv = { ...state.cv, phase: "idle", error: "" };
    renderSection("cv");
    $("#ma-personal").scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    openEditor("personal");
  }

  function goto(sec, item) {
    if (item === "photo") {
      $("#ma-photo-input").click();
      return;
    }
    const el = $(`#ma-${sec}`);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    if (sec === "cv") {
      const b = $("#ma-cv [data-act='cv-pick']");
      if (b) b.focus({ preventScroll: true });
    } else if (EDITABLE.has(sec)) openEditor(sec);
    else if (LISTS.has(sec)) openEditor(sec, "new");
    else el.focus({ preventScroll: true });
  }

  // ---- events -----------------------------------------------------------------------------
  root.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-act]");
    if (btn && root.contains(btn)) {
      const act = btn.dataset.act;
      const sec = btn.dataset.sec;
      const id = btn.dataset.id;
      switch (act) {
        case "edit": openEditor(sec); break;
        case "add": openEditor(sec, "new"); break;
        case "edit-item": openEditor(sec, id); break;
        case "cancel": closeEditor(); break;
        case "ask-delete": state.confirmDelete = { sec, id }; renderSection(sec); $(`#ma-${sec} .ma-confirm .ma-btn-danger`)?.focus(); break;
        case "cancel-delete": { const s = state.confirmDelete && state.confirmDelete.sec; state.confirmDelete = null; if (s) renderSection(s); break; }
        case "delete": deleteItem(sec, id); break;
        case "goto": goto(sec, btn.dataset.item); break;
        case "photo": $("#ma-photo-input").click(); break;
        case "cv-pick": $("#ma-cv-input").click(); break;
        case "cv-retry": if (state.cv.file) onCvFile(state.cv.file); break;
        case "cv-fill": fillFromCv(); break;
        case "cv-review-open": openReview(); break;
        case "cv-done": state.cv = { phase: "idle" }; renderSection("cv"); break;
        case "cv-result-close": state.cv = { phase: "idle" }; renderSection("cv"); break;
        case "manual": goManual(); break;
        case "skill-add": { const input = $("#ma-skill-input"); if (input && input.value.trim()) pickSkill(input.value); break; }
        case "skill-quick": addSkill(btn.dataset.name); break;
        case "skill-remove": state.skillDraft.splice(+btn.dataset.i, 1); state.dirty = true; updateSkillUi(); $("#ma-skill-input")?.focus(); break;
        case "review-close": closeReview(); break;
        case "rv-toggle": {
          const entry = btn.closest(".ma-rv-entry");
          const form = entry.querySelector(".ma-rv-entry-form");
          form.hidden = !form.hidden;
          btn.setAttribute("aria-expanded", String(!form.hidden));
          btn.textContent = form.hidden ? "Edit details" : "Hide details";
          if (!form.hidden) form.querySelector("input, select, textarea")?.focus();
          break;
        }
        case "rv-skills": for (const c of root.querySelectorAll("#ma-review [data-rv='skill'] input")) c.checked = btn.dataset.on === "1"; reviewCount(); break;
        default: break;
      }
      return;
    }
    const opt = ev.target.closest("#ma-skill-list [role=option]");
    if (opt) pickSkill(opt.dataset.name);
  });

  root.addEventListener("submit", (ev) => {
    const form = ev.target;
    if (form.id === "ma-review-form") {
      ev.preventDefault();
      if (!state.busy) applyReview();
      return;
    }
    if (form.dataset.form) {
      ev.preventDefault();
      if (!state.busy) submitForm(form);
    }
  });

  root.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.closest && t.closest("form.ma-form")) state.dirty = true;
    if (t.id === "ma-skill-input") {
      state.skillActive = -1;
      renderSuggestions();
      const errEl = $("#ma-skill-error");
      if (errEl) errEl.textContent = "";
    }
    const counter = t.id && root.querySelector(`[data-counter-of="${t.id}"]`);
    if (counter) counter.textContent = String(t.value.length);
  });

  root.addEventListener("change", async (ev) => {
    const t = ev.target;
    if (t.id === "ma-photo-input") {
      const f = t.files && t.files[0];
      t.value = "";
      if (f) onPhotoFile(f);
      return;
    }
    if (t.id === "ma-cv-input") {
      const f = t.files && t.files[0];
      t.value = "";
      if (f) onCvFile(f);
      return;
    }
    if (t.matches("#ma-review [data-rv-check]")) {
      reviewCount();
      return;
    }
    const act = t.dataset.change;
    if (act === "toggle-current") {
      const form = t.closest(".ma-grid");
      const end = form && form.querySelector("input[name='endDate']");
      if (end) {
        end.disabled = t.checked;
        if (t.checked) end.value = "";
      }
    } else if (act === "toggle-same") {
      const group = $("#ma-addr-permanent");
      if (group) group.hidden = t.checked;
    } else if (act === "pref") {
      const list = [...root.querySelectorAll("[data-change='pref']")].filter((c) => c.checked).map((c) => c.value);
      const status = $("#ma-pref-status");
      if (status) status.textContent = "Saving…";
      try {
        await save(M.preferencesPatch(list));
        state.prefStatus = "Saved.";
        if (status) status.textContent = "Saved.";
        renderNav();
        track("myaccount_preferences", { value: list.join(",") || "none" });
      } catch (err) {
        t.checked = !t.checked;
        state.prefStatus = saveErrorText(err);
        if (status) status.textContent = state.prefStatus;
      }
    }
  });

  root.addEventListener("keydown", (ev) => {
    const t = ev.target;
    if (t.id !== "ma-skill-input") return;
    const options = root.querySelectorAll("#ma-skill-list [role=option]");
    if (ev.key === "ArrowDown" && options.length) {
      ev.preventDefault();
      state.skillActive = (state.skillActive + 1) % options.length;
      renderSuggestions();
    } else if (ev.key === "ArrowUp" && options.length) {
      ev.preventDefault();
      state.skillActive = state.skillActive <= 0 ? options.length - 1 : state.skillActive - 1;
      renderSuggestions();
    } else if (ev.key === "Enter" || ev.key === ",") {
      ev.preventDefault();
      const active = state.skillActive >= 0 && options[state.skillActive];
      const value = active ? active.dataset.name : t.value.replace(/,$/, "");
      if (value.trim()) pickSkill(value);
    } else if (ev.key === "Escape" && !$("#ma-skill-list").hidden) {
      ev.preventDefault();
      ev.stopPropagation();
      state.skillActive = -1;
      $("#ma-skill-list").hidden = true;
      t.setAttribute("aria-expanded", "false");
    } else if (ev.key === "Backspace" && !t.value && state.skillDraft.length) {
      state.skillDraft.pop();
      state.dirty = true;
      updateSkillUi();
    }
  });

  // drag and drop a CV
  root.addEventListener("dragover", (ev) => {
    const zone = ev.target.closest && ev.target.closest("[data-drop]");
    if (!zone) return;
    ev.preventDefault();
    zone.classList.add("is-over");
  });
  root.addEventListener("dragleave", (ev) => {
    const zone = ev.target.closest && ev.target.closest("[data-drop]");
    if (zone && !zone.contains(ev.relatedTarget)) zone.classList.remove("is-over");
  });
  root.addEventListener("drop", (ev) => {
    const zone = ev.target.closest && ev.target.closest("[data-drop]");
    if (!zone) return;
    ev.preventDefault();
    zone.classList.remove("is-over");
    const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) onCvFile(f);
  });

  window.addEventListener("beforeunload", (ev) => {
    if (state.dirty || state.cv.phase === "uploading" || state.photo) {
      ev.preventDefault();
      ev.returnValue = "";
    }
  });

  // Highlights the section being read: the last one whose top has passed
  // a line near the top of the window (the last one at the very bottom).
  function markCurrent(key) {
    for (const a of root.querySelectorAll(".ma-nav-link")) {
      if (a.dataset.sec === key) {
        if (!a.hasAttribute("aria-current")) {
          a.setAttribute("aria-current", "true");
          if (a.scrollIntoView && window.innerWidth < 992) a.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      } else a.removeAttribute("aria-current");
    }
  }
  function watchSections() {
    let queued = false;
    let lockUntil = 0; // after a nav click, keep that item while the page scrolls to it
    const update = () => {
      queued = false;
      if (Date.now() < lockUntil) return;
      const line = Math.min(160, window.innerHeight * 0.3);
      let key = SECTIONS[0].key;
      for (const s of SECTIONS) {
        const el = $(`#ma-${s.key}`);
        if (el && el.getBoundingClientRect().top <= line) key = s.key;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        const last = [...SECTIONS].reverse().find((s) => { const r = $(`#ma-${s.key}`)?.getBoundingClientRect(); return r && r.top < window.innerHeight; });
        if (last && $(`#ma-${key}`).getBoundingClientRect().bottom < line) key = last.key;
      }
      markCurrent(key);
    };
    window.addEventListener("scroll", () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });
    root.addEventListener("click", (ev) => {
      const a = ev.target.closest(".ma-nav-link");
      if (!a) return;
      lockUntil = Date.now() + 1000;
      markCurrent(a.dataset.sec);
    });
    update();
  }

  // ---- start ------------------------------------------------------------------------------
  return (async () => {
    try {
      state.doc = await store.loadProfile(user);
    } catch (err) {
      root.removeAttribute("aria-busy");
      root.innerHTML = `<div class="ma-fatal" role="alert"><h1>We couldn't load your profile</h1><p>${esc(err && err.code === "permission-denied" ? "Your login has expired. Please log in again." : "Please check your connection and try again.")}</p><button type="button" class="ma-btn ma-btn-primary" onclick="location.reload()">Try again</button></div>`;
      return null;
    }
    shell();
    renderAll();
    watchSections();
    const hash = decodeURIComponent(location.hash || "").replace(/^#(ma-)?/, "");
    if (SECTIONS.some((s) => s.key === hash)) setTimeout(() => $(`#ma-${hash}`).scrollIntoView({ block: "start" }), 50);
    store.loadAssessments(email)
      .then((r) => { state.assessments = M.summarizeAssessments(r.results, r.total); })
      .catch(() => { state.assessments = { error: true }; })
      .finally(() => { renderSection("assessments"); renderNav(); });
    return { state };
  })();
}
