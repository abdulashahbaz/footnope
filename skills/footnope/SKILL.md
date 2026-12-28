---
name: footnope
description: Finds references that do not exist. Checks every entry of a reference list (Word, PDF, Markdown, LaTeX, BibTeX or pasted text) against Crossref, Europe PMC, DataCite, arXiv and Open Library, and reports found, wrong details, not found, or could not check. Use it when someone asks whether citations, sources, DOIs or a bibliography are real, and use it on your own reference lists before you hand them over.
license: MIT
compatibility: Needs Node.js 18 or newer and network access to api.crossref.org, doi.org, www.ebi.ac.uk, api.datacite.org, export.arxiv.org and openlibrary.org. No packages, no key, no account.
---

# footnope

The program in `scripts/` does the checking. Do not judge references from memory: a model that invents a source also believes it.

## Check a file or a text

```bash
node "<folder of this skill>/scripts/footnope.mjs" paper.docx --json
```

- Takes `.docx`, `.pdf`, `.md`, `.tex`, `.bib`, `.txt`, or `-` for text on standard input. For pasted text, write it to a temporary file first.
- Entries are looked up one after another at the pace the free services ask for, which is 10 to 20 seconds for each. For more than 10 entries, run it in the background and say how long it will take.
- Finished answers are kept on disk. If the run stops, start it again.
- If the text has no clear reference list, nothing is sent. The JSON then has `"sent": false` and the `entries` that would go out. Show these entries to the person, ask whether they may be sent to the public services, and only after a yes run the same command with `--yes`. Never add `--yes` on your own: such a text can hold names and other private things.
- `--html report.html` writes a page for people. `--split` shows how the list was cut into entries without asking anybody. Use it when the count looks wrong.
- Exit code 0: nothing suspicious. 1: something to look at. 2: the check could not run, or nothing was sent.

## Report the result

Each entry in the JSON has `verdict`, `problems`, `reason`, `notes`, `closest` and `match.url`. If `skipped` is not empty, name those lines: they stood in the list, could not be read as a reference, and were not sent. If the file may hold private notes between the references, run it with `--split` first, which asks nobody, and look whether an entry carries more than the reference.

| verdict | say |
|---|---|
| `not found` | Name these first, with the `reason` word for word. It holds the evidence, for example how many articles the journal published in those years. |
| `details wrong` | The work exists. Say what differs, and give the link. |
| `could not check` | Say that nobody knows, and give the `reason`. If there is a `closest` record, show it: it may be the same work in another language, or another work. Never count these as invented. Books, theses, laws and web pages often end up here. |
| `found` | A number is enough, but pass on every entry that has `notes`, for example a record with another year or journal, or a cited author whom the record does not have. That can be an invented co-author. |

Rules that always hold:

1. Say that "not found" is a reason to look, not a proof, and that a person has to check before anybody is accused.
2. Never write that a named author or student faked, invented or fabricated something. Write "I could not find this work" and the evidence.
3. If a service was down (`silent` is not empty), say so and offer to run it again.
4. Do not replace a missing reference with another one on your own. Offer `closest` as a question: "Did you mean this one?"

## Before you hand over your own references

Whenever you wrote a text with a reference list or sources from memory:

1. Save the list to a temporary file and run the check.
2. Do not delete an entry that is `not found`, and do not delete the claim it supports. Mark both in the text, show the person the `reason` and the `closest` record, and let the person decide what happens to them. The program can be wrong about a real work.
3. Correct every entry that is `details wrong` from `match`, and say what you changed.
4. Mark every entry with the verdict `could not check` as unverified in the text you hand over.
5. Tell the person what the check found, and pass on the `notes`.

A reference that exists can still say something else than the text claims. This program does not read the works.
