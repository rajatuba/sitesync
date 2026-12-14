# Architecture

## Libraries

| Concern | Choice | Why |
|---|---|---|
| App | Expo SDK 58, TypeScript strict, Expo Router | Runs in Expo Go with no native build; native stack and sheets. |
| Storage | expo-sqlite | A change and its sync entry commit in one transaction; indexed search and filters. |
| Backend | Mock server on a second SQLite file, behind a network simulator | Survives restarts like a real server; offline really is offline. |
| List | FlashList | Recycled rows for 250+ inspections. |
| Gestures | Gesture Handler, Reanimated, expo-haptics | Swipe-to-delete runs on the UI thread. |
| Photos | expo-image-picker, expo-image-manipulator, expo-file-system, expo-image | Shrunk on the device; files stored by relative path. |
| State | zustand | Network mode, filters, snackbar. Saved values live in SQLite. |
| Validation | zod | One schema for the form and the server. |
| IDs | expo-crypto `randomUUID` | Client ids make creates idempotent and work offline. |
| Text, colours | Own `t()` lookup and theme tokens | One English file, one theme; Spanish (i18next) and dark mode slot in later. |

## How data moves

```
screens → commands → local.db (rows + outbox, one transaction) → live queries → screens
                          ↓
             sync engine → network simulator → mock server (server.db)
```

- **Local first.** Screens read only `local.db` and write only through commands. A command changes the row and queues an outbox entry in the same transaction, so a change is never saved without its sync entry.
- **Outbox.** What an entry sends is worked out when it is sent, so several offline edits become one request. An entry that has been sent, even once, never absorbs later edits; they get an entry of their own. A retry keeps its idempotency key, so the server replays the first answer instead of applying the change twice.
- **Sync engine.** One pass at a time: send entries in order (text before photos), then pull server changes page by page. Failures back off exponentially; six in a row mark the entry Failed until Retry. Sync runs after local writes, on reconnect, on return to the foreground, every 30 s and on Sync now. Entries left in flight by a killed app go back to the queue at start.
- **Photos.** Resized to 1600 px and a 320 px thumbnail, then uploaded in 128 KiB chunks that resume where they stopped, separately from the text.
- **Conflicts.** Every record has a version; an update or delete names the version it is based on. On a mismatch the client merges field by field against the last version both sides agreed on. Different fields merge silently; the same field changed on both sides puts the record in Needs review, where the user picks per field. Deletes against edits are asked about too. Other records keep syncing.

## Trade-offs, and what production would change

| Here | In production |
|---|---|
| Mock server and simulated network | A real API with the same idempotency-key and version contract |
| Plain SQL in repository functions | Drizzle ORM for typed queries and migrations |
| Whole-record version plus client merge | Per-field versions or CRDTs, merged on the server |
| One sequential sync worker | Separate queues for data and media |
| Photo bytes counted, not sent | Background uploads to presigned URLs |
| No auth, no encryption at rest | Auth tokens, SQLCipher, stripping photo metadata |
| Pull every 30 s | Push hints that something changed |
| Local storage grows freely | Quotas and evicting uploaded photos |
