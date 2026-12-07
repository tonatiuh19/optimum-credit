import { t, send, el, show } from "./i18n.js";

const app = document.getElementById("app");
const jobId = new URLSearchParams(location.search).get("job");
let job = null;
let selected = null; // client_id
let startingPoint = false;

const header = () =>
  el("div", { class: "head" }, el("img", { src: "icons/icon-48.png", alt: "" }), el("div", {}, el("h1", {}, t("reviewTitle")), el("p", {}, job?.fileName || "")));

const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

async function load() {
  const r = await send({ type: "get-job", jobId });
  job = r?.job;
  if (!job) return show(app, el("div", { class: "note bad" }, t("expired")), el("button", { class: "btn", onclick: () => window.close() }, t("close")));
  const res = job.result;
  // Pre-select only a sure match (staff still click Create to confirm).
  selected = res.sure ? res.candidates[0]?.client_id ?? null : null;
  render();
}

function candidateCard(c) {
  const isSel = c.client_id === selected;
  return el("div", { class: `cand ${isSel ? "selected" : ""}`, onclick: () => { selected = c.client_id; startingPoint = false; render(); } },
    el("div", { class: "row" },
      el("span", { class: "name" }, c.name),
      el("span", { class: "chip round" }, t("roundN", { n: c.round_number })),
      el("span", { class: "bar", title: `${c.score}%` }, el("i", { style: `width:${c.score}%` })),
      el("span", { class: "small muted" }, `${c.score}%`)),
    el("div", { class: "row" }, c.reasons.map((k) => el("span", { class: "chip" }, t(`reason_${k}`)))),
    c.blocker ? el("div", { class: "note bad" }, c.blocker) : null,
    isSel ? c.warnings.map((w) => el("div", { class: "note warn" }, w)) : null);
}

function searchBox() {
  const results = el("div", { class: "list" });
  let timer;
  const input = el("input", { type: "text", placeholder: t("search"), oninput: () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) return results.replaceChildren();
    timer = setTimeout(async () => {
      const r = await send({ type: "search-clients", search: q });
      results.replaceChildren(...(r?.clients || []).map((c) =>
        el("button", { class: "btn", style: "justify-content:flex-start", onclick: () => pick(c.id) }, c.name, el("span", { class: "small muted" }, c.pipeline_stage.replace("_", " ")))));
    }, 250);
  } });
  return el("div", { class: "list" }, input, results);
}

async function pick(clientId) {
  show(app, header(), el("div", { class: "row muted" }, el("span", { class: "spinner" })));
  const r = await send({ type: "reidentify", jobId, clientId });
  if (!r?.ok) return fail(r?.error);
  job.result = r.result;
  selected = r.result.candidates[0]?.client_id === clientId ? clientId : null;
  render();
}

function fail(msg) {
  show(app, header(), el("div", { class: "note bad" }, msg || "Error"), el("button", { class: "btn", onclick: load }, t("retry")));
}

function render() {
  const res = job.result;
  const cand = res.candidates.find((c) => c.client_id === selected) || null;
  const meta = [fmtSize(job.byteSize), res.file.pages ? t("pages", { n: res.file.pages }) : null, res.file.report_date].filter(Boolean).join(" · ");
  const canStart = cand && res.complete && !cand.blocker && (cand.prior_session_id || (cand.needs_before && startingPoint));

  const startBtn = el("button", { class: "btn block success", disabled: !canStart, onclick: async () => {
    startBtn.disabled = true;
    startBtn.replaceChildren(el("span", { class: "spinner" }), t("starting"));
    const r = await send({
      type: "start", jobId, clientId: cand.client_id, caseId: cand.case_id, roundNumber: cand.round_number,
      priorSessionId: cand.prior_session_id, startingPoint: cand.needs_before && startingPoint,
      spanish: cand.preferred_language === "es", clientName: cand.name,
    });
    if (!r?.ok) {
      startBtn.disabled = false;
      startBtn.textContent = t("start", { n: cand.round_number, name: cand.name });
      app.append(el("div", { class: "note bad" }, r?.error || "Error"));
      return;
    }
    show(app, header(),
      el("div", { class: "card" },
        el("div", { class: "note ok" }, `✓ ${t("done")}`),
        el("div", { class: "small muted" }, t("doneHint")),
        el("button", { class: "btn block primary", onclick: () => { chrome.tabs.create({ url: r.clientUrl }); window.close(); } }, t("openClient")),
        el("button", { class: "btn ghost", onclick: () => window.close() }, t("close"))));
  } }, cand ? t("start", { n: cand.round_number, name: cand.name }) : t("notSure"));

  show(app, 
    header(),
    el("div", { class: "small muted" }, meta),
    !res.complete ? el("div", { class: "note bad" }, res.incomplete_reason || t("incomplete")) : null,
    res.picked_client_missing ? el("div", { class: "note bad" }, t("pickedNoCase")) : null,
    res.duplicate ? el("div", { class: "note bad" }, t("duplicate", { name: res.duplicate.client_name || "—", round: res.duplicate.round_number ?? "?" })) : null,
    el("div", { class: res.sure ? "note ok" : "note info" }, res.candidates.length ? (res.sure ? t("sure") : t("notSure")) : t("noMatch")),
    el("div", { class: "list" }, res.candidates.map(candidateCard)),
    searchBox(),
    cand?.needs_before && !cand.blocker
      ? el("div", { class: "card" },
          el("div", { class: "small" }, t("round1")),
          el("label", { class: "row small" },
            el("input", { type: "checkbox", checked: startingPoint, onchange: (e) => { startingPoint = e.target.checked; render(); } }),
            t("useStartingPoint")))
      : null,
    startBtn,
    !res.complete ? el("button", { class: "btn", onclick: () => window.close() }, t("close")) : null,
  );
}

load();
