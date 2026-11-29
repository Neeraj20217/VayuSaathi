# Architecture

## Boundaries and routes

Next.js App Router runs the dashboard and server-only provider integrations. The published stack uses Next.js 16, React 19, strict TypeScript, Tailwind CSS 4, Radix/shadcn UI primitives, Lucide, Zod and the Google Gen AI SDK. Vercel hosts the Node.js 24 application from GitHub `main`.

| Route | Input | Responsibility |
| --- | --- | --- |
| `GET /api/cities` | Trimmed search term, 2–80 characters | India-filtered settlement lookup, aliases and region normalization, state disambiguation, up to ten distinct results |
| `GET /api/air-quality` | Positive provider city ID | Resolve authoritative coordinates, retrieve separate station and model streams |
| `POST /api/recommendations` | City ID and enumerated household profile | Validate bounded JSON body, retrieve authoritative outdoor evidence, choose eligible actions, invoke Gemini, validate and return plan plus evidence snapshot |

Provider keys are server-only. The recommendation request body is bounded at 2 KiB, rejects extra client-supplied pollution readings and validates household fields. Plan responses are not cached as public reusable responses. No AI call is required to search or refresh pollution data.

## City lookup and client lifecycle

Autocomplete begins after three trimmed characters with a 300 ms debounce. The existing API accepts two-character queries. A normalized in-memory city search cache has a five-minute lifetime and a 50-entry bound. Same-query explicit submission reuses completed or in-flight autocomplete results. Query changes abort pending lookups, and response identity guards prevent older results overwriting newer selections. Autocomplete does not automatically choose a lone result; explicit submission can select an unambiguous city. State guidance does not automatically select a namesake.

The server excludes non-settlement results, ranks exact names before prefix matches and population, resolves known aliases before ranking and validates recognized region qualifiers. Genuine same-name cities retain their region labels. Region/city mappings use provider IDs and coordinates rather than invented geography. Examples include Goa's Panaji/Panjim and Margao/Madgaon, historical metro names, Dharamshala/Dharamsala and Sri Vijaya Puram/Port Blair.

The device-location shortcut compares coordinates locally with five supported metros within 50 km. It is not arbitrary precise geolocation coverage.

## Air-quality acquisition and freshness

Provider GETs use fixed hosts, seven-second timeouts and five-minute Next.js revalidation. OpenAQ and CAMS are retrieved concurrently. OpenAQ searches physical stations within 25 km of the city centre and inspects a bounded candidate set (up to six nearby station requests across two batches). Per-pollutant observations can come from different stations. Recent readings take precedence; newer nonrecent readings are preferred before distance. Units, timestamps and pollutant identities are validated. A lack of usable data is distinguished from provider errors.

CAMS is a modeled regional outdoor estimate (approximately 45 km global grid in India), not a local monitor. Its timestamp is model validity time. Both streams display PM2.5/PM10 in µg/m³ and time in IST. No synthetic AQI is calculated.

| Age at evaluation | Application label | Grounding eligibility |
| --- | --- | --- |
| 0–3 hours | Recent | Eligible |
| Over 3–24 hours | Delayed | Excluded |
| Over 24 hours | Stale/outdated | Excluded |
| Future/invalid | Invalid or future-dated | Excluded |

The dashboard recomputes freshness using a 60-second clock plus focus/visibility updates, without re-fetching provider data. This clock is independent of generated plans. Server-side stored freshness and `plan.evaluatedAt` preserve the original plan evidence across response delays and later aging. The threshold is an evidence-age policy rather than a scientific exposure or health threshold.

## Recommendation pipeline

```text
Validated city ID + categorical household profile
  -> server resolves city
  -> server retrieves and classifies station/model evidence
  -> select eligible catalogue actions
  -> Gemini structured JSON (one action ID per category)
  -> Zod schema + membership validation
  -> server-owned action text, reasons, qualitative benefits
  -> evidence snapshot + provenance + rendered cards
```

The server prefers recent station readings, then recent CAMS estimates where appropriate, and limited general precautions when no recent evidence is usable. The model sees source-labeled data and eligible choices. It does not invent PM values, write arbitrary action text or calculate numerical benefits. Invalid model selections fail validation. `source: "gemini"` is assigned only after successful validated inference; the UI distinguishes preview, loading, errors and genuine generated output.

