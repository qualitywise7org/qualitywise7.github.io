// ============================================================
// "Work profiles that fit you" in the full Findme report.
//
// The recommendWorkProfiles Cloud Function picks the profiles (rules only, no
// AI). This module builds the request from a report and renders the section
// for each state: loading, ready, error. The "why it fits" lines are written
// here from the codes the function returns, so switching language needs no
// new call.
//
// Pure ES module: no DOM, no network, so the Node tests run the same code.
// ============================================================

export const WORK_PROFILE_COUNT = 6;

const T = {
  en: {
    title: "Work profiles that fit you",
    intro: "Real jobs from our worldwide list of work profiles, picked using your report.",
    loading: "Finding work profiles that fit you…",
    error: "We couldn't load work profiles right now.",
    needLogin: "Log in again to see work profiles.",
    retry: "Try again",
    what: "What you'd do", where: "Where", skills: "Skills and tools", why: "Why it fits",
    area: (label, match) => `Matches your interest in ${label} (${match}%)`,
    // labels already contain "and", so two items are joined with "plus"
    also: (labels) => `Also draws on ${labels.join(", plus ")}`,
    strengths: (labels) => `Uses your ${labels.length > 1 ? "strengths" : "strength"} in ${labels.map((x) => x.toLowerCase()).join(", plus ")}`,
    v_security: "Steady salaried work, and stability matters to you",
    v_autonomy: "You can work on your own terms, and freedom matters to you",
    v_autonomy_option: "Some people do this work independently, and freedom matters to you",
  },
  hi: {
    title: "Tumhare liye sahi work profiles",
    intro: "Duniya bhar ke work profiles ki list se asli jobs, tumhari report ke hisaab se chuni gayi.",
    loading: "Tumhare liye work profiles dhoondh rahe hain…",
    error: "Abhi work profiles load nahi ho paaye.",
    needLogin: "Work profiles dekhne ke liye dobara login karo.",
    retry: "Phir try karo",
    what: "Kya karoge", where: "Kahan", skills: "Skills aur tools", why: "Ye kyun suit karta hai",
    area: (label, match) => `Tumhare ${label} interest se match (${match}%)`,
    also: (labels) => `Isme ${labels.join(", ")} bhi aata hai`,
    strengths: (labels) => `Isme tumhari strength kaam aati hai: ${labels.join(", ")}`,
    v_security: "Salary wala pakka kaam, aur tumhe stability chahiye",
    v_autonomy: "Apne hisaab se kaam kar sakte ho, aur tumhe freedom chahiye",
    v_autonomy_option: "Kuch log ye kaam apne hisaab se (self-employed) bhi karte hain, aur tumhe freedom chahiye",
  },
};
export const workProfileStrings = (lang) => T[lang === "hi" ? "hi" : "en"];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The callable's input, from a full report. Only career-area matches and dim
// keys leave the browser: no answers, no free text, no personal details.
export function workProfileRequest(report, { count = WORK_PROFILE_COUNT } = {}) {
  return {
    ranking: (report.ranking || []).map((r) => ({ key: r.key, match: r.match })),
    strengths: (report.talents || []).map((x) => x.dim),
    values: (report.values || []).map((x) => x.dim),
    stage: report.stage || null,
    count,
  };
}

// "Why it fits" lines for one returned profile.
export function workProfileReasons(p, { lang = "en", bank } = {}) {
  const t = workProfileStrings(lang);
  const clusters = (bank && bank.clusters) || {};
  const dimInfo = (bank && bank.dim_info) || {};
  const areaLabel = (k) => (clusters[k] ? (lang === "hi" ? clusters[k].hi || clusters[k].label : clusters[k].label) : k);
  const dimLabel = (d) => (dimInfo[d] && dimInfo[d].label) || d;
  const out = [];
  if (p.area) out.push(t.area(areaLabel(p.area), p.areaMatch));
  if (p.alsoAreas && p.alsoAreas.length) out.push(t.also(p.alsoAreas.map(areaLabel)));
  if (p.strengths && p.strengths.length) out.push(t.strengths(p.strengths.map(dimLabel)));
  for (const v of p.valueFit || []) if (t[v]) out.push(t[v]);
  return out;
}

// state: { status: "loading" } | { status: "ready", result } | { status: "error", code }
// Returns "" when there is nothing to show (no state, or no profiles).
export function renderWorkProfilesHTML(state, { lang = "en", bank } = {}) {
  if (!state) return "";
  const t = workProfileStrings(lang);
  const head = `<h3 id="fm-h-wp">${esc(t.title)}</h3>`;
  const open = (busy) => `<section class="fm-block fm-wp-block" aria-labelledby="fm-h-wp"${busy ? ' aria-busy="true"' : ""}>`;

  if (state.status === "loading") {
    const skel = `<div class="fm-wp fm-wp-skel" aria-hidden="true"><span class="fm-skel"></span><span class="fm-skel fm-skel-s"></span><span class="fm-skel"></span></div>`;
    return `${open(true)}${head}
      <p class="fm-wp-status no-print">${esc(t.loading)}</p>
      <div class="fm-wp-grid no-print">${skel.repeat(2)}</div>
    </section>`;
  }

  if (state.status === "error") {
    const msg = state.code === "unauthenticated" || state.code === "functions/unauthenticated" ? t.needLogin : t.error;
    return `<section class="fm-block fm-wp-block no-print" aria-labelledby="fm-h-wp">${head}
      <p class="fm-wp-status" role="status">${esc(msg)}</p>
      <button type="button" class="sd-btn sd-btn-ghost fm-wp-retry" data-fm-action="wp-retry" data-ga-name="findme_work_profiles_retry">${esc(t.retry)}</button>
    </section>`;
  }

  const profiles = (state.result && state.result.profiles) || [];
  if (state.status !== "ready" || !profiles.length) return "";
  const clusters = (bank && bank.clusters) || {};
  const cards = profiles.map((p) => {
    const c = clusters[p.area];
    const areaLabel = c ? (lang === "hi" ? c.hi || c.label : c.label) : "";
    const chips = [
      c ? `<li>${esc(c.emoji)} ${esc(areaLabel)}</li>` : "",
      p.careerLevel ? `<li>${esc(p.careerLevel)}</li>` : "",
      p.engagementText ? `<li>${esc(String(p.engagementText).split("|").map((s) => s.trim()).filter(Boolean).join(", "))}</li>` : "",
    ].join("");
    const reasons = workProfileReasons(p, { lang, bank });
    return `
      <article class="fm-wp" data-wp-id="${esc(p.id)}">
        <h4>${esc(p.title)}</h4>
        <ul class="fm-chips fm-wp-chips">${chips}</ul>
        ${p.responsibilities ? `<p class="fm-wp-line"><strong>${esc(t.what)}:</strong> ${esc(p.responsibilities)}</p>` : ""}
        ${p.workplaces ? `<p class="fm-wp-line"><strong>${esc(t.where)}:</strong> ${esc(p.workplaces)}</p>` : ""}
        ${p.skills ? `<p class="fm-wp-line"><strong>${esc(t.skills)}:</strong> ${esc(p.skills)}</p>` : ""}
        ${reasons.length ? `<h5>${esc(t.why)}</h5><ul class="fm-reasons">${reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
      </article>`;
  }).join("");
  return `${open(false)}${head}
      <p class="fm-wp-intro">${esc(t.intro)}</p>
      <div class="fm-wp-grid">${cards}
      </div>
    </section>`;
}
