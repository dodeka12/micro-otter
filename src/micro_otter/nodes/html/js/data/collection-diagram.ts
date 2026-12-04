// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * The `diagram` block: the user's wiring picture, stored inside the collection document.
 *
 * The block holds one SVG drawing plus the file name it arrived with and a one-line caption. The
 * markup is stored as *text*, not as a data URL and not as a file path: a data URL doubles the size
 * and cannot be read back by a person, and a path or an object URL is dead after a reload and
 * useless in an exported file. The stored string is the picture.
 *
 * This module never parses markup. It decides the *shape* — which keys exist, which values are
 * strings, how large the markup may be — so the collection layer stays importable in a plain Node
 * test. The parser-backed sanitizer lives in `diagram-svg.ts` and runs in the view, on import and
 * again before the picture is shown.
 *
 * {@link normalizeCollectionDiagram} is the single place the shape is decided; the constructor, the
 * deserialiser and `Collection.setDiagram()` all run through it.
 */

/**
 * Version of the `diagram` block shape; bumped only by a breaking change to the block itself.
 */
export const DIAGRAM_SCHEMA_VERSION = 1;

/**
 * Largest markup a collection may store, in characters (256 KiB).
 *
 * All stored collections are parsed into memory at startup today, so the bound is what keeps one
 * record from taxing every load; a record is also handled whole when its collection is opened and
 * when it is exported, so the bound holds whatever the load strategy becomes. A realistic
 * three-part drawing costs on the order of 20–40 KB, so the cap is roughly six times the usual
 * picture rather than a target.
 */
export const DIAGRAM_MAX_SVG_CHARS = 262144;

/** Longest caption the block keeps, in characters; the block is a label, not a description. */
export const DIAGRAM_MAX_CAPTION_CHARS = 200;

/** The keys a stored `diagram` block may carry; anything else is dropped on load. */
const DIAGRAM_KEYS: ReadonlySet<string> = new Set(['version', 'fileName', 'caption', 'svg']);

