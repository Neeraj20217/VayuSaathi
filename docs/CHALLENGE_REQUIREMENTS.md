# PromptWars Challenge 06 requirements

Sources: organizer master brief supplied on November 22 and the participant-shared submission rules on November 29. If the official submission form changes, verify the latest organizer instructions before the final attempt.

## Problem and expected solution

Build a dynamic GenAI assistant for families or communities facing winter smog and urban air pollution. Use actual external outdoor air-quality data for the selected Indian location, tailor lower-emission daily routines, indoor-air guidance and sustainable alternatives to the user's context, and explain the qualitative impact of choices. VayuSaathi implements this vertical using a responsive English dashboard and constrained AI action selection.

## Mandatory repository rules

- Participation is individual. The maximum is three submission attempts, and the master brief says the final attempt counts.
- Repository must be public, under 10 MB, contain complete project code and have only one branch.
- README must explain the chosen vertical, approach and logic, how the solution works, and assumptions.
- Use Git and an AI development platform with regular versioned progress.
- Deadline from the master brief: **29 November 2026, 11:59 PM IST**.

## Evaluation alignment

| Evaluation area | Implementation evidence |
| --- | --- |
| Code quality | Typed contracts, modular UI/provider/recommendation components, lint and type checks |
| Security | Server-only credentials, input bounds, validated action IDs, sanitized errors, per-IP rate limiting |
| Efficiency | Debounced/cached/coalesced search, bounded concurrent provider retrieval, AI only on explicit generation, timing instrumentation |
| Testing | 72 automated passes in local release QA, browser regression checks, nationwide representative search and live AQ sampling, and a five-city production smoke test. Both production Delhi Gemini profiles returned HTTP 200 in 1.47 s and 5.21 s from click to response. |
| Accessibility | Named controls, keyboard navigation, visible focus and reduced motion. Production Light and Dark layouts passed at 320, 390, 768, 1366 and 1920 px. Axe reported zero violations at 390 px in both themes. Manual screen-reader and contrast checks were outside the final smoke test. |
| Problem alignment | Real source-attributed particulate data and tailored routine, indoor-air and travel recommendations with qualitative impact explanations |

The master brief describes automated assessment and later evaluation of the working prototype. The table records implementation evidence without assigning scores or weights.

## Final submission checklist

- [x] Chosen challenge vertical and complete implementation.
- [x] Reviewed source, README and project documentation published to the sole remote branch, `main`.
- [x] [Public GitHub repository](https://github.com/Neeraj20217/VayuSaathi) verified at 355 KB with exactly one remote branch.
- [x] [Public production deployment](https://vayusaathi.vercel.app/) verified Ready at the application release commit, matching GitHub `main`.
- [x] Independent local release review and production smoke test completed. See the [QA report](PRODUCTION_QA_REPORT.md).
- [ ] Publish LinkedIn technical post: tools and rationale, architecture/runtime prompt flow, prompt evolution, participant versus AI contributions.
- [ ] Record screen demonstration of the final public application.
- [ ] Submit application URL, public GitHub URL, LinkedIn post URL and recording according to the organizer's submission form; verify receipt and remaining attempts.

The 29 November production verification covered Delhi, Hyderabad, Mumbai, Panjim and Vizag at application commit [`55228d9e092810eb5a05f26c28742eb2238813e7`](https://github.com/Neeraj20217/VayuSaathi/commit/55228d9e092810eb5a05f26c28742eb2238813e7). The [QA report](PRODUCTION_QA_REPORT.md) records provider comparisons, accessibility results and limitations. The final smoke test did not deliberately trigger the firewall or compare every action's qualitative benefit line.

Organizer transcript references from the master brief include submission at 4:04–5:14 and 7:25–7:41, evaluation at 9:12–10:35 and 35:48–36:24, live data at 22:10–24:12, and location at 44:13–44:52.

Optional enhancements (accounts, saved profiles, detailed daily schedules, multilingual support and action tracking) are outside this release scope.
