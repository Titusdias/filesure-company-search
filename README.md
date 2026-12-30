# Company search

[Open the live demo](https://filesure-company-search-td.titusdias26.chatgpt.site/)

A responsive FileSure demo for searching 600 fictional Indian company records. Search runs in the browser. The directory comes from the supplied `companies.csv` and bookmarks stay on the device.

## Run locally

Use Node.js 22 or later. No package install, build or API keys are needed.

```sh
node serve.mjs
```

Open [the directory](http://127.0.0.1:4173/). A local HTTP server is needed for ES modules and CSV loading. Pass another port as an argument if needed.

## Check the behaviour

Run `node --test tests/search.test.mjs` for the data and ranking checks. With the server running, open [browser checks](http://127.0.0.1:4173/tests/browser.html) to exercise the UI at 320, 390 and 820 pixels. The page reports the checks that failed or the number that passed.

| Try | Expected result |
| --- | --- |
| `Bluepek Infra` | Close matches for Bluepeak Infra |
| `Everline Foods` | Quillon Agro India Private Limited with its former name |
| `U16488TG1997PTC100686` | A close CIN match ending in 685 |
| `Manthan Logistics Pvt Ltd`, Active, Telangana | Two records with different CINs and dates |
| `zzzzzzz` | An empty state with a way to clear the search |

## How it works

- `index.html` and `styles.css` define a single directory with a responsive result list and a native details dialog.
- `app.mjs` fetches the CSV once, builds the filters from the actual values and renders ten records per page. It handles sorting, bookmarks, copying a CIN and recovering from loading errors.
- `search.mjs` validates the file, prepares keys for current and former names, then applies state and status before scoring matches. The CIN identifies a record because many names repeat.
- Search ignores case, punctuation and spacing. It expands Pvt and Ltd, ranks exact matches before prefixes and word matches, and gives the current name priority in ties. The file order breaks remaining ties. A former-name match displays the former name.
- Bounded edit distance counts a swapped pair as one edit. Words of four or more characters allow one edit, words of eight or more allow two. Short queries favour literal matches. Full or nearly full CINs allow one edit. Partial numbers use substring matching. A close match is labelled so users can verify the CIN.
- The search scans the directory on every change and caches repeated word comparisons for that query. This keeps the implementation small for 600 rows. A larger registry would need a server-side index and paginated API.

## Limits and hosting

The parser expects this fixed, unquoted CSV schema. It rejects duplicate CINs, quoted fields and malformed rows. Use a full CSV parser before accepting arbitrary files. Input over 120 characters gets a prompt to shorten the query. If browser storage is unavailable, saves last only for the visit.

Any static HTTPS host can serve `index.html`, `styles.css`, `app.mjs`, `search.mjs`, `companies.csv` and the `assets/` folder together. Serve modules with a JavaScript MIME type. Inter is bundled locally under the [SIL Open Font License](assets/Inter-LICENSE.txt).
