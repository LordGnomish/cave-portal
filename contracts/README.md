# Contracts

What a home and its screens agree on. The panel and the app take these files as they are.

| Files | What they are | Who uses them |
| --- | --- | --- |
| `home-2.md`, `home-2.json` | Version 2 of the home: what goes over the line between a home and a screen, and its examples | `home.ts`, `askHome.ts`, `watchHome.ts` |
| `home-words.json` | The words of the screen: all that a person can read, in each language | `homeScreen.ts`, `HomePage.svelte` |
| `home-screen.json` | The examples of the screen: what is shown, the names, the language, and what the screen says then. The rules stand on top | the test of `homeScreen.ts` |
| `client-fixtures-v1.json`, `native-room-client-v1.json`, `native-room-client-evidence.md`, `reference.py` | Version 1 of the snapshot | the demo page and its tests |

Version 2, the words and the examples are used from now on. The page `/home` draws them. Version 1 goes away together with the demo page, and nothing new is built on it. Another language is one more part of `home-words.json`, with the same keys and the same places, such as `{n}`. It has to count by the rule `one-other`. Only two texts stand in `HomePage.svelte` itself: the word for back, and what is said about the invented home. A new language has the English ones until its own are written there. Whoever changes the words or the examples changes them in the app too, and nobody changes the page of version 2: a test holds the checksums of all four files.

## Version 1 of the snapshot

Fixture-only contract, not a deployed API or authentication mechanism. Source-of-truth synthetic fixture and reference checker are identical in the public web and iOS products; Python is a test reference only, not a native product runtime dependency. Native clients must independently implement and pass the same contract.

The independently supplied harness clock, expected site/room/mode, offline flag, and prior trusted snapshot are the test context, not claims accepted from an arbitrary client. Whole-home scope has null room ID; room scope requires matching logical room ID. Live data is fresh only for live + fresh state and observed <= captured <= now with age strictly less than TTL. A cached payload cannot become fresh, including reconnect. A stale value must match the exact prior trusted snapshot identity, scope, original observation/capture and TTL plus capability/type/unit/value. No ID-only matching. Missing/unsupported/contradictory lack a value. Cached unavailable data remains unavailable; never invent stale values. No write permission. The server_asserted fixture field does not prove authorization.

Value types: mathematical JSON integers (e.g. 0 and 0.0 represent the same integer after decoding; reject fractional values and bool), finite numbers within JS safe integer bound, explicit units and typed boolean. JSON duplicate-key/nonfinite rejection belongs to the strict raw boundary before native decode. The checker uses only synthetic input and does not implement transport, credential verification, persistent caching, or physical access. Run `python3 contracts/reference.py` for six fixtures, 23 rejection checks and scope tests. The generated fixture JSON records the matching harness context. No user or household data. Use the same fixture SHA across language implementations. This is separate from the current UI-only demo; not yet native backend-to-app evidence.
