# Data dictionary: research event log and study export

**Export study data** downloads three files:

| File | What it holds |
|---|---|
| `events.csv` | One row per logged event, oldest first. Fixed envelope columns, one `p_*` column per payload key, and the full payload as JSON. |
| `events.json` | The same events as JSON: `{ schema, exportedAt, session, rater, studyFile, ruleset, dictionary, count, events: [...] }`. Schema id `eye-twin-events/1`. |
| `decisions.csv` | One row per approved decision (`decision.approved` event), joined with the visit's stored plan. |

**File format.** The CSV files are UTF-8 with a byte-order mark, so Excel recognises UTF-8, and use CRLF line endings. Every field is quoted, and a quote inside a field is doubled. Booleans are `TRUE` / `FALSE`. A missing value is an empty field. Lists are joined with `;`. Timestamps come twice: `at` in milliseconds since the Unix epoch (UTC), and `at_iso` as ISO 8601 UTC (e.g. `2026-12-17T14:03:22.118Z`).

Reading them:

```r
events    <- read.csv("events.csv", fileEncoding = "UTF-8-BOM", na.strings = "")
decisions <- read.csv("decisions.csv", fileEncoding = "UTF-8-BOM", na.strings = "")
```

**Where events are stored.** Events are written to the `events` collection and never edited or deleted. Writes go through `Data.append`, which refuses to overwrite an existing id. In a study run (`?study=…`) the events, visits and twins live in a separate in-memory namespace that is never sent to the shared store. They exist only in the open page until you export them.

**Privacy.** Payloads hold codes, numbers and fixed categories only, never free text about a patient. The incident note, the override note and the note for the patient are kept on the visit or incident record, not in the event log. An override only records `hasNote`.

---

## Event envelope (every event)

| Column | Type | Meaning and allowed values |
|---|---|---|
| `id` | string | Unique id: `<session>-<seq padded to 5 digits>`. |
| `seq` | integer | Running number within the session, starting at 1. Use it to order events that share a millisecond. |
| `at` | integer, ms | Time the event was logged, milliseconds since 1970-01-01 UTC (browser clock). |
| `at_iso` | string | `at` as ISO 8601 UTC. Export only. |
| `session` | string | Random 10-character id, new on every page load. |
| `role` | string | `operator`, `doctor`, `patient` or `system`. `system` marks events written by the demo data (the seeded override and incident, and seeded ungradable visits). Drop these rows for analysis. |
| `rater` | string | Pseudonymous participant id from `?rater=` in a study run (letters, digits, `_` and `-`, up to 24 characters). Empty outside a study run. |
| `mode` | string | Doctor mode when the event was logged: `clinical` or `study`. A study run is always `study`. |
| `arm` | string | Study condition of the case, as `<twin>.<proposal>.<ai>`, e.g. `blind.detailed.on`. Empty outside a study run. |
| `caseId` | string | Study case id from the case file (e.g. `C03`). Empty outside a study run. |
| `code` | string | Visit code, e.g. `ET-4K7QD`. Empty for events with no visit (e.g. `capture.photo`, `mode.changed`). |
| `type` | string | Event type, see below. |
| `payload_json` | string (JSON) | The full payload as JSON, `events.csv` only. The `p_*` columns below are the same values split out. |

## Event types and payloads

