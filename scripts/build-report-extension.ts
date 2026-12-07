/**
 * Package the "Send report to OFG" Chrome extension:
 *  - public/downloads/ofg-report-extension.zip  (Profile → Download, for Load unpacked)
 *  - the same zip is what gets uploaded to the Chrome Web Store (unlisted).
 * Run after any change in chrome-extension/:  npm run build:extension
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const src = path.join(root, "chrome-extension");
const outDir = path.join(root, "public", "downloads");
const out = path.join(outDir, "ofg-report-extension.zip");
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ofg-ext-"));
const stage = path.join(tmp, "ofg-report-extension");
fs.cpSync(src, stage, { recursive: true, filter: (p) => !p.endsWith(".DS_Store") && !p.includes(`${path.sep}README`) });
fs.mkdirSync(outDir, { recursive: true });
fs.rmSync(out, { force: true });
execFileSync("zip", ["-r", "-X", "-q", out, "ofg-report-extension"], { cwd: tmp });
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`✅ ${path.relative(root, out)} — v${manifest.version} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
