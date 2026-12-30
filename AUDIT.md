# Company search audit

Baseline commit `d72f065`. Run `node tests/benchmark.mjs` against the baseline search module or the revised one. The inputs are deterministic and use only the supplied file.

## Findings before changes

| Priority | Reproduce | Observed behaviour |
| --- | --- | --- |
| High | Search `Bluepekinfra` or `ChadikaTextiles` | No results. The fallback compared equal-length prefixes, losing the last letter after a deletion. All 60 joined typo cases missed their target. |
| High | Search `Kaveriya Tradng Pvt Ltd` | The India variant ranked ahead of the five closer records. The scoring tied all six and retained CSV order. |
| High | Change the last digit in `U16488TG1997PTC100685` to 6 | The correct record appeared with a generic “Close match”. The critical detail is that the CIN itself differs. |
| Medium | Search `1` | All 600 CINs matched. This looks like the input was ignored. |
| Medium | Search `Everline Foods` with Delhi selected, then try `zzzzzzz` | Both suggested clearing filters, even though only the first search would benefit. |
| Medium | Search by name and state, copy the page URL, then reload | The URL did not preserve any of the search. |
| Medium | Use only the keyboard to compare records | Tab traversed all controls. No direct path from the search field to the first result or between company names. |
| Medium | Inspect the loader and retry branch | A truncated CSV with a valid header and fewer rows could silently display an incomplete directory. |

## Data and interpretation

The 600 CINs are unique. The CSV contains 424 distinct literal names. Of the 90 former names, 53 normalize to a current name in another record. A search for Harbourly Electricals Private Limited can legitimately return both a current company and companies previously using that name.

The benchmark tracks a **specific originating CIN**, even when the query alone is ambiguous. Its first-place metric penalizes ties. Use top-five and retrieval counts alongside first place. These are synthetic tests on the supplied dataset, with no claim of accuracy on unseen customer input.

## Baseline

On Node v24.13.1, 1,481 of 1,920 target records ranked first, 1,857 appeared in the first five, and 1,860 appeared anywhere. All 40 state/status intersections matched an independent filter and all 25 negative queries returned zero hits. Median search time was 3.11 ms and the 95th percentile was 7.99 ms on this machine. Timing excludes fetching, parsing and rendering.

## Changes and verification

Commit `956e065` compares joined names at complete word boundaries and penalizes unmatched terms. It also returns structured match reasons, flags approximate CINs, shows the number of matches outside a filter, adds keyboard navigation and stores shareable search state in the URL fragment.

The first benchmark run after the changes exposed a new false positive. Expanding an ampersand before checking the input turned `&%$#` into “and”, which matched Chandika. The engine now rejects punctuation-only input before expanding abbreviations. The regression test covers both the invalid string and an ampersand in a company name.

The final run found all 1,920 targets. Of those, 1,539 were first and 1,919 were in the first five. The sixth-place target was `U80190KA2024PTC165760` for `KavriyaTrading`. All six results share the same normalized brand and sector. The [benchmark table](README.md#measured-results) shows results by query family.

All 13 Node tests and 106 browser checks passed. The latter included the 320, 390, 820 and 1,300 pixel layouts and a simulated truncated download followed by a successful retry. These checks used browser viewports. Physical devices and screen readers were outside this audit.
