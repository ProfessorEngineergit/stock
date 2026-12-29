# Plan

The test: I stop searching my drawers and old orders before I buy something.

## In it

- Parts with count, drawer and state: here, on the way, running low, empty
- Adding by typing, with suggestions; the same thing twice is one entry. A photo can go with it, and what the AI sees there is only offered, never saved by itself
- Checking a shopping list, link or screenshot against what is there
- Drawers with a printed QR label

Left out on purpose for now: mail import, project part lists, warranties, lending, user accounts.

## Ground rules

- Every change can be undone. Nothing gets lost when a request fails.
- Empty, loading, offline and error each say what to do.
- Works by hand if there is no AI key.
- Labelled controls and search in the URL, so a browser agent can use it too.

## Technology

One TypeScript service that serves the page and the data, SQLite, photos as files next to it, one
container. Access control is left to what you put in front of it, such as a VPN or an authenticating proxy.

Photo recognition and matching use Claude Haiku with a fixed JSON schema. The key stays on the server.
Photos you scan are sent to Anthropic for that. There is no local model, on purpose.

Small parts will be miscounted and values mixed up, so uncertain results are marked.

## Order

Parts, drawers, undo, photo input, the check before buying and the labels are built. Next: try it with real
parts and real photos, then an English interface.