The generation request uses a configured 20-second Gemini timeout, one attempt and structured JSON with a 512-token output cap in the audited implementation. The code defaults to `gemini-3.5-flash-lite`. `GEMINI_MODEL` can override it. The configured production value was not inspected.

The client plan hook owns a single active request. Changing city or household preferences cancels it and clears its saved plan. The successful plan and its evidence are stored together. The route passes caller cancellation to generation. The Gemini transport adapter owns upstream error handling and the per-invocation SDK fetch hook. The recommendation module owns eligibility, the prompt, and validation against the offered action IDs. The presentation layer checks benefit text completeness against catalogue IDs at compile time. The SDK fetch hook captures valid retry hints and tracks deadlines throughout body consumption. Confirmed rate limits map to 429; deadline expiry maps to 504; unexpected upstream failures use sanitized 502 responses. HTTP retry hints and Google JSON duration hints have separate validators. The recommendation timing entry excludes raw prompts, profile values and secrets. Timing instrumentation records city resolution, air-quality retrieval, Gemini duration, total duration, city ID and outcome.

## Frontend and accessibility

`VayuSaathiApp.tsx` coordinates the view and household form. `useCitySearch` owns default and explicit selection, the query cache, and in-flight lookups. `useAirQuality` owns current city readings and the display clock. `useActionPlan` owns generation and saves the server evidence separately from the live view. The client validates the shape of successful responses and checks that air and plan data match the requested city. The server and client share the three-hour and 24-hour timestamp policy. `LocationSelector`, `AirQualityDashboard`, `HouseholdProfileForm` and `ActionPlanPanel` manage their respective views. The glassmorphism dashboard includes regional illustrative scenery, light/dark/system themes, keyboard-operable tabs and controls, visible focus, accessible names and reduced-motion handling. The autocomplete input controls the rendered listbox only while choices are available. Loading, failure, empty results, and state guidance have their own feedback semantics. The commute dropdown mirrors Radix background hiding within the application shell, preserves existing inert state, and releases its own changes before focus restoration or on unmount. One polite status region announces plan generation and completion. The household cards allow multiple members; commute and daily priority are single choices. The selected-profile summary keeps the inputs visible. Artwork is illustrative and does not encode measured visibility or exact local weather.

The background uses three original transparent cloud textures generated offline by [the artwork script](../scripts/render-clouds.py). The application ships the textures from `public/atmosphere`. CSS applies the atmosphere settings and holds the clouds still under reduced motion. The sky gradient also renders independently of the textures.

## Performance and operational controls

The GET dashboard and POST recommendation pipeline may repeat server-side provider retrieval; cache reuse can reduce network calls. Cold-cache station batches can add latency. Three participant-reported local warm-cache requests on November 29 returned 200 in 1.1953–6.8488 seconds; Gemini consumed approximately 98–99.7% of these requests. This is a small local sample, not a production latency benchmark.

Participant-provided screenshots dated November 29 show the Vercel firewall configuration: POST requests to paths starting with `/api/recommendations`, three requests per IP per fixed 60-second window, HTTP 429 on excess. Aggregate distributed quota exhaustion remains possible; configuration verification is not an enforcement load test.

## Quality checks

GitHub Actions runs the pinned Node.js toolchain, unit coverage, lint, strict TypeScript, the production build and Chromium regressions. The browser suite supplies its own city, readings and plan fixtures. The GET route tests mock the provider boundary. The latest local run passed 110 unit tests and both Chromium suites. Hosted CI verification remains pending publication. See the README for local commands.

## References

- [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
- [OpenAQ v3 locations](https://docs.openaq.org/api/operations/locations_get_v3_locations_get)
- [OpenAQ latest measurements](https://docs.openaq.org/resources/latest)
- [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api)
- [Open-Meteo air quality / CAMS](https://open-meteo.com/en/docs/air-quality-api)
- [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output)
- [Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
- [EPA indoor particulate matter](https://www.epa.gov/indoor-air-quality-iaq/indoor-particulate-matter)
- [WHO air quality guidelines](https://www.who.int/publications/i/item/9789240034228)
