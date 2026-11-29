# VayuSaathi — Production QA & Verification Report

## 29 November 2026 · Local verification for the second submission

**GO for publication review.** The local release branch is based on published commit `658c6d32802dc46fa9336b676a798ecad40bd246`. These results apply to the uncommitted candidate. The live production smoke test below records the earlier deployed application release.

| Gate | Local result |
| --- | --- |
| Build and analysis | Clean lockfile install, ESLint, strict TypeScript, and production build passed |
| Unit tests and coverage | 110/110 tests across 11 files. Vitest V8 reported 40.93% lines, 42.23% branches, 32.56% functions, and 42.00% statements across source TypeScript and TSX. |
| Browser and accessibility | Both Chromium fixture suites passed. Axe reported zero violations in the tested states. Active navigation contrast measured at least 5.34:1 in Light and 5.45:1 in Dark against its gradient stops. |
| Dependencies and credentials | npm audit reported zero known vulnerabilities. The candidate files and browser assets had zero matches for checked credential patterns and configured provider values. |
| Complexity and structure | ESLint classic cyclomatic complexity was above 15 for 12 of 435 functions. jscpd reported 0.89% duplicated lines. The TypeScript import graph contained 65 modules, 150 internal edges and zero cycles. |
| Repository | GitHub reported a public repository of 421 KB and one remote branch, `main`. The local candidate contains complete source, tests, and documentation, with no generated artifacts or private environment files. |

Chromium covered city identity, late responses, lookup deduplication, search popup roles, autocomplete feedback, commute focus restoration and inert cleanup, generation announcements, plan invalidation and saved evidence after freshness transitions. Geolocation covered denied, distant and nearby positions through fixtures. Unit tests covered provider errors, response validation, recommendation eligibility and timeout behavior with stubbed transport.

The final local pass used zero live Gemini requests. Hosted GitHub Actions, manual screen-reader behavior, real device geolocation, and contrast during theme transitions remain unverified for this candidate.

## 29 November 2026 · Final production smoke test

