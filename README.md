# SiteSync

An offline-first field inspection app built with Expo and React Native. Every change is saved on the phone first and synced to a mock server that runs inside the app, behind a simulated network you can switch between Online, Offline and Flaky.

How it works, and why, is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Run it

You need Node 22 and the **Expo Go** app for **SDK 58** on an Android emulator, an iOS Simulator or a phone. Nothing needs a native build.

```bash
npm install
npx expo start        # then press a (Android) or i (iOS), or scan the QR code with Expo Go
```

The first launch loads 250 sample inspections.

For an Android emulator on a Mac, start it with `-gpu host` (or set `hw.gpu.mode=host` in the AVD). With the default software drawing, every app scrolls with a visible stutter, this one included.

## Checks

```bash
npx tsc --noEmit      # types
npx expo lint         # lint
npm test              # 60 tests: database layer, migrations, list query, seed data, validation, merge rules, backoff, sync status
```

The tests run the real SQL against SQLite in Node (better-sqlite3), through the same database interface the app uses.

## Where the reviewer controls are

| Control | Where |
|---|---|
| **Network mode**: Online, Offline, Flaky | Tap the pill at the top right of the list ("Online · 0"). The number is how many inspections are waiting to sync. The mode is kept across restarts. |
| **Sync now**, **Simulate remote edit on…**, **Reset all data** | The same sheet |
| **Sync Center**: everything not yet on the server, with Retry and Retry all | The sync icon next to the pill |
| **Simulate remote edit** on one inspection | Its detail screen, under "For testing" |
| Filters and sort, including "Sync state" | The filter button beside the search field |

Flaky means 0.5–4 s per request and about 35 % of requests failing, half of them after the server has already applied the change. Offline makes every request fail at once. If the device itself has no connection, the app behaves as Offline whatever the mode.

## Manual test script

Start each run from fresh data: network sheet → **Reset all data**.

1. **Capture offline.** Set Offline. Tap **+**, enter a title and a site, add two photos from the library, Save. The detail screen opens; back on the list the inspection is at the top with **Waiting to sync**. Open it → Edit, change the title, Save; do it once more. Kill the app and open it again: still Offline, the row, both edits and both photos are there. Set Online: the badge goes **Syncing** → **Synced**, and on the edit screen each photo shows **Uploading n%** → **Uploaded**. The Sync Center is empty.
2. **Flaky network.** Set Flaky. Edit five inspections. Badges move between **Syncing** and **Waiting to sync · retrying** and all end **Synced**. The list never shows a duplicate row.
3. **Failure recovery.** An item that fails six times in a row shows **Failed**, its reason and **Retry**, on the list badge, the detail screen and in the Sync Center. Retry sends it again. *In Flaky mode six failures in a row are rare, so this state is hard to reach by hand (see Known issues).*
4. **Conflict.** Set Offline. Open an inspection → Edit, change the notes, Save. On its detail screen tap **Simulate remote edit** (it changes the notes and status on the server). Set Online. The row shows **Needs review**. Open it → **Review changes** → choose **Server** for Notes → **Save**. The inspection shows **Synced** with the values you chose; the status change from the server is kept.
5. **Delete with undo.** Swipe a row to the left. It slides out and a snackbar says "Inspection deleted" with **Undo**. Tap Undo: the row is back in its place. Swipe again and let the snackbar expire: the delete syncs and the Sync Center stays empty.
6. **Background during a sync.** Set Flaky. Open an inspection → Edit, add three photos. While they upload, go to the home screen for ten seconds, then come back. The uploads carry on; nothing stays in **Syncing**.
7. **Kill during a sync.** Set Flaky. Edit an inspection and kill the app while its badge says **Syncing**. Open the app again: the change is still there, syncs, and appears once.

## Known issues

- **Spanish and dark theme are not built yet.** The PRD lists them as required. All text already comes from one English file and all colours from one theme file, so adding them doesn't change the screens.
- **No automated tests for the outbox, sync engine, conflicts or photo uploads.** These were checked with throwaway scripts outside the repo (for example 300 sync runs over the Flaky network: one server record each time, with every photo and the last edit), but those checks are not in this repo.
- **The Failed state is hard to reach by hand.** It needs six failures in a row, which Flaky rarely produces.
- **Not run on iOS**, a real phone, with a screen reader or in a release build. Everything was checked on an Android 15 emulator in Expo Go.
- Very fast flings can show blank rows for a moment in the development build.
- A swipe of about 60 ms opens the Delete button instead of deleting.
- If the app is killed while a new, unsaved inspection has photos, their files stay on the phone. Nothing uses them; Reset all data removes them.
- If Reset all data fails halfway, the next launch reloads the samples and drops anything saved since.
- The conflict screen doesn't tell the app which server version the user decided about, which leaves a very small window for a newer server change to slip in.
- Setting the device clock back delays waiting retries; Sync now or reconnecting clears it.

## Project layout

```
src/app/        screens (Expo Router): list, filters, network sheet, Sync Center, form, detail, conflict
src/domain/     types, validation, merge rules, sync status, backoff
src/db/         SQLite adapter, migrations, change events
src/data/       repositories, outbox, commands (the only way the UI writes)
src/sync/       sync engine, push, pull, conflicts, photo upload, API client
src/server/     the mock server, on its own SQLite file
src/network/    network simulator and mode store
src/photos/     picking, resizing and storing photos
src/ui/         components, theme, strings helpers
src/i18n/       strings and date formatting
```
