# Local digital twin, version 1 (research)

The same inert JSON geometry contract can be rendered by the portal and an eventual native client. The public example is fictional. Real household plans, images, addresses, device mapping and operational configuration are private and must never be committed to this repository or uploaded to public CI.

Coordinates are local metres, finite and bounded; each level has an immutable logical identifier, footprint, estimated height, rooms, wall segments and distinct unconfirmed changes. Room IDs are unique and prefixed by the level ID. Room polygons are approximate and must not be used for construction or heating calculations. A binding is an opaque reference identifier, not authorization or a command. V1 accepts approximate geometry only; no real device state or write API.

Local files are selected explicitly in the browser, parsed in memory with bounded admission, and not persisted. No network request is performed by import or rendering. Rejected files do not replace the previous model. Reset returns to the bundled synthetic example. Treat imports as untrusted display-only content; no HTML rendering or external URLs.