**GO for submission.** [VayuSaathi production](https://vayusaathi.vercel.app/) was verified Ready at application commit [`55228d9e092810eb5a05f26c28742eb2238813e7`](https://github.com/Neeraj20217/VayuSaathi/commit/55228d9e092810eb5a05f26c28742eb2238813e7), matching GitHub `main`. No submission blockers were found in the scoped checks.

| Scenario | Result | Observed evidence |
| --- | --- | --- |
| Public access and browser health | PASS | HTTPS returned HTTP 200 and the dashboard rendered in a fresh browser context. No console errors, hydration errors or unexpected failed requests in the tested flows. |
| City search and location isolation | PASS | Delhi resolved to the National Capital Territory, Hyderabad to Telangana, Mumbai to Maharashtra, Panjim to Goa, and Vizag to Visakhapatnam, Andhra Pradesh. Search suggestions and quick-city selection loaded the selected city's data. |
| Air quality and provenance | PASS | CAMS PM2.5, PM10 and validity times matched upstream for all five cities. A sampled OpenAQ reading and timestamp matched upstream for each of the four cities with station data. Panjim showed an explicit station-data gap and a separate regional estimate. The UI displayed IST timestamps and distinguished recent from delayed readings. No fabricated values were found in the sampled readings. |
| Household personalization | PASS | Both Delhi requests submitted the intended household members, commute and priority. All five commute options were present. Both plans displayed Gemini attribution, recent OpenAQ grounding and actions with explanations for daily routine, indoor air and sustainable travel. Profile B selected an optional indoor work break, an action unavailable to Profile A. |
| Responsive design and accessibility | PASS | Light and Dark had no page overflow or clipped controls at 320, 390, 768, 1366 and 1920 px. Atmospheric layers rendered, reduced motion paused cloud animation, and keyboard selection and visible focus worked for priority and theme. Axe reported zero violations at 390 px in either theme. |
| Production security smoke check | PASS | The delivered HTML and eight JavaScript bundles had no matches for configured secrets or common credential patterns. One malformed recommendation request returned HTTP 400 with a plain validation message and no internal details. |
| Repository and deployment | PASS | The public GitHub repository reported 355 KB, below the 10 MB limit, and exactly one remote branch, `main`. The README and five project documentation files were published. The Ready Vercel production deployment matched the verified GitHub commit. |

### Production Gemini timings

| Delhi profile | HTTP | Source and grounding | Click to response |
| --- | --- | --- | ---: |
| A · Children and older adults, no regular commute, indoor air priority | 200 | Gemini, recent OpenAQ station observations | **1.47 s** |
| B · Working adults and students, walking or cycling, lower-emission travel priority | 200 | Gemini, recent OpenAQ station observations | **5.21 s** |

The requests were spaced at least 61 seconds apart. These are two browser timings and do not establish typical or cold-cache latency.

### Final smoke-test limitations

- Manual screen-reader and contrast verification and deliberate triggering of the production firewall rate limit were outside scope.
- All six action titles and explanations were verified. A captured Profile B action confirmed qualitative benefit rendering. A card-by-card review of all six benefit lines was outside scope.
- The smoke test sampled five cities and reused the historical nationwide and automated evidence below.

## 29 November 2026 · Historical local release-candidate QA

This pre-publication QA used a local release worktree based on `f577f255f86d2bde13cc67abf2b2394526579aea`, which was the verified production baseline at the time.

| Check | Reported result and scope |
| --- | --- |
| Automated tests | 72/72 across seven test files (atmosphere 9, air quality 18, geocoding 9, recommendations 18, frontend utilities 7, recommendation route 6, SDK 5) |
| Static checks and build | ESLint, strict TypeScript and production build passed |
| Browser tests | Dashboard regression and targeted mocked/virtual-clock tests passed in local reports |
| Geography | 101 representative city searches covering 28 states and 8 UTs; initial naming/ranking failures prompted fixes |
| Targeted re-tests | 20/20 alias probes; 13/13 qualified/conflict queries; 4/4 state-guidance probes; Manali namesakes retained; island artwork corrected |
| Live air quality | 20/20 representative local API responses HTTP 200, valid units and coordinates; no observed 429 during throttled sampling |
| Live Gemini | Two distinct Delhi profiles manually verified via screenshots; three recorded successful requests in local timing logs |
| Independent review | Codex found no Critical/High defects in the scoped technical audit; later targeted audits found further deadline edge cases, resolved in subsequent Antigravity reports |
| Firewall | User screenshots show enabled fixed-window rate limit: three matching POSTs per IP per 60 seconds, HTTP 429 on excess |

The original 101-city audit reported 96 exact first-rank results and 97 top-ten matches, but the detailed category totals were not reconciled; the full matrix was not rerun after targeted fixes. Do not interpret representative coverage as exhaustive coverage or a nationwide 100% pass rate.

### Provider coverage sample (20 cities)

- OpenAQ: 5 cities with at least one recent reading; 12 with delayed/stale readings only; 3 without usable station data.
- CAMS: 20 available estimates, 19 recent and 1 delayed.
- Missing station coverage and stale upstream observations were presented explicitly; CAMS is not presented as a measured local station.

### Live personalization comparison

| Input/output | Profile A | Profile B |
| --- | --- | --- |
| Location | Delhi | Delhi |
| Members | Children, Older adults | Working adults, Students |
| Commute | No regular commute | Walking or cycling |
| Priority | Indoor air | Lower-emission travel |
| Routine | Swap optional outdoor play for an indoor activity | Take your optional outdoor work break indoors |
| Indoor air | Choose a play space away from cooking fumes and smoke | Skip optional indoor smoke sources |
| Travel | Combine errands into one trip when practical | Postpone an optional errand or handle it remotely |
| Displayed basis | Recent OpenAQ station readings | Recent OpenAQ station readings |

Both results displayed Gemini provenance and qualitative reasons/benefits. The first plan was more directly child-focused than older-adult-focused; the examples do not prove every possible household combination.

### Observed local performance

Source: participant-shared Antigravity read-only extraction of the active local server's three `[recommendations:timing]` entries for Delhi (city ID 1273294).

| Request | Status | City (ms) | AQ (ms) | Gemini (ms) | Total (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| Earlier | 200 | 0.9 | 21.1 | 1528.3 | 1556.9 |
| Previous | 200 | 0.8 | 20.1 | 6827.5 | 6848.8 |
| Latest | 200 | 0.6 | 15.6 | 1178.4 | 1195.3 |

Mean total approximately 3.20 seconds; observed range 1.20–6.85 seconds. These are three reported warm-cache server durations, not end-to-end browser or production latency measurements. Cold-cache latency remains unmeasured.

### Local QA scope and limitations

- SDK 429/504 edge cases were verified with stubbed transport, including response-body stalls; live error exhaustion was intentionally not attempted. See the independent verification entry below for the final local check.
- Scoped secret/pattern/advisory scans and validation checks are evidence, not a guarantee of security. The per-IP rule is visually verified, not a new enforcement test; no aggregate quota ceiling is in place.
- Full assistive-technology and all-palette contrast testing are not established. Device GPS behavior was not live hardware-tested in the nationwide audit.

### Independent local release verification · 29 November 2026

Codex validated a temporary copy of the complete release worktree at base `f577f25`, including the untracked source and tests. Node.js 24.19.0 ran all 72 tests across seven files. ESLint, strict TypeScript, the Next.js production build, and the Chromium dashboard regression passed.

A separate check with the installed Gemini SDK and stubbed HTTP transport reproduced a response-body stall. The configured 20-second deadline returned sanitized HTTP 504. No additional live Gemini requests were made. The 101-city coverage, live Delhi plans, warm-cache timings, and firewall setting above remain participant-reported evidence.

The release scan found no matching credential patterns or configured local secret values in candidate files or published `main` history. No private environment files, generated build output, or unnecessary dependencies were identified in the candidate. Existing shadcn/ui and IBM Plex notices remain in place. GitHub reported 355 KB and one public branch, `main`. The candidate contained about 0.97 MB of source and assets before Git compression.

## Historical production status · 22 November 2026

| Item | Verified status |
| --- | --- |
| Production URL | [vayusaathi.vercel.app](https://vayusaathi.vercel.app) |
| GitHub repository | [Neeraj20217/VayuSaathi](https://github.com/Neeraj20217/VayuSaathi) |
| Mobile-fix application revision | [`f146546e297de2508face1edba0d44284c5291d9`](https://github.com/Neeraj20217/VayuSaathi/commit/f146546e297de2508face1edba0d44284c5291d9) |
| Release verification | On 22 November 2026, GitHub `main` and the Vercel production domain were verified at `f146546`. Vercel reported Ready. |

The mobile headline and search-layout fixes are committed, pushed, and deployed. The matrix, headers, measurements, and inference records below are historical evidence from the initial QA run. The documentation review verified release metadata without repeating those tests or live provider calls.

## Initial production QA record

- **Application revision** [`84234d405e09e5f391f879193aa3050425c0c4c2`](https://github.com/Neeraj20217/VayuSaathi/commit/84234d405e09e5f391f879193aa3050425c0c4c2)
- **Test date and time** 22 November 2026, 12:15 PM IST
- **Initial result** The functional checks passed and the layout review identified two narrow-screen issues. The fix was developed on `fix/mobile-production-qa` and shipped in `f146546`.

## 1. Test Summary Matrix

| # | Test Name | Status | Summary & Observable Evidence |
| :--- | :--- | :--- | :--- |
| **1.1** | **Public Accessibility & HTTPS** | **PASS** | HTTP 200 OK via HTTPS with HSTS enabled (`max-age=63072000`). No Vercel authentication or password wall. Server edge: Vercel Mumbai (`bom1`). |
| **1.2** | **Client Bundle Security Audit** | **PASS** | Scanned 8 production JavaScript chunks and SSR HTML. **Zero secrets exposed** (no API keys, tokens, or backend environment variables in bundles). |
| **1.3** | **City Search: Major Metros** | **PASS** | Delhi, Mumbai, Hyderabad, Bengaluru, Kolkata resolved accurately with region, coordinates, and population ranking via Open-Meteo geocoding. |
| **1.4** | **City Search: Disambiguation** | **PASS** | Querying "Delhi" returned 6 settlements. Rank #1 is Delhi NCT (`ID: 1273294`); ranks #2 & #3 correctly labeled distinct Madhya Pradesh namesakes (`Sirmour, Rewa`, `Mangawan, Rewa`). |
| **1.5** | **City Search: Smaller Towns** | **PASS** | Querying "Chanderi" returned 7 settlements, accurately resolving Chanderi, MP (`ID: 1274755`). |
| **1.6** | **City Search: Input Validation** | **PASS** | Empty, single-char, whitespace, and >80 char queries cleanly rejected with HTTP 400 Bad Request (`"Enter a city name of 2 to 80 characters."`). |
| **1.7** | **Air Quality: OpenAQ Stations** | **PASS** | Live physical monitor readings retrieved for Delhi (Chandni Chowk IITM, 0.7 km), Mumbai (BKC MPCB), Hyderabad (Somajiguda TSPCB), Bengaluru (Hombegowda Nagar), Kolkata (Fort William). Reported in µg/m³ with IST timestamps. |
| **1.8** | **Air Quality: CAMS Modeled Estimates** | **PASS** | Copernicus Atmosphere Monitoring Service (CAMS) global atmospheric model estimates (~45 km horizontal grid over India) returned for all tested cities with model validity time in IST. |
| **1.9** | **Air Quality: Zero-Station Coverage** | **PASS** | For Chanderi (no monitor within 25 km), OpenAQ returned `status: "no-data"` (0 readings), while Open-Meteo CAMS seamlessly provided estimates (`status: "available"`). |
| **1.10** | **Air Quality: Parameter Validation** | **PASS** | Non-numeric or negative city IDs (`abc`, `-5`, `0`, `99999999999`) rejected with HTTP 400 (`"Select a city from the search results."`). |
| **1.11** | **Gemini Live Recommendation (Profile A)** | **PASS** | Live inference for Children, Car/Two-wheeler, Flexible errands (Delhi). Returned child-specific `indoorPlay` & `playSpace`, vehicle `combine`. Grounded in live station data (`recent-station`). |
| **1.12** | **Gemini Live Recommendation (Profile B)** | **PASS** | Live inference for Working adults, Public transport, Lower-emission travel (Mumbai). Returned commuter-specific `checkBefore`, source control `smoke`, and transit `maintain`. Grounded in live station data (`recent-station`). |
| **1.13** | **Recommendations: Request Security** | **PASS** | GET rejected (HTTP 405). Non-JSON rejected (HTTP 415). Missing members rejected (HTTP 400). Oversized body (>2048 bytes) rejected (HTTP 400). |
| **1.14** | **Edge Firewall & Rate Limiting** | **PASS** | Burst requests triggered Vercel Edge Firewall Rate Limit (HTTP 429 Too Many Requests, Edge ID `bom1::...`), verifying quota protection. Spaced user requests pass cleanly. |
| **1.15** | **Desktop Viewports (1920px & 1366px)** | **PASS** | Side-by-side cockpit (.dashboard-main-grid) renders cleanly. No awkward whitespace or clipped elements. |
| **1.16** | **Mobile Viewports (360px, 390px, 430px)** | **RESOLVED** | On production commit `84234d4`, hero title "Breathe Better, Live Healthier" clipped "Healthier" on widths $\le 390\text{px}$, and search buttons squeezed in a single row without wrapping. Fixed in `f146546` with responsive headline sizing and a two-row search layout. |

---

## 2. Initial Deployment Evidence

### A. Public Headers & Edge Routing
```http
HTTP/2 200 OK
server: Vercel
x-vercel-id: bom1::c76k7-1795329672038-a91f59636d8c
x-vercel-cache: HIT
strict-transport-security: max-age=63072000; includeSubDomains; preload
content-type: text/html; charset=utf-8
cache-control: public, max-age=0, must-revalidate
```

### B. Live Air-Quality Observations Recorded
| City | OpenAQ Station | PM2.5 (µg/m³) | PM10 (µg/m³) | Freshness | Distance | CAMS Model PM2.5 (~45 km) | CAMS Model PM10 (~45 km) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Delhi** | Chandni Chowk - IITM (CPCB) | 149.8 | 262.0 | Recent | 0.7 km | 94.8 | 97.3 |
| **Mumbai** | BKC - MPCB / Mumbai (AirNow) | 103.0 | 210.9 | Recent | 2.3 km | 96.9 | 99.9 |
| **Hyderabad**| Somajiguda - TSPCB | 27.9 | 51.9 | Recent | 3.7 km | 36.2 | 37.4 |
| **Bengaluru**| Hombegowda Nagar - KSPCB | 71.0 | 150.0 | Recent | 3.7 km | 47.0 | 49.4 |
| **Kolkata**  | Fort William - WBPCB | 21.5 | 34.7 | Recent | 2.2 km | 10.6 | 12.1 |
| **Chanderi** | *None within 25 km (no-data)* | — | — | — | — | 28.9 | 31.9 |

### C. Live Gemini Recommendation Invocations (Exactly 2 Calls)
- **Call 1 of 2 (Profile A — Children, Car/two-wheeler, Flexible errands in Delhi):**
  - **HTTP Status:** 200 OK
  - **Plan Basis:** `recent-station`
  - **Source Attribution:** `gemini`
  - **Routine Action:** `[indoorPlay]` *"Have an indoor play option ready"*
  - **Indoor Action:** `[playSpace]` *"Choose a play space away from cooking fumes and smoke"*
  - **Travel Action:** `[combine]` *"Combine errands into one trip when practical"*
  - **Observation Grounding:** Chandni Chowk physical station ($149.8\ \mu\text{g/m}^3\ \text{PM2.5}$)
- **Call 2 of 2 (Profile B — Working adults, Public transport, Lower-emission travel in Mumbai):**
  - **HTTP Status:** 200 OK
  - **Plan Basis:** `recent-station`
  - **Source Attribution:** `gemini`
  - **Routine Action:** `[checkBefore]` *"Check conditions before outdoor activity"*
  - **Indoor Action:** `[smoke]` *"Skip optional indoor smoke sources"*
  - **Travel Action:** `[maintain]` *"Keep using shared transport when it fits"*
  - **Observation Grounding:** Bandra Kurla Complex physical station ($103.0\ \mu\text{g/m}^3\ \text{PM2.5}$)

---

## 3. Visual Layout & Responsive Inspection

### Original screenshot inventory

The filenames identify local artifacts from the initial QA run. The screenshots are not bundled in this repository.

- **Desktop (1920x1080):** `screenshot_desktop_1920.png`
  - Balanced side-by-side cockpit (.dashboard-main-grid)
  - Generous padding, no excessive whitespace margins
- **Desktop (1366x768):** `screenshot_desktop_1366.png`
  - Clean card rendering, all controls and labels legible
- **Mobile (430px):** `screenshot_mobile_430.png`
  - Stacks into single column cleanly
- **Mobile (390px):** `screenshot_mobile_390.png`
  - Baseline production observation on deployed commit `84234d4`
- **Mobile (360px):** `screenshot_mobile_360.png`
  - Compact mobile behavior tested

---

## 4. Issues Found & Reproduction Steps

### Issue 1: Mobile Hero Headline Truncation on Viewports $\le 390\text{px}$
- **Severity:** Low-Medium (Visual/Responsive polish)
- **Status at initial revision (`84234d4`):** Present
- **Reproduction Steps:**
  1. In the original QA run, open the deployment of `84234d4` at a 390px or 360px viewport.
  2. Observe the main hero title: *"Breathe Better, Live Healthier"*.
  3. The word *"Healthier"* is clipped at the right margin because the font-size clamp `clamp(2.2rem, 5.2vw, 3.8rem)` does not scale down sufficiently for narrow mobile screens.
- **Fix Status:** **Deployed in `f146546`** by applying responsive fluid clamp `clamp(1.75rem, 6.2vw, 2.5rem)` at $\le 640\text{px}$ and `clamp(1.5rem, 6vw, 1.85rem)` at $\le 380\text{px}$ in `src/app/globals.css`.

### Issue 2: Mobile Search Bar Controls Cramping on Viewports $\le 390\text{px}$
- **Severity:** Low-Medium (Touch Ergonomics)
- **Status at initial revision (`84234d4`):** Present
- **Reproduction Steps:**
  1. In a 360px or 390px viewport, observe the search bar container.
  2. The input field, *"Search"* button, and *"Use my location"* button attempt to stay on a single horizontal row, causing the location button label to truncate to *"Use m..."*.
- **Fix Status:** **Deployed in `f146546`** via semantic `.search-input-group` (Row 1) and `.search-actions-group` (Row 2) with balanced `flex: 1 1 0` scaling at $\le 640\text{px}$, ensuring full visibility of *"Use my location"* without clipping.

---

## 5. Security & Resilience Assessment

1. **Secret Leakage Prevention:** Verified that neither `OPENAQ_API_KEY` nor `GEMINI_API_KEY` is present in HTML responses, client JavaScript bundles, or client-accessible DOM nodes. All API communication uses server-only route handlers.
2. **Vercel Edge Firewall:** Burst requests returned HTTP 429, confirming the per-IP request limit for the tested traffic. Provider-wide quotas still apply.
3. **Bounded Payloads:** All Route Handlers enforce strict Zod schemas and character/byte bounds (e.g. 2048-byte limit on profile payloads).

---

## 6. Remaining submission tasks

- Record the demo of the public application.
- Publish the mandatory LinkedIn technical post.
- Submit the production URL, GitHub repository, demo recording, and LinkedIn post to PromptWars by 29 November 2026, 11:59 PM IST. See the [submission checklist](CHALLENGE_REQUIREMENTS.md).