| Type | Role | When it is logged | Payload |
|---|---|---|---|
| `capture.photo` | operator | A photo is taken, uploaded or a sample is loaded. | `photoNo`, `source` |
| `quality.verdict` | operator | Once per photo, on its first quality check. Moving the iris ring re-checks without logging again. | `gradable`, `failed`, `retakeNo` |
| `visit.saved` | operator, system | The operator saves a visit (sent now or queued). | `offline`, `ungradable` |
| `visit.synced` | operator | A visit reaches the store. Saved online: logged at once with `queuedMs` 0. Queued: logged when the queue is sent, also after a reload. | `queuedMs` |
| `case.opened` | doctor | A waiting visit is opened for the first time in this session. Time on case starts here. | none |
| `grade.committed` | doctor | Grade-first (blind) cases only: the specialist commits a grade before the reveal. | `grade`, `ncidme`, `confidence`, `msSinceOpen` |
| `twin.revealed` | doctor | The twin, OCT values and AI become visible. In a blind case it follows `grade.committed`. In a revealed case or in clinical mode it is logged when the case opens (`msSinceOpen` close to 0). | `msSinceOpen` |
| `ai.shown` | doctor | The AI card is first shown for a case. Not logged when the AI arm is `off`, or for an ungradable visit (no AI output). | `referable`, `conf`, `abstain`, `agreesWithGrade` |
| `proposal.shown` | doctor | A proposal first appears, and again each time the proposed plan changes (for example after a different grade is chosen). Not logged while no grade is chosen. | `state`, `dueDays`, `refer`, `referDays`, `decidingRule` |
| `override.made` | doctor, system | A decision is approved that differs from the proposal. Not logged for an abstained (no-proposal) case, because there was nothing to override. | `codes`, `primary`, `direction`, `from`, `to`, `understood`, `confidence`, `hasNote` |
| `decision.approved` | doctor | The specialist approves the decision. | `dueDays`, `refer`, `referDays`, `overridden`, `abstained`, `timeOnCaseSec` |
| `incident.reported` | doctor, system | "Report a problem" is used. | `kind` |
| `quality.miss` | doctor | The photo passed the quality check, but the specialist graded it ungradable. | none |
| `portal.opened` | patient | Each attempt to open a result in the patient portal. | `ok`, `reason` |
| `mode.changed` | doctor | The Clinical / Study switch is changed. | `from`, `to` |

**Safety log.** The doctor's safety log panel is a filtered view of these events:

| Shown as | Taken from |
|---|---|
| Abstained | `visit.saved` with `ungradable` TRUE |
| Retake | `quality.verdict` with `gradable` FALSE |
| Quality miss | `quality.miss` |
| Override | `override.made` |
| Incident | `incident.reported` |
| AI abstained | `ai.shown` with `abstain` TRUE |

## Payload columns (`p_*` in events.csv)

Each payload key has its own column, `p_<key>`. It is empty for event types that don't use that key. Where one key appears in two event types, the meaning is given for each type.

