// Send report to OFG — service worker.
// 1) save-connection: token from the CRM Profile page (or a pasted code), validated first.
// 2) capture: scroll the report page so every account loads, print it to PDF (same engine as
//    Chrome's Print → Save as PDF), ask the CRM which client / round it is, and open the review
//    window. Nothing is sent to a client from here — the report lands as a draft in the CRM.

const ALLOWED_CRM = ["https://www.ofgllc.com", "https://ofgllc.com", "https://localhost:8080", "http://localhost:8080"];
const MAX_BYTES = 4 * 1024 * 1024; // same per-file limit as the CRM upload

async function connection() {
  const { connection } = await chrome.storage.local.get("connection");
  return connection || null;
}

async function api(path, init = {}) {
  const c = await connection();
  if (!c) throw Object.assign(new Error("Not connected"), { code: "not_connected" });
  const res = await fetch(`${c.crmUrl}/api${path}`, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${c.token}` },
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    await chrome.storage.local.remove("connection");
    throw Object.assign(new Error(body.error || "Connection expired — connect again from your CRM Profile."), { code: "not_connected" });
  }
  if (!res.ok) throw new Error(body.error || `CRM error ${res.status}`);
  return body;
}

async function saveConnection({ token, crmUrl, name }) {
  if (!ALLOWED_CRM.includes(crmUrl)) return { ok: false, error: "This is not the OFG CRM." };
  const res = await fetch(`${crmUrl}/api/admin/report-extension/me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return { ok: false, error: "This code is not valid anymore. Create a new one in your CRM Profile." };
  const me = await res.json();
  await chrome.storage.local.set({ connection: { token, crmUrl, name: me.name || name, email: me.email || "" } });
  return { ok: true, name: me.name || name };
}

/** Scroll through the page until its height stops growing (lazy-loaded accounts), then back to top. */
function scrollToLoadEverything() {
  return new Promise((resolve) => {
    const started = Date.now();
    let lastHeight = 0;
    let stableSince = Date.now();
    const scroller = document.scrollingElement || document.documentElement;
    const tick = () => {
      const h = scroller.scrollHeight;
      if (h !== lastHeight) {
        lastHeight = h;
        stableSince = Date.now();
      }
      scroller.scrollBy(0, Math.max(400, window.innerHeight * 0.9));
      const atBottom = scroller.scrollTop + window.innerHeight >= h - 4;
      if ((atBottom && Date.now() - stableSince > 1500) || Date.now() - started > 30000) {
        scroller.scrollTo(0, 0);
        resolve({ height: h, ms: Date.now() - started });
        return;
      }
      setTimeout(tick, 250);
    };
    tick();
  });
}

async function printTabToPdf(tabId) {
  const target = { tabId };
  try {
    await chrome.debugger.attach(target, "1.3");
  } catch (e) {
    // DevTools open on the tab, or another extension debugging it.
    throw new Error(/already attached/i.test(String(e?.message)) ? "Close DevTools (or other debugging tools) on this tab, then send again." : `Chrome could not save this page as PDF (${e?.message || e}).`);
  }
  try {
    const { data } = await chrome.debugger.sendCommand(target, "Page.printToPDF", {
      printBackground: false,
      preferCSSPageSize: true,
      transferMode: "ReturnAsBase64",
    });
    return data;
  } finally {
    await chrome.debugger.detach(target).catch(() => undefined);
  }
}

const b64ToBlob = (b64) => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "application/pdf" });
};

const safeName = (s) => String(s || "report").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

