# Send report to OFG — Chrome extension

Staff-only. Sends the credit report page that is open (SmartCredit, IdentityIQ, MyFreeScoreNow…)
to the OFG CRM as a PDF, matches the client and round, and creates a **draft** report.
Nothing is sent to clients from the extension.

## Use
1. Install (Web Store link or Profile → Download → `chrome://extensions` → Developer mode → Load unpacked).
2. CRM → Profile → **Send report to OFG** → **Connect this browser**.
3. On a report page click the OFG toolbar button → **Send this report to OFG** → confirm the client.

## Build
`npm run build:extension` → `public/downloads/ofg-report-extension.zip` (bump `version` in
`manifest.json` first). Commit the zip so the Profile download stays in sync.

## Publish (unlisted, one-time setup)
1. Chrome Web Store developer account under the company Google account ($5 one-time).
2. Upload the zip → Visibility **Unlisted** → privacy: handles financial/personal data, used only
   to send the report to the OFG CRM; single purpose: "send the open credit report to OFG's CRM".
3. Justify permissions: `debugger` (print the page to PDF), `scripting` + `activeTab` (scroll the
   page so every account loads, only when the button is clicked), `storage` (connection + the one
   pending capture).
4. Put the listing URL in `VITE_REPORT_EXTENSION_STORE_URL` (Vercel env) and redeploy.

## Security
- Token `ofgx_…` per staff member/browser, 90 days, max 5, only the SHA-256 is stored; revocable
  in Profile. It works only on the report upload routes (identify, client lookup, stage PDF,
  create draft) — every other CRM route rejects it.
- The CRM bridge script runs only on the CRM origins and only exchanges the connection message.
- The captured PDF lives in `chrome.storage.session` (memory, cleared when Chrome closes), one at a time.
