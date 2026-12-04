// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * The `wiring` block: the user's own wiring text, keyed by node and pin.
 *
 * The block encodes two decisions. A note belongs to a *node and one of its pin controls*, never
 * to a pin number: the outer key is `<graph id>/<node id>` and the inner key is the pin control
 * id, so reassigning the pin leaves the text in place and the next render simply reads the new
 * pin. And the stored value is user text only — no pin number, control label, capability or graph
 * name is persisted, because all of that is derived from the live collection on every render.
 *
 * {@link normalizeCollectionWiring} is the single place the shape is decided; the constructor, the
 * deserialiser and {@link writeCollectionWiringNote} all run through it.
 */

/**
 * Version of the `wiring` block shape; bumped only by a breaking change to the block itself.
 */
export const WIRING_SCHEMA_VERSION = 1;

/** Separator between graph id and node id inside a note key. */
export const WIRING_NODE_KEY_SEPARATOR = '/';

/** Note text per node: node key -> pin control id -> text. */
export type CollectionWiringNotes = Record<string, Record<string, string>>;

/** The collection's wiring text: notes only, no derived pin data. */
export interface CollectionWiring {
    /** Schema version of this block; always {@link WIRING_SCHEMA_VERSION} once normalized. */
    version: number;
    /** Notes keyed by `<graph id>/<node id>`, then by pin control id. */
    notes: CollectionWiringNotes;
}

/**
 * Tell a plain object apart from `null`, an array and a primitive.
 *
 * @param value Candidate value.
 * @returns True when the value is a non-array object.
 */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Normalize one note's text.
 *
 * A note is single-line by contract because its editor is an `<input>`, so line breaks are folded
 * to one space and the result is trimmed; a pasted block can therefore never smuggle a line break
 * into the document, and re-running the normaliser cannot change the text again.
 *
 * @param value Raw note text.
 * @returns The single-line, trimmed note text, possibly `''`.
 */
