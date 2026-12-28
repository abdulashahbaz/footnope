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
- `--html report.html` writes a page for people. `--split` shows how the list was cut into entries without asking anybody. Use it when the count looks wrong.
- Exit code 0: nothing suspicious. 1: something to look at. 2: the check could not run.

## Report the result

Each entry in the JSON has `verdict`, `problems`, `reason`, `closest` and `match.url`. If `skipped` is not empty, name those lines: they stood in the list and could not be read as a reference.

| verdict | say |
|---|---|
| `not found` | Name these first, with the `reason` word for word. It holds the evidence, for example how many articles the journal published in those years. |
| `details wrong` | The work exists. Say what differs, and give the link. |
| `could not check` | Say that nobody knows, and why. Never count these as invented. Books, theses, laws and web pages often end up here. |
| `found` | A number is enough. |

Rules that always hold:

1. Say that "not found" is a reason to look, not a proof, and that a person has to check before anybody is accused.
2. Never write that a named author or student faked, invented or fabricated something. Write "I could not find this work" and the evidence.
3. If a service was down (`silent` is not empty), say so and offer to run it again.
4. Do not replace a missing reference with another one on your own. Offer `closest` as a question: "Did you mean this one?"

## Before you hand over your own references

Whenever you wrote a text with a reference list or sources from memory:

1. Save the list to a temporary file and run the check.
2. Take out every entry that is `not found`, together with the claim it was meant to support, or find a real source for the claim and check that one too.
3. Correct every entry that is `details wrong` from `match`.
4. Mark every entry with the verdict `could not check` as unverified in the text you hand over.
5. Tell the person in one line what the check found.

A reference that exists can still say something else than the text claims. This program does not read the works.