async function capture(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url || /^(chrome|edge|about|chrome-extension):/.test(tab.url) || tab.url.startsWith("https://chromewebstore.google.com")) {
    throw new Error("Open the client's credit report page first, then click the OFG button.");
  }
  await chrome.scripting.executeScript({ target: { tabId }, func: scrollToLoadEverything });
  const b64 = await printTabToPdf(tabId);
  const blob = b64ToBlob(b64);
  if (blob.size > MAX_BYTES) {
    throw new Error(`This report is ${(blob.size / 1048576).toFixed(1)} MB; the CRM accepts up to 4 MB. Use Print → Save as PDF and upload it in the client's report wizard.`);
  }
  const fileName = `${safeName(tab.title)}.pdf`;
  const fd = new FormData();
  fd.append("pdf", blob, fileName);
  const result = await api("/admin/report-wizard/bulk/identify", { method: "POST", body: fd });

  // One capture at a time: drop older ones (keeps session memory small).
  const all = await chrome.storage.session.get(null);
  await chrome.storage.session.remove(Object.keys(all).filter((k) => k.startsWith("job:")));
  const jobId = crypto.randomUUID();
  // Session storage: kept in memory only, cleared when the browser closes.
  await chrome.storage.session.set({ [`job:${jobId}`]: { pdf: b64, fileName, sourceUrl: tab.url, sourceTabId: tabId, result, createdAt: Date.now() } });
  await chrome.windows.create({ url: `review.html?job=${jobId}`, type: "popup", width: 520, height: 720 });
  return { jobId };
}

async function start({ jobId, clientId, caseId, roundNumber, priorSessionId, startingPoint, spanish, clientName }) {
  const key = `job:${jobId}`;
  const job = (await chrome.storage.session.get(key))[key];
  if (!job) throw new Error("This capture expired. Capture the report again.");
  const fd = new FormData();
  // Same naming staff use for manual uploads: R3_Jane Doe_<provider>.pdf
  fd.append("after_pdf", b64ToBlob(job.pdf), `R${roundNumber}_${safeName(clientName)}_${safeName(job.result?.file?.provider || "report")}.pdf`);
  fd.append("round_number", String(roundNumber));
  if (startingPoint) fd.append("starting_point", "true");
  else fd.append("reuse_before_session_id", String(priorSessionId));
  fd.append("enhance_with_claude", "true");
  if (spanish) fd.append("spanish", "true");
  const body = await api(`/admin/cases/${caseId}/report-wizard/sessions`, { method: "POST", body: fd });
  await chrome.storage.session.remove(key);
  const c = await connection();
  return { sessionId: body?.session?.id ?? null, clientUrl: `${c.crmUrl}/admin/clients/${clientId}` };
}

async function reidentify({ jobId, clientId }) {
  const key = `job:${jobId}`;
  const job = (await chrome.storage.session.get(key))[key];
  if (!job) throw new Error("This capture expired. Capture the report again.");
  const fd = new FormData();
  fd.append("pdf", b64ToBlob(job.pdf), job.fileName);
  fd.append("client_id", String(clientId));
  const result = await api("/admin/report-wizard/bulk/identify", { method: "POST", body: fd });
  await chrome.storage.session.set({ [key]: { ...job, result } });
  return { result };
}

const HANDLERS = {
  "save-connection": saveConnection,
  "get-connection": async () => {
    const c = await connection();
    if (!c) return { connected: false };
    try {
      const me = await api("/admin/report-extension/me");
      return { connected: true, name: me.name, email: me.email, crmUrl: c.crmUrl };
    } catch (e) {
      return { connected: false, error: e.message };
    }
  },
  disconnect: async () => {
    await chrome.storage.local.remove("connection");
    return { ok: true };
  },
  capture: ({ tabId }) => capture(tabId),
  // The review page gets the match result, never the PDF itself.
  "get-job": async ({ jobId }) => {
    const job = (await chrome.storage.session.get(`job:${jobId}`))[`job:${jobId}`];
    if (!job) return { job: null };
    const { pdf, ...rest } = job;
    return { job: { ...rest, byteSize: Math.round((pdf.length * 3) / 4) } };
  },
  "search-clients": ({ search }) => api(`/admin/report-wizard/bulk/clients?search=${encodeURIComponent(search)}`),
  reidentify,
  start,
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const fn = HANDLERS[msg?.type];
  if (!fn) return false;
  Promise.resolve(fn(msg))
    .then((r) => sendResponse({ ok: true, ...r }))
    .catch((e) => sendResponse({ ok: false, error: e?.message || String(e), code: e?.code }));
  return true; // async response
});
