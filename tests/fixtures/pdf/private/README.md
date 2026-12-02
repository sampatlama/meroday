# Private roster fixtures (not in git)

Real weekly plans contain real employee names, so they are kept **out of git**
(`.gitignore`). Put them here with an `expected.json` next to them; the
timeline tests (`npm run test:pdf`) then check them too. Without these files
those tests are skipped and the anonymised fixtures `09-` and `10-` are used.

`expected.json` is a list of cases:

```json
[
  {
    "file": "kw45.pdf",
    "filename": "KW 45 VILLACH 26.pdf",
    "members": [{ "membershipId": "…", "name": "…", "aliases": ["…"] }],
    "ignoredLabels": ["…"],
    "weekStart": "2026-11-02",
    "dateConflicts": 4,
    "rows": [["membershipId or ?printed name", "2026-11-02", "08:00", "16:30", 30, null]]
  }
]
```
