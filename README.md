# Company search

[Open the live demo](https://filesure-company-search-xi.vercel.app/)

A responsive FileSure demo for searching 600 fictional Indian company records. Search runs in the browser. The directory comes from the supplied `companies.csv` and bookmarks stay on the device.

Try a [misspelled former name](https://filesure-company-search-xi.vercel.app/#q=Everlien+Foods), [two same-name companies in Telangana](https://filesure-company-search-xi.vercel.app/#q=Manthan+Logistics+Pvt+Ltd&state=Telangana&status=Active) or [a CIN with one wrong digit](https://filesure-company-search-xi.vercel.app/#q=U16488TG1997PTC100686).

Press `/` to focus search. Use the arrow keys to move between names, Enter to view details and Escape to close. Copy link preserves query, filters, sort and page in the URL fragment. Saved lists stay private to the browser.

## Deployment

Vercel tracks the `main` branch of [Titusdias/filesure-company-search](https://github.com/Titusdias/filesure-company-search). Pushes to `main` trigger a production deployment. To verify a release, compare the commit on GitHub with the commit shown in Vercel’s Deployments tab.

## Run locally

Use Node.js 22 or later. No package install, build or API keys are needed.

```sh
node serve.mjs
```

Open [the directory](http://127.0.0.1:4173/). A local HTTP server is needed for ES modules and CSV loading. Pass another port as an argument if needed.

## Check the behaviour

Run `node --test tests/search.test.mjs` for 18 regression tests. With the server running, open [browser checks](http://127.0.0.1:4173/tests/browser.html) for 128 checks across widths of 320, 390, 820 and 1,300 pixels. These exercise keyboard navigation, search links, filters, sorting, long input, details, pagination, restoring a search after visiting Saved, simulated bookmark changes from another tab and recovery from an intentionally truncated CSV. The simulated failure logs an expected “Incomplete directory” error.

| Try | Expected result |
| --- | --- |
| `Bluepek Infra` | Close matches for Bluepeak Infra |
| `Everline Foods` | Quillon Agro India Private Limited with its former name |
| `U16488TG1997PTC100686` | A close CIN match ending in 685 |
| `Manthan Logistics Pvt Ltd`, Active, Telangana | Two records with different CINs and dates |
| `zzzzzzz` | An empty state with a way to clear the search |

## How it works

```mermaid
flowchart TD
  Data[CSV] --> Index[Validate 600 records and index current and former names]
  Input[Query or shared link] --> Normalize[Normalize and bound input]
  Normalize --> Filter[Select records by state, status and saved list]
  Index --> Filter
  Filter --> Route{Query type}
  Route -->|Contains digits| CIN[Exact or partial CIN, then one edit for near-full CINs]
  Route -->|Under three digits| Names[Current and former names]
  Names --> Score[Compare normalized strings, individual words and spelling]
  CIN --> Best[Choose best match per CIN and record the reason]
  Score --> Best
  Best --> Rank[Sort by relevance or chosen field]
  Rank --> Results[Show ten records per page]
  Rank -->|No hits| Empty[Check for matches outside the selected filters]
```

- `index.html` and `styles.css` define a single directory with a responsive result list and a native details dialog.
- `app.mjs` fetches the CSV once, builds the filters from the actual values and renders ten records per page. It handles sorting, bookmarks, copying a CIN and recovering from loading errors.
- `search.mjs` validates the file, prepares keys for current and former names, then applies state and status before scoring matches. The CIN identifies a record because many names repeat.
- Search ignores case, punctuation and spacing. It expands Pvt and Ltd and treats an ampersand as “and” within a name. Exact normalized matches come before prefixes, word matches and approximate matches. Current names win equivalent matches. Unmatched extra words lower the rank for token searches. The file order breaks remaining ties.
- Bounded edit distance counts a swapped pair as one edit. Words of four or more characters allow one edit, words of eight or more allow two. Three-letter words allow a single edit within a longer query. Joined suffixes such as `PvtLtd` expand to `Private Limited`. Full or nearly full CINs allow one edit, including when pasted with a `CIN:` label. Partial numbers use substring matching. A close match is labelled so users can verify the CIN.
- The search scans the directory on every change and caches repeated word comparisons for that query. This keeps the implementation small for 600 rows. A larger registry would need a server-side index and paginated API.

## Measured results

Run `node tests/benchmark.mjs`. The benchmark uses 1,920 deterministic query and target pairs, all 40 state/status intersections and 25 negative controls. Each target is the original CIN. The first-place and top-five counts reflect the rank of that specific record, even when several records have the same name. Cases include repeated queries with distinct targets. The [audit](AUDIT.md) records the original failures.

| Query family | Cases | First before | First after | Top 5 before | Top 5 after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Registered name | 600 | 417 | 417 | 600 | 600 |
| CIN | 600 | 600 | 600 | 600 | 600 |
| Name typo | 200 | 119 | 144 | 198 | 200 |
| CIN typo | 120 | 120 | 120 | 120 | 120 |
| Abbreviation | 100 | 78 | 78 | 100 | 100 |
| Joined typo | 60 | 0 | 25 | 0 | 59 |
| Reordered | 60 | 33 | 41 | 59 | 60 |
| Punctuation | 30 | 19 | 19 | 30 | 30 |
| Former name | 90 | 35 | 35 | 90 | 90 |
| Same name + filters | 60 | 60 | 60 | 60 | 60 |
| **Total** | **1,920** | **1,481** | **1,539** | **1,857** | **1,919** |

All target records were retrieved after the changes. The original search missed 60. Both runs passed all 40 filter checks and returned no results on the 25 negative controls. These controls measure false positives on those specific queries only.

The revised engine took a median of 1.70 ms per search and 2.65 ms at the 95th percentile in one local Node.js v24.13.1 run. This excludes network, parsing and DOM rendering. Timings vary with machine load.

## Limits and hosting

The 600 records have 424 distinct registered name strings. For example, `KavriyaTrading` returns six plausible matches. One target ranked sixth. A user can narrow them by state or status and verify the CIN. The benchmark measures this dataset and synthetic edits, and real queries may differ.

Blank input browses all companies. Single characters prompt for more detail. To bound the work, the engine checks only CINs when at least three digits appear. This depends on the supplied names having no digits.

The parser expects this fixed, unquoted CSV schema. It rejects duplicate CINs, quoted fields and malformed rows. Use a full CSV parser before accepting arbitrary files. Input over 120 characters gets a prompt to shorten the query. If browser storage is unavailable, saves last only for the visit.

Any static HTTPS host can serve `index.html`, `styles.css`, `app.mjs`, `search.mjs`, `companies.csv` and the `assets/` folder together. Serve modules with a JavaScript MIME type. Inter is bundled locally under the [SIL Open Font License](assets/Inter-LICENSE.txt).
