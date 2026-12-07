import { t, send, el, show } from "./i18n.js";

const app = document.getElementById("app");
const PROFILE = "/admin/profile";

function header(sub) {
  return el("div", { class: "head" },
    el("img", { src: "icons/icon-48.png", alt: "" }),
    el("div", {}, el("h1", {}, t("title")), el("p", {}, sub || t("subtitle"))));
}

async function render() {
  show(app, header(), el("div", { class: "row muted" }, el("span", { class: "spinner" })));
  const conn = await send({ type: "get-connection" });
  if (!conn?.connected) return renderConnect(conn?.error);
  renderReady(conn);
}

function renderConnect(error) {
  const input = el("input", { type: "text", placeholder: t("pasteCode"), autocomplete: "off" });
  const msg = el("div", { class: error ? "note bad" : "hidden" }, error || "");
  const go = el("button", { class: "btn primary", onclick: async () => {
    const [crmUrl, token] = input.value.trim().split("|");
    go.disabled = true;
    const r = await send({ type: "save-connection", crmUrl, token });
    go.disabled = false;
    if (r?.ok) return render();
    msg.className = "note bad";
    msg.textContent = r?.error || "Error";
  } }, t("connect"));
  show(app, 
    header(),
    el("div", { class: "card" },
      el("div", {}, t("notConnected")),
      el("button", { class: "btn block primary", onclick: () => chrome.tabs.create({ url: `https://www.ofgllc.com${PROFILE}` }) }, t("openProfile")),
      el("div", { class: "small muted" }, t("profileHint")),
      el("div", { class: "row", style: "flex-wrap: nowrap" }, input, go),
      msg),
  );
}

function renderReady(conn) {
  const steps = ["stepLoad", "stepPdf", "stepMatch"].map((k) => el("div", { class: "step" }, el("span", { class: "dot" }, "•"), t(k)));
  const stepsBox = el("div", { class: "steps hidden" }, steps);
  const err = el("div", { class: "hidden" });
  const btn = el("button", { class: "btn block primary", onclick: async () => {
    btn.disabled = true;
    err.className = "hidden";
    stepsBox.classList.remove("hidden");
    // The steps run in one background call; show them advancing so the wait reads as progress.
    let i = 0;
    const mark = () => steps.forEach((s, j) => (s.className = `step ${j < i ? "done" : j === i ? "on" : ""}`));
    mark();
    const timer = setInterval(() => { if (i < steps.length - 1) { i++; mark(); } }, 2500);
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const r = await send({ type: "capture", tabId: tab?.id });
    clearInterval(timer);
    btn.disabled = false;
    if (r?.ok) return window.close(); // review window is open
    stepsBox.classList.add("hidden");
    if (r?.code === "not_connected") return renderConnect(r.error);
    err.className = "note bad";
    err.textContent = r?.error || "Error";
  } }, t("send"));
  show(app, 
    header(t("connectedAs", { name: conn.name || conn.email })),
    el("div", { class: "card" }, btn, el("div", { class: "small muted" }, t("sendHint")), stepsBox, err),
    el("div", { class: "row" },
      el("button", { class: "btn ghost small", onclick: () => chrome.tabs.create({ url: `${conn.crmUrl}${PROFILE}` }) }, "CRM"),
      el("button", { class: "btn ghost small", style: "margin-left:auto", onclick: async () => { await send({ type: "disconnect" }); render(); } }, t("disconnect"))),
  );
}

render();
