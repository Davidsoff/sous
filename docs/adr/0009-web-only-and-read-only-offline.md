# Web only, and read-only when offline

Sous runs only in a web browser, as a PWA. There is no native app, because a household needs only a browser. When the device is offline, a service worker shows the app shell and the recipes that the user opened recently. Sous does not save changes offline: each save is a commit with the signed-in user as author (ADR 0004), and Sous must make it on the server.

## Considered Options

- **A queue that saves the offline edits later.** A replayed edit can arrive after edits from other users. Then it is not clear which version wins, and the commit does not show the time of the real edit.