/** One wiring picture, stored with the collection so an exported collection stays complete. */
export interface CollectionDiagram {
    /** Schema version of this block; always {@link DIAGRAM_SCHEMA_VERSION} once normalized. */
    version: number;
    /** Base file name the markup came in with, or `''`; never a path. */
    fileName: string;
    /** One-line caption the user typed, or `''`. */
    caption: string;
    /** Sanitised SVG markup, or `''` when the collection has no diagram. */
    svg: string;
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
 * Build the empty `diagram` block.
 *
 * A function rather than a shared constant, because a caller may store the result and mutate it.
 *
 * @returns A fresh block at {@link DIAGRAM_SCHEMA_VERSION} with no markup, caption or file name.
 */
export function createEmptyCollectionDiagram(): CollectionDiagram {
    return { version: DIAGRAM_SCHEMA_VERSION, fileName: '', caption: '', svg: '' };
}



/**
 * Normalize the file name the markup arrived with.
 *
 * Only the last path segment is kept, so a value pasted from a file dialog on another machine
 * cannot smuggle a directory into the document; a segment that means "this directory" (`.`, `..`)
 * yields `''`, which is what a block without a usable name stores.
 *
 * @param value Raw file name.
 * @returns The trimmed base name, or `''` when nothing usable is left.
 */
function normalizeDiagramFileName(value: unknown): string {
    if (typeof value !== 'string') {
        return '';
    }

    const segments = value.split(/[\\/]/);
    const base = (segments[segments.length - 1] ?? '').trim();
    return base === '.' || base === '..' ? '' : base;
}

/**
 * Normalize the caption.
 *
 * The caption is single-line by contract because its editor is an `<input>`: line breaks are folded
 * to one space and the result is trimmed and cut at {@link DIAGRAM_MAX_CAPTION_CHARS}. The cut runs
 * *before* the final trim so a caption ending on a space at the cap does not change again on the
 * next pass — the normaliser has to be idempotent.
 *
 * @param value Raw caption.
 * @returns The single-line, trimmed, capped caption, possibly `''`.
 */
function normalizeDiagramCaption(value: unknown): string {
    if (typeof value !== 'string') {
        return '';
    }

    const singleLine = value.replace(/[\r\n]+/g, ' ').trim();
    if (singleLine.length <= DIAGRAM_MAX_CAPTION_CHARS) {
        return singleLine;
    }
    return singleLine.slice(0, DIAGRAM_MAX_CAPTION_CHARS).trim();
}

/**
 * Normalize the markup.
 *
 * A value that is not a string, is blank, exceeds {@link DIAGRAM_MAX_SVG_CHARS} or carries no
 * `<svg` element is dropped, because the block would otherwise hold something no view can draw. A
 * value that passes is returned **byte for byte**: leading indentation and line breaks are content
 * inside `<text>`, so the stored string is never trimmed, reformatted or re-serialised. Trimming is
 * used only to decide whether the markup is empty.
 *
 * @param value Raw markup.
 * @returns The markup as it will be stored, or `''`.
 */
function normalizeDiagramSvg(value: unknown): string {
    if (typeof value !== 'string') {
        return '';
    }

    if (value.trim() === '' || value.length > DIAGRAM_MAX_SVG_CHARS) {
        return '';
    }

    return value.includes('<svg') ? value : '';
}

/**
 * True when the block carries no picture.
 *
 * The only test a caller needs: a block whose markup is blank is the empty block, whatever its
 * caption or file name say.
 *
 * @param diagram The block to test, or `null`/`undefined`.
 * @returns True when the block has no usable markup.
 */
export function isCollectionDiagramEmpty(diagram: CollectionDiagram | null | undefined): boolean {
    return typeof diagram?.svg !== 'string' || diagram.svg.trim() === '';
}

/**
 * Decide the shape of the `diagram` block.
 *
 * The rules are deliberately forgiving: a block that cannot be understood loads as the empty block
 * instead of failing the collection, and every dropped key reports `changed` so the store writes the
 * cleaned shape back once. A block without markup drops its caption and file name too, because a
 * label without a picture would keep a stale name in the record for ever. The function is
 * idempotent — normalizing its own output reports `changed: false` — which is what keeps
 * `fromDataWithRepair()` from reporting a shape upgrade it did not perform.
 *
 * @param value Raw value from a stored record, an import or a caller.
 * @returns The normalized block and whether anything had to change.
 */
export function normalizeCollectionDiagram(value: unknown): {
    diagram: CollectionDiagram;
    changed: boolean;
} {
    const empty = createEmptyCollectionDiagram();
    if (!isPlainRecord(value)) {
        return { diagram: empty, changed: true };
    }

    let changed = false;

    for (const key of Object.keys(value)) {
        if (!DIAGRAM_KEYS.has(key)) {
            changed = true;
        }
    }

    if (value.version !== DIAGRAM_SCHEMA_VERSION) {
        changed = true;
    }

    const fileName = normalizeDiagramFileName(value.fileName);
    if (fileName !== value.fileName) {
        changed = true;
    }

    const caption = normalizeDiagramCaption(value.caption);
    if (caption !== value.caption) {
        changed = true;
    }

    const svg = normalizeDiagramSvg(value.svg);
    if (svg !== value.svg) {
        changed = true;
    }

    if (!svg) {
        if (fileName !== '' || caption !== '') {
            changed = true;
        }
        return { diagram: empty, changed };
    }

    return {
        diagram: { version: DIAGRAM_SCHEMA_VERSION, fileName, caption, svg },
        changed,
    };
}

/**
 * Build a block from the three user-visible fields.
 *
 * The import path calls this; the version is never passed in, so a caller cannot store a block at a
 * version the app does not understand. A blank or unusable `svg` yields the empty block.
 *
 * @param source Markup, file name and caption to normalise.
 * @returns A new block carrying {@link DIAGRAM_SCHEMA_VERSION}.
 */
export function createCollectionDiagram(
    source: { fileName?: unknown; caption?: unknown; svg?: unknown } = {}
): CollectionDiagram {
    return normalizeCollectionDiagram({
        version: DIAGRAM_SCHEMA_VERSION,
        fileName: source.fileName ?? '',
        caption: source.caption ?? '',
        svg: source.svg ?? '',
    }).diagram;
}



/**
 * Copy a block so a caller cannot mutate the stored picture through the returned object.
 *
 * The copy always carries {@link DIAGRAM_SCHEMA_VERSION}, matching the write path: a caller never has
 * to remember the version. A `null`/`undefined` input copies to the empty block, so a caller can
 * pass an optional value straight in.
 *
 * @param diagram The block to copy, or `null`/`undefined` for an empty block.
 * @returns A fresh block.
 */
export function copyCollectionDiagram(
    diagram: CollectionDiagram | null | undefined
): CollectionDiagram {
    if (!isPlainRecord(diagram)) {
        return createEmptyCollectionDiagram();
    }

    return {
        version: DIAGRAM_SCHEMA_VERSION,
        fileName: typeof diagram.fileName === 'string' ? diagram.fileName : '',
        caption: typeof diagram.caption === 'string' ? diagram.caption : '',
        svg: typeof diagram.svg === 'string' ? diagram.svg : '',
    };
}

/**
 * Compare two blocks field by field.
 *
 * Used to suppress a second event and a second save when an edit changes nothing. The markup is
 * compared exactly, because it is stored byte for byte and a whitespace-only difference is a
 * different picture file.
 *
 * @param left First block, or `null`/`undefined`.
 * @param right Second block, or `null`/`undefined`.
 * @returns True when both carry the same version, file name, caption and markup.
 */
export function isSameCollectionDiagram(
    left: CollectionDiagram | null | undefined,
    right: CollectionDiagram | null | undefined
): boolean {
    if (left === right) {
        return true;
    }

    const leftVersion = left?.version ?? DIAGRAM_SCHEMA_VERSION;
    const rightVersion = right?.version ?? DIAGRAM_SCHEMA_VERSION;
    if (leftVersion !== rightVersion) {
        return false;
    }

    return (
        (left?.fileName ?? '') === (right?.fileName ?? '') &&
        (left?.caption ?? '') === (right?.caption ?? '') &&
        (left?.svg ?? '') === (right?.svg ?? '')
    );
}
