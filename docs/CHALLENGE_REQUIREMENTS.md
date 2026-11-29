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
| Testing | 72 reported automated passes, browser regression checks, nationwide representative search and live AQ sampling, two live personalization profiles |
| Accessibility | Named controls, keyboard navigation, responsive layout, visible focus, reduced motion; scope limitations documented in QA |
| Problem alignment | Real source-attributed particulate data and tailored routine, indoor-air and travel recommendations with qualitative impact explanations |

The master brief describes automated assessment and later evaluation of the working prototype. The table records implementation evidence without assigning scores or weights.

## Final submission checklist

- [x] Chosen challenge vertical and complete implementation developed locally.
- [x] Public repository exists: https://github.com/Neeraj20217/VayuSaathi
- [x] Existing public production URL: https://vayusaathi.vercel.app
- [x] Independent local release review including README and documentation. See the [QA report](PRODUCTION_QA_REPORT.md).
- [ ] Publish reviewed final source and documentation to the sole remote branch `main`.
- [ ] Recheck GitHub visibility, size strictly below 10 MB, and exactly one remote branch after publishing.
- [ ] Verify Vercel production is Ready at the final submitted commit and complete production smoke checks.
- [ ] Publish LinkedIn technical post: tools and rationale, architecture/runtime prompt flow, prompt evolution, participant versus AI contributions.
- [ ] Record screen demonstration of the final public application.
- [ ] Submit application URL, public GitHub URL, LinkedIn post URL and recording according to the organizer's submission form; verify receipt and remaining attempts.

On November 29, the independent review confirmed public GitHub visibility, 355 KB of reported disk usage, and a sole remote branch, `main`. Vercel production was Ready at the published baseline `f577f25`. Recheck those values after publication. The release candidate is still local.

Organizer transcript references from the master brief include submission at 4:04–5:14 and 7:25–7:41, evaluation at 9:12–10:35 and 35:48–36:24, live data at 22:10–24:12, and location at 44:13–44:52.

Optional enhancements (accounts, saved profiles, detailed daily schedules, multilingual support and action tracking) are outside this release scope.
