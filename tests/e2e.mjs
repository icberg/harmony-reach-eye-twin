// End-to-end checks in headless Chrome via Playwright: operator, doctor (grade first), patient portal,
// a full study run from the URL, the study export and the data dictionary, phone width, console errors.
//
//   cd tests && npm install && npm test
//
// The script serves the repo itself on a free local port. Set BASE_URL to test a running copy instead,
// e.g. BASE_URL=https://icberg.github.io/harmony-reach-eye-twin npm test
// Screenshots and the exported files go to tests/output/ (not committed).
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { join, normalize, extname, sep } from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), SHOTS = join(ROOT, "tests", "output");
mkdirSync(SHOTS, { recursive: true });

// a small static server for the repo root (read-only, refuses paths outside it)
const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".md": "text/markdown; charset=utf-8", ".png": "image/png", ".js": "text/javascript", ".mjs": "text/javascript" };
let server = null, BASE = process.env.BASE_URL?.replace(/\/$/, "");
if (!BASE) {
  server = createServer((req, res) => {
    const path = normalize(join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    const file = path.endsWith(sep) ? join(path, "index.html") : path;
    if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  BASE = `http://127.0.0.1:${server.address().port}`;
}
const results = []; let failed = 0;
const ok = (name, cond, info = "") => { results.push(`${cond ? "PASS" : "FAIL"}  ${name}${info ? "  · " + info : ""}`); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const channel = process.env.CHROME_CHANNEL || "chrome";
const browser = await chromium.launch({ channel: channel === "chromium" ? undefined : channel, headless: true, args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
const errors = [];
const watch = p => { p.on("pageerror", e => errors.push(`[pageerror] ${e.message}`)); p.on("console", m => { if (m.type() === "error") errors.push(`[console] ${m.text()}`); }); };

// export: click a button and collect the three downloads
async function exportFiles(page, btn = "#export-study") {
  const files = {}, want = 3;
  const got = new Promise(res => { const on = async d => { const path = `${SHOTS}/${Date.now()}-${d.suggestedFilename()}`; await d.saveAs(path); files[d.suggestedFilename()] = readFileSync(path, "utf8"); if (Object.keys(files).length === want) { page.off("download", on); res(); } }; page.on("download", on); });
  await page.evaluate(sel => document.querySelector(sel).click(), btn);
  await Promise.race([got, sleep(8000)]);
  return files;
}
const parseCsv = text => { // quoted CSV with "" escapes
  const rows = []; let row = [], f = "", q = false; text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; } else if (c === "\r") {} else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; } else f += c; }
  const [h, ...body] = rows; return { header: h, rows: body.map(r => Object.fromEntries(h.map((k, i) => [k, r[i]]))) };
};
// dates as YYYY-MM-DD in local time, n years before today (+ extra days)
const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const yearsAgo = (n, days = 0) => { const d = new Date(); d.setFullYear(d.getFullYear() - n); d.setDate(d.getDate() + days); return ymd(d); };
const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/* ---------- 1. operator ---------- */
let page = await ctx.newPage(); watch(page);
await page.goto(BASE + "/index.html#operator"); await page.waitForTimeout(2500);
// date of birth is checked before a visit can be saved
ok("operator: date of birth max is today", (await page.getAttribute("#op-dob", "max")) === ymd(new Date()));
await page.fill("#op-name", "Test patient G");
const savedVisits = () => page.evaluate(() => EyeTwinTest.counts().main);
const before = await savedVisits();
for (const [label, dob, want] of [["future date", yearsAgo(0, 1), "can't be in the future"], ["age 9", yearsAgo(10, 1), "between 10 and 110"], ["age 111", yearsAgo(111), "between 10 and 110"]]) {
  await page.fill("#op-dob", dob); await page.click("#op-send"); await page.waitForTimeout(250);
  const msg = (await page.isVisible("#op-dob-err")) ? await page.textContent("#op-dob-err") : "";
  ok(`operator: ${label} → message, focus, not saved`, msg.includes(want) && await page.evaluate(() => document.activeElement.id) === "op-dob" && !(await page.isVisible("#op-sent")) && (await savedVisits()) === before, msg);
}
await page.fill("#op-dob", yearsAgo(10)); await page.waitForTimeout(150);
ok("operator: age exactly 10 accepted (message cleared)", !(await page.isVisible("#op-dob-err")));
await page.fill("#op-dob", "1960-05-05");
for (let i = 0; i < 3; i++) { await page.click("#cap-glare"); await page.waitForTimeout(400); }
ok("operator: 3 glare photos → abstention state", (await page.textContent("#iqa-state")).includes("Three photos failed"));
ok("operator: send button offers ungradable save", (await page.textContent("#op-send")).includes("ungradable"));
await page.click("#op-send"); await page.waitForTimeout(500);
ok("operator: ungradable visit saved", (await page.textContent("#op-sent-msg")).toLowerCase().includes("ungradable"));
const ungradableCode = (await page.textContent("#op-code")).trim();
// normal save
await page.click("#op-next"); await page.waitForTimeout(400);
await page.fill("#op-name", "Test patient H"); await page.fill("#op-dob", "1972-02-29");
await page.click("#cap-sample"); await page.waitForTimeout(400);
ok("operator: sample photo gradable", (await page.textContent("#iqa-state")).includes("Gradable"));
await page.click("#op-send"); await page.waitForTimeout(500);
const normalCode = (await page.textContent("#op-code")).trim();
ok("operator: normal visit sent", (await page.textContent("#op-sent-msg")).includes("Sent to the specialist queue"), normalCode);
// offline → queued → online → synced
await page.click("#sync"); await page.waitForTimeout(200);
await page.click("#op-next"); await page.waitForTimeout(300);
await page.fill("#op-name", "Test patient J"); await page.fill("#op-dob", "1980-01-01");
await page.click("#cap-sample"); await page.waitForTimeout(400);
await page.click("#op-send"); await page.waitForTimeout(500);
const queuedCode = (await page.textContent("#op-code")).trim();
ok("operator: offline save queued", (await page.textContent("#sync-text")).includes("1 visit queued"), await page.textContent("#sync-text"));
await page.waitForTimeout(300);
await page.click("#sync"); await page.waitForTimeout(800);
ok("operator: back online → queue empty", (await page.evaluate(() => EyeTwinTest.counts().outbox)) === 0);
let f = await exportFiles(page); let ev = JSON.parse(f["events.json"]).events;
const synced = ev.find(e => e.type === "visit.synced" && e.code === queuedCode);
ok("events: visit.synced for the queued visit with queuedMs > 0", synced && synced.payload.queuedMs > 0, synced && synced.payload.queuedMs + " ms");
ok("events: visit.saved offline:true for the queued visit", ev.some(e => e.type === "visit.saved" && e.code === queuedCode && e.payload.offline === true));
ok("events: visit.saved ungradable:true", ev.some(e => e.type === "visit.saved" && e.code === ungradableCode && e.payload.ungradable === true));
const verdicts = ev.filter(e => e.type === "quality.verdict" && e.role === "operator");
ok("events: quality.verdict per photo with retakeNo 0,1,2 for the glare photos", JSON.stringify(verdicts.slice(0, 3).map(e => [e.payload.gradable, e.payload.retakeNo])) === "[[false,0],[false,1],[false,2]]", JSON.stringify(verdicts.slice(0, 3).map(e => e.payload)));
ok("events: capture.photo logged with source", ev.filter(e => e.type === "capture.photo").every(e => ["sample", "upload"].includes(e.payload.source)) && ev.some(e => e.type === "capture.photo"));
// offline queue survives a reload (IndexedDB)
await page.click("#sync"); await page.click("#op-next"); await page.waitForTimeout(300);
await page.fill("#op-name", "Test patient K"); await page.fill("#op-dob", "1981-03-03");
await page.click("#cap-sample"); await page.waitForTimeout(400); await page.click("#op-send"); await page.waitForTimeout(600);
const reloadCode = (await page.textContent("#op-code")).trim();
await page.reload(); await page.waitForTimeout(3000);
f = await exportFiles(page); ev = JSON.parse(f["events.json"]).events;
ok("offline queue survives a reload and syncs", ev.some(e => e.type === "visit.synced" && e.code === reloadCode), reloadCode);
ok("operator view: no horizontal scroll at 400 px", await (async () => { await page.setViewportSize({ width: 400, height: 800 }); await page.waitForTimeout(300); const r = await noHScroll(page); await page.setViewportSize({ width: 1280, height: 900 }); return r; })());
await page.close();

/* ---------- 2. doctor, grade-first flow (built-in study mode, no URL flags) ---------- */
page = await ctx.newPage(); watch(page);
await page.goto(BASE + "/index.html#doctor"); await page.waitForTimeout(3000);
await page.click("#seed-sample"); await page.waitForTimeout(1200);
ok("doctor: case opens blind (photo + grade panel, twin hidden)", await page.isVisible("#dr-gradepanel") && !(await page.isVisible("#dr-stage")));
await page.screenshot({ path: `${SHOTS}/1-doctor-grade-first.png`, fullPage: false });
const docCode = (await page.textContent("#dr-photo-label")).split("·")[1].trim();
await page.waitForTimeout(1200);
await page.selectOption("#st-grade", "mild"); await page.click("#st-conf .chip[data-v='very']");
await page.click("#st-commit"); await page.waitForTimeout(1000);
ok("doctor: twin revealed after commit", await page.isVisible("#dr-stage") && await page.isVisible("#dr-decision"));
ok("doctor: guideline rows link to sources", await page.evaluate(() => [...document.querySelectorAll("#dr-proposal a.srclink")].map(a => a.href)).then(h => h.some(x => x.includes("doi.org/10.1016/j.ophtha.2018.04.007")) && h.some(x => x.includes("NCT03321513"))));
await page.selectOption("#ov-refer", "14"); await page.waitForTimeout(200);
await page.click("#ov-chips .chip[data-v='OV2']"); await page.click("#ov-chips .chip[data-v='OV7']");
await page.click("#ov-study .chips[data-q='understood'] .chip[data-v='yes']"); await page.click("#ov-study .chips[data-q='confidence'] .chip[data-v='medium']");
await page.screenshot({ path: `${SHOTS}/2-doctor-decision-override.png`, fullPage: true });
ok("doctor: AI card heading says it is simulated", (await page.textContent("#dr-ai h2")).includes("Simulated AI") && (await page.textContent("#dr-ai")).includes("not a calibrated probability"));
await page.click("#dr-send"); await page.waitForTimeout(1000);
// an approved override must stay approved: headline, form, reasons, and no way to re-approve the proposal by accident
const approved = () => page.evaluate(() => ({ head: document.querySelector("#dr-proposal .decision-head").textContent, refer: document.querySelector("#ov-refer").value,
  codes: [...document.querySelectorAll("#ov-chips .chip[aria-pressed=true]")].map(b => b.dataset.v).join(), disabled: document.querySelector("#dr-send").disabled, facts: document.querySelector("#dr-facts").textContent }));
let st = await approved();
ok("doctor: approved override stays in headline, form and reasons", st.head.includes("Approved: Refer to ophthalmology within 2 weeks") && st.refer === "14" && st.codes === "OV2,OV7", JSON.stringify([st.head, st.refer, st.codes]));
ok("doctor: nothing to save until something is edited", st.disabled);
await page.fill("#dr-note", "Please bring your glasses."); await page.waitForTimeout(150);
ok("doctor: an edit enables saving", !(await approved()).disabled);
await page.click("#dr-send"); await page.waitForTimeout(800); st = await approved();
ok("doctor: saving a note keeps the approved plan", st.head.includes("within 2 weeks") && st.refer === "14" && st.codes === "OV2,OV7" && st.facts.includes("within 2 weeks") && st.disabled, st.head);
await page.click("#mode-seg [data-v=clinical]"); await page.waitForTimeout(300); await page.click("#mode-seg [data-v=study]"); await page.waitForTimeout(300); st = await approved();
ok("doctor: approved plan survives switching modes", st.refer === "14" && st.disabled);
const queue = await page.textContent("#queue");
ok("doctor: study queue shows no band or thickness", !/µm|Green|Amber/.test(queue) && queue.includes("Decided"), queue.slice(0, 80));
// samples are added once each; the recall entry of a decided patient stays
const recallNow = () => page.evaluate(() => [...document.querySelectorAll("#recall .ritem b")].map(x => x.textContent).sort().join());
const recallBefore = await recallNow();
for (let i = 0; i < 5; i++) { await page.click("#seed-sample"); await page.waitForTimeout(500); }
await page.click("#seed-ungradable"); await page.waitForTimeout(400);
const waiting = await page.evaluate(() => [...document.querySelectorAll(".qitem")].filter(q => q.textContent.includes("Waiting")).map(q => q.querySelector(".who").textContent));
ok("samples: no duplicates, no person-like names", new Set(waiting).size === waiting.length && waiting.every(n => /^Sample patient [A-Z]$/.test(n)) && (await page.locator(".qitem .pill.red").count()) === 1, waiting.join(", "));
ok("samples: recall entries are kept", (await recallNow()) === recallBefore && recallBefore.includes("Sample patient A"), recallBefore);
f = await exportFiles(page); ev = JSON.parse(f["events.json"]).events.filter(e => e.code === docCode);
ok("doctor: saving a note logs a second approval, not a second override", ev.filter(e => e.type === "override.made").length === 1 && ev.filter(e => e.type === "decision.approved").length === 2);
ev = ev.filter((e, i) => ev.findIndex(x => x.type === e.type) === i);
const want = ["case.opened", "grade.committed", "twin.revealed", "ai.shown", "proposal.shown", "override.made", "decision.approved"];
const seq = ev.map(e => e.type).filter(t => want.includes(t));
ok("doctor: events in order", JSON.stringify(seq) === JSON.stringify(want), seq.join(" → "));
const gc = ev.find(e => e.type === "grade.committed"), tr = ev.find(e => e.type === "twin.revealed"), da = ev.find(e => e.type === "decision.approved"), om = ev.find(e => e.type === "override.made");
ok("doctor: msSinceOpen sensible (0 < grade ≤ reveal < 60 s)", gc && tr && gc.payload.msSinceOpen > 0 && tr.payload.msSinceOpen >= gc.payload.msSinceOpen && tr.payload.msSinceOpen < 60000, `${gc?.payload.msSinceOpen} / ${tr?.payload.msSinceOpen} ms`);
ok("doctor: override.made has 2 codes, direction, understood, confidence", om && om.payload.codes.length === 2 && om.payload.direction === "more" && om.payload.understood === "yes" && om.payload.confidence === "medium", JSON.stringify(om?.payload));
ok("doctor: decision.approved has timeOnCaseSec", da && Number.isInteger(da.payload.timeOnCaseSec), JSON.stringify(da?.payload));
ok("doctor: seq strictly increasing, one session", ev.every((e, i) => !i || e.seq > ev[i - 1].seq) && new Set(ev.map(e => e.session)).size === 1);
ok("doctor: safety log shows role on entries", (await page.textContent("#log")).includes("Doctor ·"), (await page.textContent("#log")).slice(0, 120));
ok("doctor view: no horizontal scroll at 400 px", await (async () => { await page.setViewportSize({ width: 400, height: 800 }); await page.waitForTimeout(300); const r = await noHScroll(page); await page.setViewportSize({ width: 1280, height: 900 }); return r; })());

/* ---------- 3. patient ---------- */
// codes from this page: use the reviewed sample visit (DOB 1968-03-14) for the lock-out, and the demo ungradable patient E for a correct open
await page.click("#role-patient"); await page.waitForTimeout(500);
ok("patient: date of birth max is today", (await page.getAttribute("#pt-dob", "max")) === ymd(new Date()));
await page.fill("#pt-code", docCode); await page.fill("#pt-dob", yearsAgo(0, 1)); await page.click("#pt-form button[type=submit]"); await page.waitForTimeout(250);
ok("patient: future date → message and focus", (await page.textContent("#pt-dob-err")).includes("can't be in the future") && await page.evaluate(() => document.activeElement.id) === "pt-dob");
let firstTry = "";
for (let i = 0; i < 5; i++) { await page.fill("#pt-code", docCode); await page.fill("#pt-dob", "1999-01-01"); await page.click("#pt-form button[type=submit]"); await page.waitForTimeout(250); if (!i) firstTry = await page.textContent("#pt-msg"); }
ok("patient: the future-date attempt didn't use up a try", firstTry.includes("4 tries left") && !(await page.isVisible("#pt-dob-err")), firstTry);
ok("patient: 5 wrong DOBs → locked", (await page.textContent("#pt-msg")).includes("locked"), await page.textContent("#pt-msg"));
await page.fill("#pt-code", docCode); await page.fill("#pt-dob", "1968-03-14"); await page.click("#pt-form button[type=submit]"); await page.waitForTimeout(400);
ok("patient: correct DOB still refused while locked", (await page.textContent("#pt-msg")).includes("locked"));
// a second code opens with the right DOB
const other = await page.evaluate(() => [...document.querySelectorAll(".qitem .code")].map(x => x.textContent.split(" ")[0]));
let opened = null;
for (const c of other) { if (c === docCode) continue; await page.fill("#pt-code", c); await page.fill("#pt-dob", "1968-03-14"); await page.click("#pt-form button[type=submit]"); await page.waitForTimeout(400); if (await page.isVisible("#pt-status")) { opened = c; break; } }
ok("patient: correct code + DOB opens the result", !!opened, opened || "");
await page.screenshot({ path: `${SHOTS}/3-patient.png` });
ok("patient view: no horizontal scroll at 400 px", await (async () => { await page.setViewportSize({ width: 400, height: 800 }); await page.waitForTimeout(300); const r = await noHScroll(page); await page.setViewportSize({ width: 1280, height: 900 }); return r; })());
ok("patient: a sample eye is not called the patient's photo", !(await page.textContent("#pt-stage-note")).includes("from your photo") && (await page.textContent("#pt-stage-label")).startsWith("SAMPLE"));
await page.fill("#pt-code", "HR-WRONG"); await page.click("#pt-form button[type=submit]"); await page.waitForTimeout(400);
ok("patient: a failed attempt clears the previous patient", !(await page.isVisible("#pt-status")) && !(await page.textContent("#pt-result")).trim() && (await page.textContent("#pt-hello")) === "Your visit" && (await page.textContent("#pt-stage-note")).includes("until you open your visit"));
f = await exportFiles(page); ev = JSON.parse(f["events.json"]).events.filter(e => e.type === "portal.opened");
ok("events: portal.opened wrong_dob ×4, locked, ok", ev.filter(e => e.payload.reason === "wrong_dob").length >= 4 && ev.some(e => e.payload.reason === "locked") && ev.some(e => e.payload.ok === true && e.role === "patient"), ev.map(e => e.payload.reason || "ok").join(","));
await page.close();

/* ---------- 4. study run from the URL ---------- */
const rand = JSON.parse(readFileSync(join(ROOT, "cases", "randomisation.json"), "utf8"));
page = await ctx.newPage(); watch(page);
await page.goto(BASE + "/index.html?study=cases/pilot.json&rater=R01"); await page.waitForTimeout(3000);
ok("study: branding, roles and demo buttons hidden", !(await page.isVisible(".brand")) && !(await page.isVisible(".roles")) && !(await page.isVisible("#seed-sample")) && !(await page.isVisible("#queue-panel")));
ok("study: counter shows Case 1 of 8", (await page.textContent("#study-count")) === "Case 1 of 8");
const plan = rand.raters.R01, armsSeen = [];
for (let i = 0; i < plan.order.length; i++) {
  const cid = plan.order[i], arm = rand.conditions[plan.arms[cid]];
  ok(`study case ${i + 1} (${cid}): counter`, (await page.textContent("#study-count")) === `Case ${i + 1} of 8`);
  const blind = await page.isVisible("#dr-gradepanel");
  ok(`study case ${i + 1} (${cid}): twin arm ${arm.twin}`, blind === (arm.twin === "blind"));
  if (blind) {
    if (i === 0) await page.screenshot({ path: `${SHOTS}/4-study-blind.png` });
    await page.selectOption("#st-grade", cid === "C05" ? "ungradable" : "mild"); await page.click("#st-commit"); await page.waitForTimeout(700);
  } else if (cid !== "C05") { await page.selectOption("#dr-grade", "mild"); await page.waitForTimeout(300); }
  const hasWhy = await page.isVisible("#dr-proposal table.why"), hasAI = await page.isVisible("#dr-ai");
  ok(`study case ${i + 1} (${cid}): proposal arm ${arm.proposal}`, hasWhy === (arm.proposal === "detailed"), "why table " + hasWhy);
  const aiExpected = arm.ai === "on" && cid !== "C05";
  ok(`study case ${i + 1} (${cid}): ai arm ${arm.ai}`, hasAI === aiExpected, "ai card " + hasAI);
  armsSeen.push(cid + ":" + plan.arms[cid]);
  if (i === 2) await page.screenshot({ path: `${SHOTS}/5-study-case3.png`, fullPage: true });
  await page.click("#dr-send"); await page.waitForTimeout(700);
  ok(`study case ${i + 1} (${cid}): approved, next shown`, await page.isVisible("#study-next"));
  await page.click("#study-next"); await page.waitForTimeout(900);
}
ok("study: end screen offers export", await page.isVisible("#study-end") && await page.isVisible("#export-study-end"));
await page.screenshot({ path: `${SHOTS}/6-study-end.png` });
const counts = await page.evaluate(() => EyeTwinTest.counts());
ok("study: nothing written to the normal store", counts.main === 0 && counts.study > 0, JSON.stringify(counts));
f = await exportFiles(page, "#export-study-end");
ok("study: export downloads three files", ["events.csv", "events.json", "decisions.csv"].every(n => f[n]), Object.keys(f).join(", "));
const evs = JSON.parse(f["events.json"]).events, ecsv = parseCsv(f["events.csv"]), dcsv = parseCsv(f["decisions.csv"]);
ok("study: every event has rater R01, mode study, session", evs.every(e => e.rater === "R01" && e.mode === "study" && e.session));
ok("study: events carry caseId and arm per randomisation", evs.filter(e => e.caseId).every(e => { const a = rand.conditions[plan.arms[e.caseId]]; return e.arm === `${a.twin}.${a.proposal}.${a.ai}`; }));
ok("study: decisions.csv has 8 rows", dcsv.rows.length === 8, dcsv.rows.length + " rows");
ok("study: decisions.csv arms match randomisation", dcsv.rows.every(r => { const a = rand.conditions[plan.arms[r.caseId]]; return r.arm_twin === a.twin && r.arm_proposal === a.proposal && r.arm_ai === a.ai; }));
ok("study: decisions.csv ai_error TRUE for C06, C07", dcsv.rows.filter(r => r.ai_error === "TRUE").map(r => r.caseId).sort().join() === "C06,C07");
// columns match the data dictionary
const dict = readFileSync(join(ROOT, "docs", "data-dictionary.md"), "utf8");
const documented = new Set([...dict.matchAll(/^\| `([A-Za-z_]+)` \|/gm)].map(m => m[1]));
const missingE = ecsv.header.filter(h => !documented.has(h)), missingD = dcsv.header.filter(h => !documented.has(h));
ok("export: every events.csv column is in the data dictionary", !missingE.length, missingE.join(","));
ok("export: every decisions.csv column is in the data dictionary", !missingD.length, missingD.join(","));
ok("export: CSV starts with UTF-8 BOM and uses CRLF", f["events.csv"].startsWith("﻿") && f["events.csv"].includes("\r\n"));
ok("export: ISO timestamp column present", ecsv.rows.every(r => /^\d{4}-\d\d-\d\dT/.test(r.at_iso)));
ok("study view: no horizontal scroll at 400 px", await (async () => { await page.setViewportSize({ width: 400, height: 800 }); await page.waitForTimeout(300); return noHScroll(page); })());
ok("study: armsSeen covers all 8 conditions", new Set(armsSeen.map(x => x.split(":")[1])).size === 8);
await page.close();

ok("no console errors", errors.length === 0, errors.slice(0, 5).join(" | "));
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
await browser.close(); server?.close();
process.exit(failed ? 1 : 0);
