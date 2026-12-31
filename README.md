# EyeTwin Triage

A working prototype of **remote diabetic eye screening** with three connected roles: an **operator** (a trained screening assistant) at a remote screening point takes an eye photo, a **doctor** reviews a 3D digital twin of that eye remotely, and the **patient** follows their result with a visit code.

A screening point can be a health centre, a pharmacy, a village clinic or a mobile unit. The simulated AI and the guideline rules help sort patients by risk, and the specialist always makes the final decision.

The project started as a team case for Topcon Healthcare in the Product Development course at the University of Oulu (2026), under the name "Harmony Reach". It is now an independent student project.

> **Concept prototype, not a medical device.** The 3D eye is a visual model built from a photo, and the demo's OCT values are simulated. It does not diagnose anything. It is a student concept with no affiliation to any device maker.

**Live demo:** [harmony-reach-eye-twin.vercel.app/#operator](https://harmony-reach-eye-twin.vercel.app/#operator)

Jump straight to a role: [Operator](https://harmony-reach-eye-twin.vercel.app/#operator) · [Doctor](https://harmony-reach-eye-twin.vercel.app/#doctor) · [Patient](https://harmony-reach-eye-twin.vercel.app/#patient)

![Doctor view (v3): the triage decision as the headline, and the "Why this decision" table showing each input, the rule it met, and which rule sets the plan](docs/screenshot.png)

### Try it in two minutes

The live demo opens with demo data: a review queue (Sample patient C with 3 scans, Sample patient G, an ungradable visit and a decided visit with an override) and a filled safety log.

1. **Doctor (study mode):** press **Add a sample patient (3 scans)**. The newest visit opens with only the retina photo: the twin, OCT values and AI are hidden. Grade it (e.g. *Mild NPDR*), say how sure you are, and press **Commit grade and reveal twin**. The simulated AI disagrees, and the OCT rule sets the decision: *Refer to ophthalmology within 4 weeks*. Approve it, or change it with an OV reason code.
2. **Doctor:** press **Add an ungradable visit** to see the fail-safe: no plan is proposed, and the case is logged to the safety log. Switch **Mode** to **Clinical** to see the one-screen version.
3. **Operator:** try **Sample with glare** three times to see the quality gate and the abstention state. Then fill in a name and date of birth, use a normal sample eye, and **Save visit**. Tap the sync status in the header to simulate losing signal: visits queue and send when it comes back.
4. **Patient:** enter the visit code and the date of birth to see the result, what it means, calendar and directions buttons, and a text-only view.

5. **Study run:** open [`?study=cases/pilot.json&rater=R01`](https://harmony-reach-eye-twin.vercel.app/?study=cases/pilot.json&rater=R01) to take part as participant R01: eight cases in a fixed order, each in its own study condition, then **Export study data** at the end. See [Research instrumentation](#research-instrumentation).

Every sample patient's date of birth is `1968-03-14`. Samples A–D are added once each and tell different stories: stable, swelling the simulated AI misses, swelling it catches, and a false alarm. Stay in the same browser tab the whole time. In the live demo, visits live only in that open page, so a reload clears them (see [Two ways it runs](#two-ways-it-runs)).

## The flow

| Role | What they do |
|---|---|
| **Operator** (trained screening assistant) | Works through the recall list → intake with date of birth → takes or uploads an eye photo → four pass/fail quality checks, with up to 3 retakes → the OCT and retina photo import from the device capture (read-only) → saves, even offline. Gets a visit code like `ET-4K7QD`. |
| **Doctor** (remote specialist) | Sees a queue sorted urgent → abstained → waiting → reviewed. In **study mode** grades the photo first, then sees the 3D twin, OCT measurements and a simulated AI assessment. In **clinical mode** sees everything on one screen with the plan pre-filled. Approves the triage decision or changes it with coded reasons; reports incidents separately; exports PDF or FHIR JSON. |
| **Patient** | Enters the visit code and date of birth (5 tries, then a 15-minute lock; codes expire 90 days after the result). Sees a timeline, a plain-language result, what it means, calendar and directions buttons, a contact box, and their 3D eye or a text-only description. |

## What makes it a twin (v2)

Using the model / shadow / twin levels from Kritzinger et al. (2018), v1 was a visual *digital shadow*. v2 adds the parts a twin needs:

| Twin requirement | How v2 does it |
|---|---|
| **Built from measurements** | The macula surface comes from OCT thickness values on the standard ETDRS 9-sector grid (centre, inner and outer rings, in µm), interpolated over the 6 mm area. Height and colour both come from the numbers, not from how the photo looks. |
| **One model that evolves** | Each eye has a twin record (`twins/<patient>-<eye>`). Every visit adds a scan to it. The doctor sees the change per sector (for example "+19 µm"), a change-coloured map, a centre-thickness trend over time, and the 3D surface morphing between visits. Scans from different OCT devices aren't compared, because their thickness scales differ. |
| **Simulation / decision support** | A plan engine combines the doctor's retinopathy grade with the OCT data:<br>• **ICO Guidelines for Diabetic Eye Care (2017):** re-examination and referral intervals for high- and low-resource settings.<br>• **DRCR Retina Network thresholds** for centre-involved macular oedema (Cirrus ≥290 µm F / ≥305 µm M; Spectralis ≥305 F / ≥320 M).<br>• **The twin's own trend rules,** labelled *not validated*: a change of 10% or more since the last scan, and a linear projection of when the threshold would be crossed. |
| **Closed loop** | The doctor approves the proposed plan or changes it (a reason is required). The approved plan is saved to the twin and shown to the patient. The patient then appears on the screening point's **recall list** on their due date. "Start re-screen" fills in the intake, and the new scan updates the same twin. |

The demo's OCT values are simulated, and a real deployment would read them from the OCT device. The trend rules are illustrations and have not been validated.

## What v3 adds: a clinical decision support system you can study

v3 follows the design reviewed against Shortliffe & Sepúlveda's (2018) requirements for clinical decision support: no black boxes, respect for clinicians' time, usability, relevance, respectful delivery, a strong scientific foundation, and fail-safe behaviour.

| Requirement | How v3 does it |
|---|---|
| **No black boxes** | A **"Why this decision"** table lists every input (photo grade, centre thickness, twin trend, AI), its value, the rule and threshold it met, and its effect. The rule that sets the plan is highlighted. |
| **Relevance** | The headline answers the specialist's real question, *does this patient need referring, and how soon?* The grade is one input, not the output. |
| **Fail-safe** | The system **abstains** instead of advising on bad data. An ungradable photo after 3 retakes gives *Cannot propose · refer for human review*. A missing OCT gives a partial decision: the oedema part is not assessed. The simulated AI abstains below a 0.60 confidence floor. |
| **Knowledge currency** | Every decision shows the rule set version (v1.2), its review date, next review and owner, and the version is saved with the approved plan. |
| **Scientific foundation** | The twin trend is labelled *not validated, non-inferential* and never changes the decision. The AI is **simulated**, fixed per case with known errors, so reliance on it can be measured. |
| **Time and usability** | Time on case is measured and saved. The OCT is imported, not typed. The 3D views are cut to Eye and Macula. |
| **Study-ready** | **Study mode (grade first):** the specialist commits a grade and confidence before the twin, OCT and AI are revealed. **Clinical mode:** one screen, plan pre-filled from the last visit's grade. |
| **Structured overrides** | Reason codes OV1–OV7 and OV9 (multi-select, one primary). Direction (more or less intensive) is computed, not asked. OV9 needs a note. In study mode: "Was the proposal understood?" and confidence. System faults (formerly OV8) go to a separate **Report a problem** incident log. |
| **In-use monitoring** | A **safety log** records abstentions, retakes, quality misses (check passed but the specialist calls it ungradable), overrides, AI abstentions and incidents. |

## Research instrumentation

The prototype is also the instrument for a master's thesis on human-AI decision support, so every step is logged for analysis.

| Part | What it does |
|---|---|
| **Research event log** | One structured, append-only logger. Every entry has the same envelope (`id`, `seq`, `at`, `session`, `role`, `rater`, `mode`, `arm`, `caseId`, `code`, `type`) and a small payload with no free text about the patient. 15 event types cover the whole path: `capture.photo` → `quality.verdict` → `visit.saved` → `visit.synced` → `case.opened` → `grade.committed` → `twin.revealed` → `ai.shown` → `proposal.shown` → `override.made` → `decision.approved`, plus `incident.reported`, `quality.miss`, `portal.opened` and `mode.changed`. The safety log panel is now a filtered view of it, and shows who did what (operator, doctor, patient or system). |
| **Export** | **Export study data** downloads `events.csv`, `events.json` and `decisions.csv` (one row per approved decision: committed vs final grade, AI call and its known-error flag, proposal vs final plan, override codes, direction, time on case). The CSVs open cleanly in Excel and R: UTF-8 with BOM, every field quoted, ISO timestamps in an extra column. Every column is described in [`docs/data-dictionary.md`](docs/data-dictionary.md). |
| **Study run** | `?study=cases/pilot.json&rater=R01` loads the cases, and the order and condition for that participant from [`cases/randomisation.json`](cases/randomisation.json). Each case switches three arms: **twin** `blind` (grade first) or `revealed` (everything at once), **proposal** `detailed` (headline + "Why this decision") or `minimal` (headline only), **AI** `on` or `off`. Branding, role tabs, the queue and demo buttons are hidden; the header shows "Case 3 of 8". All writes go to a separate in-memory store, never the shared one, and the end screen offers the export. |
| **Cases** | [`cases/pilot.json`](cases/pilot.json) has 8 synthetic cases built with the page's own sample generators (`index.html?make=cases` rebuilds it): normal, mild, centre swelling, no OCT, ungradable, AI wrong ×2 (a missed swelling and a false alarm), AI abstains. Each holds a full visit with its photo, OCT values and a fixed simulated AI output with a known-error flag. |
| **Randomisation** | [`cases/make-randomisation.mjs`](cases/make-randomisation.mjs) (`node cases/make-randomisation.mjs --raters 8`) builds a Williams balanced Latin square for case order and a cyclic Latin square for the 2 × 2 × 2 conditions: each participant sees every condition once, and each case is seen under every condition once per 8 participants. Conditions are not balanced by position; the script explains why. |

To run a session: give each participant a link with their own id (`R01`–`R08`), let them finish all eight cases, and collect the three exported files before the tab is closed. Nothing is kept after a reload.

> The pilot photos are synthetic and do not show real retinopathy, so the cases test the workflow and the logging, not grading accuracy. A real study needs expert-labelled images (for example from IDRiD or EyeQ) in the same case format.

Regulatory framing: this is a concept prototype, not a medical device. Software that informs diagnostic or treatment decisions would fall under EU MDR Rule 11 (class IIa or higher), and an AI system in such a device is high-risk under the EU AI Act. Both would apply before any clinical use.

## Features

- **Quality gate:** sharpness ≥ 60 (Laplacian variance), brightness 0.25–0.80, glare ≤ 3% of the iris, iris offset ≤ 15%. One failure blocks sending until a retake passes; after 3 failed photos the visit is sent as ungradable.
- **Offline-first capture:** visits save on the device and queue while there is no signal (tap the sync status to simulate it). The queue is kept in IndexedDB, so it survives a reload and sends when the page is back online.
- **Linked sources:** every guideline row in "Why this decision" links to its source: the ICO 2017 guideline paper (Wong et al., *Ophthalmology* 2018) and the DRCR.net Protocol AC registration that states the centre-thickness thresholds.
- **Exports:** FHIR `DiagnosticReport` JSON with SNOMED CT and ICD-10 codes (illustrative, verify before use), and a printable report.
- **3D eye twin (Three.js):** sclera sphere with a generated vein texture, an iris cap textured from the cropped photo, a transparent cornea and an optic-nerve stub. Orbit, zoom and auto-rotate.
- **3D macula view:** a surface built from the nine OCT thickness values (height ×4), with the ETDRS rings drawn on it, coloured by thickness or by change since the last scan.
- **Twin measurements:** ETDRS grid with per-sector change, and a centre-thickness trend chart with the DRCR threshold and the twin's projection.
- **Triage engine:** guideline rules decide (ICO 2017, DRCR thresholds); the trend and the AI are context only; approved decisions feed the operator's recall list.
- **Image-quality check in the browser:** all four checks are calculated from canvas pixels, so the photo never has to leave the device for this step.
- **Pupil finding:** tap or drag to place the iris ring, a slider for its size, or auto-centre on the darkest region.
- **Sample data:** sample eyes (with or without glare), a simulated OCT import, "Add a sample patient (3 scans)" and "Add an ungradable visit", so you can demo without real photos or devices.
- **Role tabs:** Operator, Doctor and Patient switch instantly within one page, and the URL follows along (`#operator`, `#doctor`, `#patient`), so you can share a link straight to one role.
- One light theme matching the Figma design tokens (it no longer switches to dark with the system setting), responsive down to phone width.

## Two ways it runs

The page has a small data layer that picks a backend when it starts:

| Mode | Where | What works |
|---|---|---|
| **Single device** | Any browser (the live demo, opening the file locally) | Everything, inside one open page. Switch roles with the tabs at the top. Data is kept in memory and cleared on reload, so a visit code from another device or an earlier session shows "No visit found". |
| **Live sync** | Published as a Claude artifact on claude.ai | A shared real-time database (the operator's phone and the doctor's laptop update live), stored photos, and an optional AI photo-quality check (Claude, asked only about photo quality, never for a diagnosis). |

## Run it

No build step and no dependencies to install. It's a single HTML file.

```bash
git clone https://github.com/icberg/harmony-reach-eye-twin.git
cd harmony-reach-eye-twin
open index.html          # or double-click it
```

You need to be online, because Three.js r128 loads from cdnjs and jsDelivr.

The live demo is hosted on Vercel, which deploys the `main` branch by itself after every merge.

## Tests

[`tests/e2e.mjs`](tests/e2e.mjs) runs the whole prototype in headless Chrome and makes 94 checks:

- **Operator:** date-of-birth validation, the quality gate, offline queue and sync, including after a reload.
- **Doctor:** the grade-first flow and the order and timing of its research events.
- **Patient portal:** the date-of-birth check, the future-date check and the lock-out.
- **Study run:** a full run with `?study=cases/pilot.json&rater=R01`, checking the arms on every case against `cases/randomisation.json`.
- **Export:** every exported column is checked against the data dictionary.
- **Layout and errors:** no horizontal scroll at 400 px and no console errors.

The page itself still needs nothing installed; only the test does. You need:

- **Node.js 20 or newer**
- **Google Chrome.** The test drives your installed Chrome through [`playwright-core`](https://www.npmjs.com/package/playwright-core), so it doesn't download a browser. Without Chrome, run `npx playwright-core install chromium` once in `tests/`, then set `CHROME_CHANNEL=chromium` when you run the test.
- **Internet access,** because the page loads Three.js and fonts from CDNs.

```bash
cd tests
npm install
npm test
```

The script serves the repo itself on a free local port, so no separate server is needed. It prints one `PASS` or `FAIL` line per check and ends with a count such as `94/94 passed`; the exit code is 1 if anything failed. Screenshots and the exported `events.csv`, `events.json` and `decisions.csv` are saved in `tests/output/` (ignored by git).

To test a copy that is already running, such as the live demo, point it there instead:

```bash
BASE_URL=https://harmony-reach-eye-twin.vercel.app npm test
```

## Tech

- HTML, CSS and vanilla JavaScript in one file
- Three.js r128 + OrbitControls
- Canvas 2D for image analysis and texture generation
- Figtree + JetBrains Mono (Google Fonts)
- Claude artifact runtime (`db`, `assets`, `sample`), optional, for live sync

## Data model

One document per visit (`visits/<code>`) and one twin per eye (`twins/<id>`):

```text
visits/<code>
  code, createdAt, patientName, patientKey, twinId, dob, age, sex, diabetes, visionLoss, eye,
  status: urgent | waiting | reviewed,
  iqa:   { gradable, retakes, checks[{ k, pass, detail }], failed[], ai },
  iris:  { cx, cy, r },  irisData, thumbData,  fundusData | fundusId,
  oct:   { device: cirrus | spectralis, cst, inner{S,N,I,T}, outer{S,N,I,T}, simulated },
  aiSim: { referable, conf, abstain, error, model }          (simulated, fixed per case)
  studyGrade: { grade, ncidme, conf, at, openedAt }          (study mode, committed before reveal)
  grade: { dr: none | mild | moderate | severe | pdr | ungradable, ncidme },
  plan:  { dueDays, dueAt, refer, referDays, state: full | partial | none, abstained, basis[],
           proposed, overridden, override{ codes[], primary, direction, from, to, note, understood, confidence },
           ruleset, mode, timeOnCaseSec, ai, approvedAt },
  triage:{ level: green | amber | red, note, at }

twins/<patient>-<od|os>
  patientName, dob, age, sex, eye, history[{ code, at, oct, dr }],
  plan, dueAt, state: awaiting-review | scheduled, updatedAt

events/<id>                                                  (append-only research event log)
  id, seq, at, session, role: operator | doctor | patient | system, rater, mode, arm, caseId, code,
  type: capture.photo | quality.verdict | visit.saved | visit.synced | case.opened | grade.committed |
        twin.revealed | ai.shown | proposal.shown | override.made | decision.approved |
        incident.reported | quality.miss | portal.opened | mode.changed,
  payload: { …small, type-specific, no free text… }

incidents/<id>
  at, kind: wrong_patient | wrong_eye | software | sync | other, code, role, note
```

Every event type, payload field, unit and allowed value is in [`docs/data-dictionary.md`](docs/data-dictionary.md).

## Clinical sources

- Wong TY et al. *Guidelines on Diabetic Eye Care: The International Council of Ophthalmology Recommendations for Screening, Follow-up, Referral, and Treatment Based on Resource Settings.* Ophthalmology 125(10), 2018. [doi:10.1016/j.ophtha.2018.04.007](https://doi.org/10.1016/j.ophtha.2018.04.007) (ICO Guidelines 2017, Tables 2a/2b). Guideline page: [icoph.org](https://icoph.org/eye-care-delivery/diabetic-eye-care/).
- DRCR Retina Network centre-involved DME thresholds by OCT device and sex (Cirrus ≥ 290 µm women / ≥ 305 µm men; Spectralis ≥ 305 / ≥ 320 µm), as stated in the eligibility criteria of DRCR.net Protocol AC, [NCT03321513](https://clinicaltrials.gov/study/NCT03321513).
- Shortliffe EH, Sepúlveda MJ. *Clinical Decision Support in the Era of Artificial Intelligence.* JAMA 320(21), 2018.
- Kritzinger W et al. *Digital Twin in manufacturing: A categorical literature review and classification.* IFAC-PapersOnLine 51(11), 2018.

## Limits

- No live camera stream. The page uses the browser's photo picker, which opens the camera on phones.
- OCT values are simulated and shown as an import. A real version would read them from the device through its export. Other devices' thickness scales would each need their own threshold or a published conversion, since the DRCR thresholds here are for Cirrus and Spectralis.
- The triage engine supports a clinician; it doesn't replace one. Every decision needs a specialist's approval. The trend rule isn't validated, the AI is simulated, and the quality thresholds are prototype values still to be validated against expert-labelled images (e.g. EyeQ).
- The patient code + date-of-birth check and the lock-out run in the page; a real service would enforce them on a server.
- There are no accounts or access control. **Don't use real patient data.**
- In live-sync mode the page shows and exports the newest 5,000 events. The append-only rule is enforced by the page; a real deployment would also enforce it in the database rules.

## Changelog

- **2026-12-31:** Renamed from Harmony Reach Eye Twin to **EyeTwin Triage**, and changed the setting from a screening van to any remote screening point. Visit codes now start with `ET-`. No change to the rules, the study design or the event log fields.
- **2026-12-26:** Fixes from the prototype review. An approved decision stays approved: the headline and form show the stored plan, and saving is only possible after an edit. Editing an older visit no longer changes the recall. Clinic referral and van re-check dates are shown separately. The study-mode queue hides band and thickness for every case. The AI card is headed "Simulated AI · not a real model" and explains its score. Sample patients are added once each, all have sample IDs and one shared date of birth. A new patient login attempt clears the previous patient, and sample eyes are no longer called the patient's photo.
- **2026-12-17:** Date-of-birth checks. At intake the date of birth can't be in the future and the age must be between 10 and 110; otherwise the visit isn't saved, the date field is focused and a short message appears under it. The patient login refuses a future date the same way, without using up one of the 5 tries. Both date fields stop at today (`max`). Covered by 8 new checks in the end-to-end test.
- **2026-12-17:** Research instrumentation. One structured, append-only event log replaces the ad-hoc safety log (which is now a filtered view of it, with the role on each entry). **Export study data** gives `events.csv`, `events.json` and `decisions.csv`, described in `docs/data-dictionary.md`. A real study mode from the URL (`?study=cases/pilot.json&rater=R01`) with 8 pilot cases, a counterbalanced randomisation file and its generator, per-case arms (twin blind/revealed, proposal minimal/detailed, AI on/off) and a separate in-memory store. Guideline rows link to their verified sources. The offline queue is kept in IndexedDB and survives a reload. End-to-end tests in `tests/e2e.mjs` (`cd tests && npm install && npm test`).
- **2026-12-10:** Colours: the page always uses the light palette from the Figma "Eye Twin tokens", instead of switching to dark when the computer is in dark mode.
- **2026-12-10:** v3 follow-up: demo data on first load (queue and safety log), the "Ask AI to check the photo" button now works outside Claude with a simulated advisory check, and the override panel opens by default.
- **2026-12-10:** v3, study-ready CDSS, matching the Figma v3 design. Triage decision as the headline with a "Why this decision" table and rule-set version; fail-safe abstention states; pass/fail quality checks with retakes; OCT shown as an import; clinical and study (grade-first) modes with time on case; simulated AI assessment; override codes OV1–OV9 with computed direction; incident reports and a safety log; date-of-birth check, expiry and data notice for patients; offline queue; FHIR and PDF export; 3D views cut to Eye and Macula.
- **2026-10-08:** v2, from digital shadow to digital twin. Added the OCT macula step and 3D macula view, one evolving twin record per eye, the ETDRS grid and thickness trend, the guideline-based care-plan engine with doctor approval and overrides, and the operator's recall list. New screenshot of the doctor view.
- **2026-10-04:** Fixed the role tabs. All three views were showing stacked on one page because a layout style overrode the `hidden` attribute. Switching tabs now shows one role at a time, scrolls to the top, and follows `#role` links. Added a screenshot and a quick-start walkthrough.
- **2026-10-03:** First release on GitHub Pages.

## Context

The first version was part of a team service design for a Topcon Healthcare course case, with screening vans run by trained drivers. The project has since become a general concept for remote diabetic eye screening. This prototype covers the operator → doctor → patient part. The repo and demo addresses still use the old name so that shared links keep working.

Built by Fahim Murshed with Claude Code.
