# Local data and privacy

The page reads selected files in the browser. It has no analytics, remote dependencies or model API calls. Imported data is displayed as plain text. Its content security policy blocks network connections from page scripts. When served over HTTP, the browser requests the static page and its assets from that server.

**Save in browser** is off by default. Turning it on stores one unencrypted session in local storage under `pairscope.session.v1`. The next import or reset replaces this copy. Turning saving off removes the stored copy and keeps the current tab active. Other tabs on the same origin can overwrite the session. Use one tab at a time.

Storage access and quota depend on the browser, especially in private browsing or when opening a file directly. If a save fails, a previous copy may remain. Download a session before leaving and clear site data if needed. Browser storage is accessible to scripts on the same origin and other users of the profile. For sensitive data, use an isolated browser profile and a trusted local copy.

Blinding hides names in the interface. Someone reading the input, a session snapshot, browser storage or developer tools can recover identities. A judgment export includes model names and notes. Protect downloaded files separately. Resetting reviews or clearing browser data does not delete downloads.
