# footnope

**Finds references that do not exist.**

![A list of eight references is checked. Three turn red because no service knows them, one gets a blue mark at its wrong year.](docs/demo.gif)

<sub>A real run of the web page, played 20 times faster. Five of these works are real, one of them with a changed year. The three red ones were made up for this demo.</sub>

Chatbots invent sources that look right: a real journal, a likely volume, a DOI that leads somewhere else. footnope takes any text with a reference list and looks up every entry. It never calls something invented because it failed to find it. A red entry comes with evidence that a person can check:

> **Not found.** Crossref lists 6,503 articles that The Lancet published from 2015 to 2017, and a search among them does not find this one.

**[Try it in the browser](https://abdulashahbaz.github.io/footnope/)**, without installing anything.

## Install

As a skill for Claude Code:

```
claude plugin marketplace add abdulashahbaz/footnope
claude plugin install footnope@footnope
```

Then ask "are these references real?", or let Claude check its own list before it hands it over. The skill tells it to do that, to mark what was not found, and to leave the decision to you. Remove it with `claude plugin uninstall footnope@footnope`. You can also copy the folder `skills/footnope` into your own skills folder.

As a command line tool, without any AI:

```
npx github:abdulashahbaz/footnope paper.docx
```

In the browser: clone the repository, start any static web server in it, for example `python -m http.server`, and open the page. It reads your file in the browser and has no server of its own.

You need Node 18 or newer. There are no packages, no key and no account.

## Example

```
$ npx github:abdulashahbaz/footnope refs.txt

  5   NOT FOUND      Whitfield, R. T., & Osei, M. K. (2018). Parental work schedules and the
                     emotional climate of shared family meals. Journal of Marriage and Family,
                     80(4), 912–929. https://doi.org/10.1111/jomf.12999
                     → The DOI 10.1111/jomf.12999 belongs to another work: “Disentangling between‐
                     and within‐person variation in relationship science” (Mund, 2024). Crossref
                     lists 261 articles that Journal of Marriage and Family published from 2017 to
                     2019, and a search among them does not find this one.
```

It reads Word, PDF, Markdown, LaTeX, BibTeX and plain text, also from standard input. `--html report.html` writes a page to pass on, `--json` is for programs, `--split` shows how the list was cut without asking anybody. If a text has no clear reference list, you see first what would be sent, and nothing leaves before you agree (`--yes` agrees in advance). A book with a list for every chapter is read list by list. The exit code is 1 when there is something to look at.

## The four answers

| | |
|---|---|
| **found** | The work exists and the record fits. You get the link, and a note for a difference that can be harmless, such as another edition, or that can be a false co-author: one cited name that the record does not have. Read the notes. |
| **details wrong** | The work exists, but the year, the authors, the title, the journal, the volume, the first page or the DOI belong to something else, or the title says the opposite because a "not" is missing. |
| **not found** | No service knows it, and there is evidence that one of them should. |
| **could not check** | No service knows it, and that proves nothing. Books, theses, laws, web pages, small journals and many works that are not in English end up here. If the DOI is wrong, the answer says so. |

**Not found is a reason to look, not a proof. A person has to check before anybody is accused of anything.** Every report says so.

## How well it works

**An outside reviewer broke the first version.** It had no wrong accusation in its own test. Then a reviewer chose 25 hard references, and 6 of these real works were called "not found": three computer science papers with numbers of the ACM library, two German articles from 1901 and 1908 cited with English titles, and one with a title full of formulas. The rules were changed because of it. They are stricter now and catch less. With them, 16 of the 25 are found, 9 end as "could not check", and none is "not found".

**The proof after that.** The new rules were committed first. Only then 90 other hard real works were collected, each seen at its source: USENIX, ICLR and the Journal of Machine Learning Research, translated titles, formulas, group authors, renamed and small journals, reprints, articles of this year. With them came 20 invented or damaged ones, written the way chatbots do it. The first run:

| Hard set, 110 references | found | details wrong | not found | could not check |
|---|---|---|---|---|
| **90 real works** | 58 | 9 | **1** | 22 |
| 14 invented works | 0 | 0 | 10 | 4 |
| 6 damaged ones | 0 | 6 | 0 | 0 |

**So 1 of 90 real works was wrongly accused.** It is a physics article that was cited with the title of its preprint. The journal had printed it under another title, and footnope did not understand "Art. no. 214534". That was repaired, and in all three later runs none of the 90 is "not found" (61 found, 7 details wrong, 22 could not check). These later numbers prove little, because the set is no longer new. The latest answers, and the first ones where they were different, are in [bench/hard.json](bench/hard.json).

The older and easier set, repeated with the final rules:

| 554 references | Real works called "not found" | Invented works caught |
|---|---|---|
| **footnope** | **0 of 205** as printed, 0 of 126 made from records | **80 of 119** |
| calling every miss invented | 66 of 205, 0 of 126 | 119 of 119 |
| only asking whether the DOI exists | 2 of 331 | 19 of 119 |

With 0 of 205, a true rate of about 1.5 percent cannot be ruled out. For hard references it is higher, as the first table shows.

```
node bench/run.mjs
node bench/hard.mjs
```

The first takes about 100 minutes without saved answers, the second about 15. The services change every day, so expect small differences. All answers are in [bench/results-final.json](bench/results-final.json).

- **Real references as printed.** 205 were copied word for word from papers of 2010 to 2021. 134 were found, 66 ended as "could not check" and 5 as "details wrong". Three of those 5 are misprints in the papers. In the other two, footnope misread the entry: it took the end of a web address for a part of the DOI, and a publisher's number for a page.
- **Real references made from records.** The other 126 are Crossref records written in seven citation styles, 48 of them with a slip such as a missing letter. They are the easy part, because Crossref is one of the services that footnope asks. 124 were found. In the other two the slip was in the page number, and it was named.
- **Invented references.** Claude wrote them for this test. Of the articles in real journals 80 of 95 were caught. Of the 24 preprints, books, conference papers and articles in invented journals none was caught. The earlier rules caught 95 of the 119, but they also accused the reviewer's six real works.
- **One false part.** In 98 of 104 real works with other authors, a wrong year, half of another title or the DOI of another work, the answer was "details wrong".

A third of the older set was used while the rules were written, and these numbers come from the other part. It has been run several times by now, so it is a check against new faults and not a fresh proof.

## How it decides

1. **Identifiers first.** A DOI, arXiv number or PMID is resolved and its record compared with the entry.
2. **Then a search** in Europe PMC and Crossref, for books in Open Library, for preprints and conference papers in arXiv and DataCite. Titles are compared word by word, so typing errors, missing accents and shortened journal names do no harm.
3. **Then the question that matters: would the work be there if it existed?** For a journal article, footnope asks Crossref how many articles this journal has in the cited year and the years around it. Each of these years needs at least 20 articles and at least half of what is usual for the journal. That does not prove that every article is there, only that one missing would be unusual. With fewer the answer is "could not check". If there are enough, and neither a search for the title nor one for the first author shows anything that fits, that count is the evidence.
4. **Some entries never turn red**, because real ones look just as lost: a wrong or unregistered DOI without such a count, titles with formulas, articles from before 1950 or of the running year, journals that also print other languages, shortened journal names that fit several journals. The same holds when a record has the same year and first page and the same first author or journal. That record is shown, since it may be the same work under its original title.
5. **If a service does not answer, nothing turns red.** "Not there" and "no answer" are never mixed up.

## Limits

- It took 11 seconds for each entry in the long test and up to 20 in a list of eight. Crossref allows visitors one request at a time, and needed 6 to 9 seconds for an answer during the test. Answers are kept on disk for 30 days. With `--mailto you@example.org` Crossref allows more requests. That is off unless you type it, and it is not tested yet.
- Invented books, theses, preprints and conference papers are not caught, only marked "could not check". If a DOI or arXiv number is wrong, the answer says so.
- An invented article is not caught either if Crossref hardly covers the journal, or if it is one of the entries that never turn red (see above).
- A journal that sends only a part of its articles to Crossref, but the same part every year, looks well covered. A real article from the missing part could turn red there.
- When a service fails three times in a row, the rest of the run goes on without it, and the entries that needed it become "could not check". Run it again. Finished answers are kept.
- "Details wrong" can be the fault of the record, or the record can be another work with the same title. In the later runs of the hard set this happened to 7 of 90 real works, among them three that were cited with the title of the preprint. Look at both.
- A list without numbers, blank lines or indents, copied with broken lines, is cut correctly in 526 of 554 entries. In the other forms it was at least 538 of 554 (`node bench/split.mjs`). Text that does not look like a part of a reference is left out, because it may be private, and it is named. Now and then this costs a real entry its last words, such as the publisher.
- PDFs must contain text. Scans are refused. An entry of more than 4,000 characters is left out and named.
- It does not read the works. A reference can exist and still not say what the text claims.
- Tested on Windows 11 with Node 26 and Chrome. On GitHub the tests also pass on Windows and Ubuntu with Node 18 and 22. On macOS they have not finished yet. The `npx` way and the two plugin commands were tried with this repository on Windows.

## What leaves your computer

The text of each reference goes to [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/), [Europe PMC](https://europepmc.org/RestfulWebService), [DataCite](https://support.datacite.org/docs/api), [arXiv](https://info.arxiv.org/help/api/index.html), [Open Library](https://openlibrary.org/developers/api) and [doi.org](https://www.doi.org/), as far as an entry needs them. When the text is not clearly a reference list, the entries are shown first and nothing is sent until you agree.

**What is guaranteed:** only text that footnope takes for a reference is sent, and `--split` shows exactly this text before anybody is asked. **What is not guaranteed** is that it always sees where a reference ends. In a list, an entry is over at the next number, at a blank line, at a line that ends early, and behind its pages, its DOI, its web address or its publisher. What follows is left out and named. Behind a heading that does not belong to a bibliography, only entries that name a journal, a publisher, pages or an address are sent. Comments in LaTeX and BibTeX are never read as entries. The tests put private sentences in four languages before, between and behind the entries of lists in 16 forms, from numbered text to Word and PDF, and no word of them was in a request. These still get through:

- a note that has the form of a reference: "Berger, A. (2021). Letter about the divorce. Basel."
- a remark inside an entry, for example in brackets behind the title
- a few words without a verb behind an entry that has no pages, no address and no publisher: "Journal of Rain, 6. Copy of Anna Berger."
- a sentence in another language than English, German, French, Spanish, Italian, Portuguese, Dutch or Polish at the same place

If a file holds something confidential, run `--split` first, or copy only the list. Requests carry the name "footnope" and no e-mail address. If you set your own `OPENALEX_API_KEY`, OpenAlex is asked as well; that part has not been tested with a key.

The command line tool and the skill keep the questions and answers on your disk, so what you checked can be read there: in `%LOCALAPPDATA%\footnope\cache` on Windows, elsewhere in `~/.cache/footnope`. `FOOTNOPE_CACHE` sets another folder, `--no-cache` keeps nothing. Answers older than 30 days are deleted at the next run, and you can delete the folder at any time. The web page keeps answers only until you close it.

## Other tools

These pages were read on 25 December 2026, and VeriBib again on 28 December. The programs were not run, so this is what they say about themselves.

| | Reads | Needs | When nothing is found |
|---|---|---|---|
| footnope | Word, PDF, BibTeX, LaTeX, text | Node, nothing else | red only with proof that the journal is covered |
| [refproof](https://github.com/maoji-y/refproof) | BibTeX, LaTeX, Word, RIS, text | Python, nothing else | "Not found" for journal and conference papers, "Unverified" for the rest |
| [VeriBib](https://github.com/TakMashhido/VeriBib) | BibTeX, RIS, text, also copied from PDFs, single DOIs | Node, nothing else | "Likely fabricated" |
| [RefChecker](https://github.com/markrussinovich/refchecker) | PDF, LaTeX, BibTeX, text, arXiv links | Python, a language model for the search for invented works | a language model searches the web |
| [hallucinator](https://github.com/gianlucasb/hallucinator) | PDF | Python or Rust, large downloads recommended | "suspicion, not proof" |
| [CiteScan](https://github.com/aivolcano/CiteScan) | BibTeX | Python packages or Docker | reports the entry as an issue |

refproof is the closest one. Its page reports no false alarm on 320 real references. It also does two things that footnope does not: it reports retracted papers, and it reads the data that Zotero, Mendeley and EndNote store in Word files. RefChecker also asks Semantic Scholar, DBLP and the ACL Anthology, which matters for computer science conferences.

## License

MIT. The font on the web page is IBM Plex Mono under the [SIL Open Font License](site/fonts/OFL.txt). The real references in the test set were taken from papers under CC BY through Crossref; `from` or `truth` in `bench/set.json` names the DOI of each source.
