# Collection metadata and the verified-run record

A collection carries more than its graphs: a block of user-owned text describing what it is, and an
optional record of a run the user confirmed on a device. Both are stored beside the graphs, both
survive export and import, and neither changes what the program does.

## The `metadata` block

```ts
{
  description: string;   // free multiline text: what the collection is for
  tags: string[];        // free-text labels, authored order, unique case-insensitively
  author: string;        // who built the collection
  licence: string;       // licence id or name such as MIT or GPL-3.0-only
  licenceUrl: string;    // absolute http(s) URL of the licence text, or ''
  source: string;        // where the collection came from, such as the demo it was based on
}
```

`DEFAULT_COLLECTION_METADATA` is the empty block, frozen so every collection can start from it.

The block is a first-class field, not a passthrough map, because it has three readers that must
agree: the Collection Settings panel, the demo shelf, and an inserted demo's provenance note. One
normaliser decides the shape for all of them.

### Normalisation

`normalizeCollectionMetadata()` in
[data/collection.ts](../../../src/micro_otter/nodes/html/js/data/collection.ts) is the only place the
shape is decided — the constructor, the deserialiser, `setMetadata()` and `parseDemoDocument()` all
run through it. It returns the block plus a `changed` flag:

| Input | Result |
|-------|--------|
| any text field | trimmed, `\r\n`/`\r` folded to `\n` |
| non-string text field | `''` |
| `tags` not a list | `[]` |
| tag entries | trimmed, empties and non-strings dropped, duplicates removed case-insensitively keeping the first spelling, authored order kept |
| `licenceUrl` | kept only when it parses as an absolute `http:`/`https:` URL; anything else becomes `''` |
| unknown keys | dropped |
| non-object block | the empty block |

### Upgrades, repairs and the two lists

`Collection.fromDataWithRepair()` returns `repairs` and `normalizations` side by side:

- **`repairs`** is damage — today an out-of-range `activeGraphIdx`. It reaches the user through
  `Workspace.showPendingCollectionRepairDialog()`.
- **`normalizations`** is a shape upgrade: a block a newer app added, or a value it had to clean.
  The store writes the corrected record back silently, because there is nothing for the user to
  decide.

The metadata block never appears in the repair dialog. Its two codes are `metadata-added` (the record
had no block at all) and `metadata-normalized` (a block had to be cleaned). A collection written by
an older app therefore acquires an empty block on first load, is re-saved once, and never bothers
the user about it.

## The `verifiedRun` record

```ts
{
  verifiedAt: string;             // ISO 8601 UTC instant the user pressed *Record successful run*
  appVersion: string;             // editor version, stored verbatim
  deviceRuntimeId: string | null; // runtime of the collection at record time
  targetId: string | null;        // target of the collection at record time
  collectionVersion: string;      // the collection's version string at record time, or ''
  packages: { id: string; version: string | null }[]; // used-package closure, sorted by id
}
```

Four rules describe the record, and every surface obeys them:

1. **Only the *Record successful run* button writes it.** A deployment never does: the app knows bytes
   arrived and nothing about whether the program worked on the device.
2. **It is removable, and removal is the undo.** There is no edit path — the record is either the
   version set the user confirmed, or absent.
3. **It never marks the collection dirty and never reaches the repair dialog.** Recording or removing
   a run leaves the version string and its dirty flags untouched.
4. **It is never compared with the running app.** The record is evidence, not a gate: a newer editor
   opens an older collection without complaint.

`normalizeCollectionVerifiedRun()` decides the shape, with one deliberate difference from the
metadata block: an absent `verifiedRun` reports **no** change, because "never recorded" is the normal
state of a collection and an untouched record must not be re-saved. A malformed record is dropped and
reported as `verified-run-dropped`; a cleaned one is reported as `verified-run-normalized`. Both land
in `normalizations`.

The package list is the used-package closure — the same closure the firmware *Minimal* profile uses —
sorted by `id`, so an exported file is diff-stable. A package whose version this build cannot name
keeps `version: null` rather than a guessed string.

`collectionVersion` exists so the panel can say *the collection has changed since this run*: a record
that silently disappears is worse than one carrying a date and a warning. The comparison is the
record's stored string against the collection's current version string.

The panel shows the target and the runtime by their display names from the target list, so the reader
recognises the board they ran on; a collection on the *Generic* target records normally, because that
is a real board map.

## Round trips

The block and the record travel with the collection through:

- the collection store (IndexedDB) — written on every save;
- export (`Collection.toData()`) and import (`Collection.fromData()`);
- database backup and restore, which copy stored records verbatim;
- `Collection.clone()`, which copies both with `copyCollectionVerifiedRun()`.

An older app drops the block and the record on load and writes the collection back without them. That
is accepted: the fields are descriptive, and nothing in the app reads them as a contract.

## Events

| Event | Python payload name | Payload |
|-------|---------------------|---------|
| `Collection.MetadataChanged.v1` | `metadata` | `collectionId`, `metadata` |
| `Collection.VerifiedRunChanged.v1` | `verifiedRun` | `collectionId`, `verifiedRun` |

Both emit only when the stored value actually changed, so a panel that listens can refresh without
rebuilding the control tree.

## Version policy

A metadata edit, a metadata upgrade, and recording or removing a verified run never mark the
collection dirty, so none of them bumps the version. See
[collection-version-policy.md](collection-version-policy.md).

## Related files and tests

| File | Role |
|------|------|
| [data/collection.ts](../../../src/micro_otter/nodes/html/js/data/collection.ts) | `CollectionMetadata`, `normalizeCollectionMetadata()`, `fromDataWithRepair()` |
| [data/collection-verified-run.ts](../../../src/micro_otter/nodes/html/js/data/collection-verified-run.ts) | `CollectionVerifiedRun`, `normalizeCollectionVerifiedRun()` |
| [views/collection-settings-view.ts](../../../src/micro_otter/nodes/html/js/views/collection-settings-view.ts) | the six editable rows and the read-only verified-run group |
| `tests/data/collection-metadata.test.js`, `tests/data/collection-metadata-roundtrip.test.js` | normalisation, events, round trips |
| `tests/data/collection-verified-run.test.js` | record shape, normalisation codes, removal |

