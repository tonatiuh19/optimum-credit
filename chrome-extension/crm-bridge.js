// Runs only on the OFG CRM. Lets the Profile page see the extension is installed and hand it a
// connection token (window.postMessage, same origin only). Never reads anything else on the page.
const VERSION = chrome.runtime.getManifest().version;
const MSG = {
  ready: "OFG_REPORT_EXTENSION_READY",
  ping: "OFG_REPORT_EXTENSION_PING",
  connect: "OFG_REPORT_EXTENSION_CONNECT",
  connected: "OFG_REPORT_EXTENSION_CONNECTED",
};
const reply = (type, extra = {}) => window.postMessage({ source: "ofg-report-extension", type, ...extra }, window.location.origin);

document.documentElement.dataset.ofgReportExtension = VERSION;
reply(MSG.ready, { version: VERSION });

window.addEventListener("message", async (e) => {
  if (e.source !== window || e.origin !== window.location.origin) return;
  const d = e.data;
  if (!d || d.source !== "ofg-crm") return;
  if (d.type === MSG.ping) reply(MSG.ready, { version: VERSION });
  if (d.type === MSG.connect && typeof d.token === "string" && d.token.startsWith("ofgx_")) {
    const res = await chrome.runtime.sendMessage({ type: "save-connection", token: d.token, crmUrl: window.location.origin, name: String(d.name || "") });
    if (res?.ok) reply(MSG.connected);
  }
});
