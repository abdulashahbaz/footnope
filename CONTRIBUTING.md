# Contributing

The most useful thing you can send is a reference that footnope got wrong. Open an issue with the entry as it was printed, what footnope said, and a link that shows the truth. A real work that was called "not found" comes before everything else.

- `node --test` runs the tests. They need no network and no packages.
- `node bench/run.mjs --part tune` runs the tuning part of the labelled set against the live services. Use it while you change rules. The final part (`node bench/run.mjs`) is for the last check only, so please do not tune on it.
- Only one program at a time may talk to Crossref from your computer. That is their rule for visitors without a key.
- Keep it free of dependencies. A new rule that can turn an entry red needs a test that shows when it must stay silent.
