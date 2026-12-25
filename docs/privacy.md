# Local data and privacy

The page reads selected files in the browser. It has no analytics, remote dependencies or model API calls. Imported data is displayed as plain text. Its content security policy blocks network connections from page scripts. When served over HTTP, the browser requests the static page and its assets from that server.

**Save in browser** is off by default. Turning it on stores one unencrypted session in local storage under `pairscope.session.v1`. The next import or reset replaces this copy. Turning saving off removes the stored copy and keeps the current tab active. Other tabs on the same origin can overwrite the session. Use one tab at a time.

Storage access and quota depend on the browser, especially in private browsing or when opening a file directly. If a save fails, a previous copy may remain. Download a session before leaving and clear site data if needed. Browser storage is accessible to scripts on the same origin and other users of the profile. For sensitive data, use an isolated browser profile and a trusted local copy.

Blinding hides names in the interface. Someone reading the input, a session snapshot, browser storage or developer tools can recover identities. A judgment export includes model names and notes. Protect downloaded files separately. Resetting reviews or clearing browser data does not delete downloads.

## Multi-reviewer files

A panel opens two or more session snapshots. Each includes model identities and may include private answers, reviewer comments and sensitive identifiers. Collect them only after reviewers have agreed to share their work. Use **Clear panel** or close the tab when finished. The save-in-browser control applies to the individual comparison only. Panel files are kept in memory, separate from the individual review.

The panel JSON export includes model names, prompt IDs and per-reviewer decisions. Filenames, individual session seeds, notes, prompt text and answer bodies are omitted. R1, R2 and subsequent labels reflect the chosen file order. A pattern of decisions or identifying prompt IDs may still reveal a person. Treat even this smaller report as sensitive when necessary.

## Rankings and validation

Review sessions loaded into Rankings are read in memory. **Clear data** removes the ranking workspace from the current tab. Browser saving applies only to the individual review. The ranking export includes model labels, selected group and aggregate counts. Validation JSON and HTML include per-pair summaries. Small groups and rare pairings may disclose individual decisions.

The session converter writes one row per blind vote, including model names, local ballot and prompt IDs and the vote. Keep intermediate files private. Give the converter all sessions together so identical prompts use one ID. Hand-prepared IDs must identify the same question across files. See [validation](validation.md) before sharing a report.

## Judge check

Vote files identify the judge, version and models, and contain answer text and sometimes the prompt. Judge check works in memory. **Save in browser** applies only to Compare. Use **Clear data** or close the tab when finished. PairScope never sends a task to a model. Use an approved judging workflow and keep private task files separate from public reports.

**Export coverage** saves aggregate counts, rates, bounds, settings and the size of the proposed follow-up round. It omits IDs, names, individual cases, prompts and answers. **Export report** includes case counts, trial IDs, prompt IDs, judge and model names, versions and answer lengths. Both can reveal information about small groups.

**Export review list**, **Download tasks** and **Download & open** for combined votes include private material. The combined file retains the original refusals and other judges’ votes, including those outside the current judge selection. Changing the on-screen review filter only limits the review list export.