function normalizeWiringNoteText(value: string): string {
    return value.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * Normalize one id half of a note key or one control id.
 *
 * @param value Raw id value.
 * @returns The trimmed id, or `''` when the value is not a non-blank string.
 */
function normalizeWiringId(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

/**
 * Build the empty `wiring` block.
 *
 * A function rather than a shared constant, because `notes` is a mutable object per instance.
 *
 * @returns A fresh block at {@link WIRING_SCHEMA_VERSION} with no notes.
 */
export function createEmptyCollectionWiring(): CollectionWiring {
    return { version: WIRING_SCHEMA_VERSION, notes: {} };
}

/**
 * Build the note key of one node.
 *
 * Graph and node ids are UUIDs or slug ids (`init-graph`, `graph-1`) and never contain the
 * separator; {@link splitCollectionWiringKey} rejects a key that does, so an id scheme that broke
 * this rule fails loudly in tests instead of silently merging two nodes.
 *
 * @param graphId Graph id.
 * @param nodeId Node id.
 * @returns `<graph id>/<node id>`, or `''` when either half is blank.
 */
export function createCollectionWiringKey(graphId: string, nodeId: string): string {
    const graph = normalizeWiringId(graphId);
    const node = normalizeWiringId(nodeId);
    if (!graph || !node) {
        return '';
    }
    return `${graph}${WIRING_NODE_KEY_SEPARATOR}${node}`;
}

/**
 * Split a note key back into its graph id and node id.
 *
 * A key with anything other than exactly one separator is invalid rather than guessed at, so a
 * stray separator cannot merge two nodes.
 *
 * @param key Stored note key.
 * @returns Both halves, or `null` when the key is not a valid node key.
 */
export function splitCollectionWiringKey(
    key: unknown
): { graphId: string; nodeId: string } | null {
    if (typeof key !== 'string') {
        return null;
    }

    const parts = key.split(WIRING_NODE_KEY_SEPARATOR);
    if (parts.length !== 2) {
        return null;
    }

    const graphId = normalizeWiringId(parts[0]);
    const nodeId = normalizeWiringId(parts[1]);
    if (!graphId || !nodeId) {
        return null;
    }

    return { graphId, nodeId };
}

/**
 * Normalize the note map: canonical node keys, trimmed control ids and single-line note text.
 *
 * @param value Raw `notes` value.
 * @returns The normalized notes and whether anything had to change.
 */
function normalizeCollectionWiringNotes(value: unknown): {
    notes: CollectionWiringNotes;
    changed: boolean;
} {
    if (!isPlainRecord(value)) {
        return { notes: {}, changed: true };
    }

    const notes: CollectionWiringNotes = {};
    let changed = false;

    for (const [rawNodeKey, rawControls] of Object.entries(value)) {
        const split = splitCollectionWiringKey(rawNodeKey);
        if (!split) {
            changed = true;
            continue;
        }

        const nodeKey = createCollectionWiringKey(split.graphId, split.nodeId);
        if (nodeKey !== rawNodeKey) {
            changed = true;
        }
        if (Object.prototype.hasOwnProperty.call(notes, nodeKey)) {
            changed = true;
            continue;
        }

        if (!isPlainRecord(rawControls)) {
            changed = true;
            continue;
        }

        const controls: Record<string, string> = {};
        let keptAny = false;

        for (const [rawControlId, rawText] of Object.entries(rawControls)) {
            const controlId = normalizeWiringId(rawControlId);
            if (!controlId || typeof rawText !== 'string') {
                changed = true;
                continue;
            }
            if (controlId !== rawControlId) {
                changed = true;
            }
            if (Object.prototype.hasOwnProperty.call(controls, controlId)) {
                changed = true;
                continue;
            }

            const text = normalizeWiringNoteText(rawText);
            if (!text) {
                changed = true;
                continue;
            }
            if (text !== rawText) {
                changed = true;
            }

            controls[controlId] = text;
            keptAny = true;
        }

        if (!keptAny) {
            changed = true;
            continue;
        }

        notes[nodeKey] = controls;
    }

    return { notes, changed };
}

/**
 * Decide the shape of the `wiring` block.
 *
 * The rules are deliberately forgiving: a block that cannot be understood loads as the empty
 * block instead of failing the collection, and every dropped key reports `changed` so the store
 * writes the cleaned shape back once. The function is idempotent — normalizing its own output
 * reports `changed: false` — which is what keeps `fromDataWithRepair()` from reporting a shape
 * upgrade it did not perform.
 *
 * @param value Raw value from a stored record, an import or a caller.
 * @returns The normalized block and whether anything had to change.
 */
export function normalizeCollectionWiring(value: unknown): {
    wiring: CollectionWiring;
    changed: boolean;
} {
    if (!isPlainRecord(value)) {
        return { wiring: createEmptyCollectionWiring(), changed: true };
    }

    let changed = false;

    for (const key of Object.keys(value)) {
        if (key !== 'version' && key !== 'notes') {
            changed = true;
        }
    }

    if (value.version !== WIRING_SCHEMA_VERSION) {
        changed = true;
    }

    const normalizedNotes = normalizeCollectionWiringNotes(value.notes);
    if (normalizedNotes.changed) {
        changed = true;
    }

    return {
        wiring: { version: WIRING_SCHEMA_VERSION, notes: normalizedNotes.notes },
        changed,
    };
}

/**
 * Copy a block so a caller cannot mutate the stored notes through the returned object.
 *
 * Both levels are copied, so two calls never share a nested object. The copy always carries
 * {@link WIRING_SCHEMA_VERSION}, matching the write path: a caller never has to remember the
 * version.
 *
 * @param wiring The block to copy, or `null`/`undefined` for an empty block.
 * @returns A fresh block.
 */
export function copyCollectionWiring(
    wiring: CollectionWiring | null | undefined
): CollectionWiring {
    const copy = createEmptyCollectionWiring();
    if (!isPlainRecord(wiring)) {
        return copy;
    }

    const notes = isPlainRecord(wiring.notes) ? wiring.notes : {};
    for (const [nodeKey, controls] of Object.entries(notes)) {
        if (!isPlainRecord(controls)) {
            continue;
        }

        const controlCopy: Record<string, string> = {};
        for (const [controlId, text] of Object.entries(controls)) {
            if (typeof text === 'string') {
                controlCopy[controlId] = text;
            }
        }
        copy.notes[nodeKey] = controlCopy;
    }

    return copy;
}

/**
 * Compare two blocks canonically, independent of key insertion order.
 *
 * Used to suppress a second event and a second save when an edit changes nothing, so the order
 * in which keys happen to have been written must not count as a difference.
 *
 * @param left First block, or `null`/`undefined`.
 * @param right Second block, or `null`/`undefined`.
 * @returns True when both carry the same version and the same notes.
 */
export function isSameCollectionWiring(
    left: CollectionWiring | null | undefined,
    right: CollectionWiring | null | undefined
): boolean {
    if (left === right) {
        return true;
    }

    const leftVersion = left?.version ?? WIRING_SCHEMA_VERSION;
    const rightVersion = right?.version ?? WIRING_SCHEMA_VERSION;
    if (leftVersion !== rightVersion) {
        return false;
    }

    const leftNotes = left?.notes ?? {};
    const rightNotes = right?.notes ?? {};
    const leftNodeKeys = Object.keys(leftNotes);
    if (leftNodeKeys.length !== Object.keys(rightNotes).length) {
        return false;
    }

    for (const nodeKey of leftNodeKeys) {
        const leftControls = leftNotes[nodeKey];
        const rightControls = rightNotes[nodeKey];
        if (!rightControls) {
            return false;
        }
        if (Object.keys(leftControls).length !== Object.keys(rightControls).length) {
            return false;
        }
        for (const [controlId, text] of Object.entries(leftControls)) {
            if (rightControls[controlId] !== text) {
                return false;
            }
        }
    }

    return true;
}


/**
 * Read the note of one pin control.
 *
 * @param wiring The block to read, or `null`/`undefined`.
 * @param graphId Graph that holds the node.
 * @param nodeId Node that carries the pin control.
 * @param controlId Pin control id.
 * @returns The stored text, or `''` when this control has no note.
 */
export function readCollectionWiringNote(
    wiring: CollectionWiring | null | undefined,
    graphId: string,
    nodeId: string,
    controlId: string
): string {
    const nodeKey = createCollectionWiringKey(graphId, nodeId);
    const control = normalizeWiringId(controlId);
    if (!nodeKey || !control) {
        return '';
    }

    const notes = isPlainRecord(wiring?.notes) ? wiring.notes : {};
    const controls = notes[nodeKey];
    if (!isPlainRecord(controls)) {
        return '';
    }

    const text = controls[control];
    return typeof text === 'string' ? text : '';
}

/**
 * Build the block with one note set or removed.
 *
 * The input block is never mutated. Blank ids return an unchanged copy instead of throwing, so a
 * view that passes a stale id cannot crash the session. Text that trims to `''` deletes the
 * control key, and a node key left without notes is deleted with it, so an empty block serialises
 * as `{ version: 1, notes: {} }`; the next write recreates the node key.
 *
 * @param wiring The current block, or `null`/`undefined` for an empty one.
 * @param graphId Graph that holds the node.
 * @param nodeId Node that carries the pin control.
 * @param controlId Pin control id.
 * @param text New note text, or blank to clear the note.
 * @returns A new block carrying {@link WIRING_SCHEMA_VERSION}.
 */
export function writeCollectionWiringNote(
    wiring: CollectionWiring | null | undefined,
    graphId: string,
    nodeId: string,
    controlId: string,
    text: string
): CollectionWiring {
    const next = copyCollectionWiring(wiring);
    const nodeKey = createCollectionWiringKey(graphId, nodeId);
    const control = normalizeWiringId(controlId);
    if (!nodeKey || !control) {
        return next;
    }

    const note = normalizeWiringNoteText(typeof text === 'string' ? text : '');
    const controls = next.notes[nodeKey];

    if (!note) {
        if (!controls || !Object.prototype.hasOwnProperty.call(controls, control)) {
            return next;
        }

        delete controls[control];
        if (Object.keys(controls).length === 0) {
            delete next.notes[nodeKey];
        }
        return next;
    }

    next.notes[nodeKey] = { ...(controls ?? {}), [control]: note };
    return next;
}