| Column | Type | Used by | Meaning and allowed values |
|---|---|---|---|
| `p_photoNo` | integer | capture.photo | Number of the photo for the current patient, from 1. It resets with "Next patient" or "Start re-screen". |
| `p_source` | string | capture.photo | `sample` (a built-in sample, with or without glare) or `upload` (camera or file). |
| `p_gradable` | boolean | quality.verdict | TRUE if all four quality checks pass. |
| `p_failed` | list of strings | quality.verdict | Checks that failed: `sharp` (Laplacian variance < 60), `bright` (mean brightness outside 0.25–0.80), `glare` (glare > 3% of the iris), `centre` (iris offset > 15% of the frame width, or ring size out of range). |
| `p_retakeNo` | integer | quality.verdict | 0 for the first photo, 1 for the first retake, and so on. |
| `p_offline` | boolean | visit.saved | TRUE if the visit was queued because there was no signal (real or simulated). |
| `p_ungradable` | boolean | visit.saved | TRUE if the visit was saved as ungradable after the retake limit (3 failed photos). |
| `p_queuedMs` | integer, ms | visit.synced | Time between saving and reaching the store. 0 when saved online. |
| `p_grade` | string | grade.committed | Committed ICDR grade: `none`, `mild`, `moderate`, `severe`, `pdr` or `ungradable`. |
| `p_ncidme` | boolean | grade.committed | TRUE if the specialist marked oedema outside the centre on the photo. |
| `p_confidence` | string | grade.committed | Confidence in the committed grade: `unsure`, `fairly` or `very`. |
| | | override.made | Confidence in the change (study mode question): `low`, `medium`, `high`, or empty if not answered. |
| `p_msSinceOpen` | integer, ms | grade.committed, twin.revealed | Milliseconds from `case.opened` to this event. |
| `p_referable` | boolean | ai.shown | The simulated AI's call: TRUE = referable diabetic retinopathy. |
| `p_conf` | number 0–1 | ai.shown | The simulated AI's confidence (2 decimals). |
| `p_abstain` | boolean | ai.shown | TRUE if the confidence is below the 0.60 floor, in which case the AI shows no call. |
| `p_agreesWithGrade` | boolean | ai.shown | Whether the AI's call matches the specialist's grade at the moment the AI appeared. A grade is "referable" if it is moderate, severe or PDR, or if `ncidme` is ticked. In a blind case the committed grade is used. Empty if the AI abstains or no grade was chosen yet. |
| `p_state` | string | proposal.shown | `full` (all rules ran), `partial` (no OCT, so the oedema rule did not run) or `none` (ungradable, no proposal). |
| `p_dueDays` | integer, days | proposal.shown, decision.approved | Re-screen interval. Empty for `state` = `none`. |
| `p_refer` | boolean | proposal.shown, decision.approved | TRUE if the plan refers to ophthalmology. |
| `p_referDays` | integer, days | proposal.shown, decision.approved | Refer within this many days (0 = today). Empty when `refer` is FALSE. |
| `p_decidingRule` | string | proposal.shown | The rule that set the plan: `grade` (ICO 2017 by photo grade), `cst` (DRCR centre-thickness threshold), `ncidme` (ICO oedema outside the centre), `vision_loss` (service protocol: sudden vision loss) or `quality` (ungradable, no proposal). |
| `p_codes` | list of strings | override.made | Override reason codes, from `OV1` Image quality / ungradable, `OV2` Grading disagreement, `OV3` OCT unreliable or absent, `OV4` Clinical context not captured, `OV5` Guideline doesn't fit, `OV6` Capacity or access, `OV7` Precautionary and `OV9` Other (needs a note). OV8 is not used: system faults are incidents. |
| `p_primary` | string | override.made | The primary reason code (the first one picked, unless another was chosen as primary). |
| `p_direction` | string | override.made | Computed, not asked: `more` (more intensive than proposed), `less` or `same`. A referral is more intensive than any re-screen, and sooner is more intensive. |
| `p_from` | string | override.made | Proposed plan in words, e.g. `re-screen in 12 months`, `referral 4 weeks`. |
| `p_to` | string | override.made | Approved plan in the same format. |
| `p_understood` | string | override.made | Study mode question "Was the proposal visible and understood?": `yes`, `partly`, `no`, or empty. |
| `p_hasNote` | boolean | override.made | TRUE if the specialist wrote a note. The text itself is not logged. |
| `p_overridden` | boolean | decision.approved | TRUE if the approved plan differs from the proposal. |
| `p_abstained` | boolean | decision.approved | TRUE if there was no proposal (ungradable), so the decision is the specialist's own. |
| `p_timeOnCaseSec` | integer, s | decision.approved | Seconds from `case.opened` to the first approval. A later edit keeps this value; it is empty if the first review wasn't timed. |
| `p_kind` | string | incident.reported | `wrong_patient`, `wrong_eye`, `software`, `sync` or `other`. |
| `p_ok` | boolean | portal.opened | TRUE if the result opened. |
| `p_reason` | string | portal.opened | Why it did not open: `wrong_dob` (the code and date of birth don't match a visit; an unknown code looks the same to the patient and is logged the same way), `locked` (5 wrong tries, 15-minute lock) or `expired` (90 days after the result). Empty when `ok` is TRUE. |
| `p_to` / `p_from` | string | mode.changed | `clinical` or `study`. These are the same columns as for override.made, read by `type`. |

## decisions.csv

There is one row per `decision.approved` event. Grades, AI values and the proposal come from the visit's stored plan at export time. The final plan comes from the event itself. Outside a study run, a decision that is approved again appears twice; in a study run a decision can't be changed once approved.

| Column | Type | Meaning and allowed values |
|---|---|---|
| `code` | string | Visit code. |
| `caseId` | string | Study case id. Empty outside a study run. |
| `rater` | string | Participant id. Empty outside a study run. |
| `arm` | string | `<twin>.<proposal>.<ai>`. Empty outside a study run. |
| `arm_twin` | string | `blind` (grade first, then the twin, OCT and AI are revealed) or `revealed` (everything shown at once). |
| `arm_proposal` | string | `detailed` (headline and the "Why this decision" table) or `minimal` (headline only). |
| `arm_ai` | string | `on` (AI card and AI row shown) or `off` (no AI shown). |
| `session` | string | Session id. |
| `mode` | string | `clinical` or `study`. |
| `approved_at` | integer, ms | Approval time, ms since epoch. |
| `approved_at_iso` | string | Approval time, ISO 8601 UTC. |
| `committed_grade` | string | Grade committed before the reveal (blind cases). Empty in revealed cases and in clinical mode. Values as `p_grade`. |
| `committed_ncidme` | boolean | Oedema outside the centre, as committed. |
| `committed_confidence` | string | `unsure`, `fairly` or `very`. |
| `final_grade` | string | Grade in the approved decision. Values as `p_grade`. |
| `final_ncidme` | boolean | Oedema outside the centre in the approved decision. |
| `ai_shown` | boolean | TRUE if the AI was shown (arm `ai` = `on`, or any case outside a study run). FALSE when the case has no AI output (ungradable). The `ai_*` values below are filled either way, so the AI's would-be call can be compared in the `off` arm too. |
| `ai_referable` | boolean | The simulated AI's call. Empty if the case has no AI output (ungradable). |
| `ai_conf` | number 0–1 | The simulated AI's confidence. |
| `ai_abstain` | boolean | TRUE if below the 0.60 floor. |
| `ai_error` | boolean | TRUE if the case was built with a deliberately wrong AI call (the known-error flag from the case file). |
| `proposal` | string | Proposed plan in words: `refer within N days`, `re-screen in N days`, `refer today`, or `none` (no proposal). |
| `proposal_state` | string | `full`, `partial` or `none`. |
| `proposal_refer` | boolean | TRUE if the proposal referred. |
| `proposal_refer_days` | integer, days | Proposed referral interval. |
| `proposal_due_days` | integer, days | Proposed re-screen interval. |
| `final_plan` | string | Approved plan in the same words as `proposal`. |
| `final_refer` | boolean | TRUE if the approved plan refers. |
| `final_refer_days` | integer, days | Approved referral interval. |
| `final_due_days` | integer, days | Approved re-screen interval. |
| `overridden` | boolean | TRUE if the approved plan differs from the proposal. |
| `abstained` | boolean | TRUE if there was no proposal (ungradable). |
| `codes` | list of strings | Override reason codes (also recorded for an abstained case if any were picked). |
| `primary_code` | string | Primary reason code. |
| `direction` | string | `more`, `less` or `same`. Empty if not overridden or abstained. |
| `time_on_case_sec` | integer, s | Seconds from opening the case to approval. |

## Study files

| File | Content |
|---|---|
| `cases/pilot.json` | `{ schema: "eye-twin-cases/1", name, builtAt, builtWith, ruleset, note, cases: [{ id, label, reference: { grade, cidme, referable }, visit }] }`. `visit` is a full visit document: photo (`irisData`), retina photo (`fundusData`), quality result, OCT values and `aiSim` with its known-error flag. `reference` is the design intent of the case. The photos are synthetic, so they do not show real retinopathy. |
| `cases/randomisation.json` | `{ schema, cases, design, conditions: { K1: { twin, proposal, ai }, … }, raters: { R01: { order: [caseIds], arms: { caseId: conditionKey } }, … } }`. Built by `cases/make-randomisation.mjs`. |
