// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * Turning a picked file into something a collection may keep and a pane may show.
 *
 * This module sits on a trust boundary: **an imported file is untrusted input, and a stored block is
 * untrusted too**, because a collection can be shared, mailed or downloaded from someone else. So the
 * sanitiser runs twice — once on import, once before the picture is rendered — and it removes every
 * construct that could execute, load another document, or reach the network.
 *
 * Three things leave this module, each used by the view:
 * - the clean markup, stored byte for byte as the block's `svg`;
 * - the drawing's box, read from `viewBox` or the root's width/height, so a fit needs no image load;
 * - the `data:` URL and the download file name, derived from the markup and the stored name.
 *
 * The rules are deliberately short enough to read in one sitting: a parser-based library would be a
 * dependency for a list this size, and `DOMParser`/`XMLSerializer` are exactly the tools the
 * platform gives us.
 */

import { DIAGRAM_MAX_SVG_CHARS } from './collection-diagram.js';

/** The SVG namespace every drawing root must declare. */
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/**
 * Elements removed outright: each one executes code, loads another document or hosts arbitrary
 * content. A drawing element a schematic tool emits must survive, so nothing else is listed.
 */
const UNSAFE_ELEMENT_NAMES: ReadonlySet<string> = new Set([
    'script',
    'foreignobject',
    'iframe',
    'object',
    'embed',
    'audio',
    'video',
    'canvas',
]);

/** Elements that draw nothing once their `href` is gone, so they go with it. */
const HREF_DEPENDENT_ELEMENT_NAMES: ReadonlySet<string> = new Set(['image', 'use']);

/** A `url(...)` reference that is not a same-document fragment reaches outside the file. */
const EXTERNAL_URL_PATTERN = /url\(\s*(?!#)/i;

/** A CSS value that is known to execute or import: neither belongs in a stored drawing. */
const UNSAFE_STYLE_PATTERN = /expression\(|@import/i;

/** A `<style>` block that reaches the network must go, because its rules could fetch a font. */
const STYLE_ELEMENT_NETWORK_PATTERN = /@import|http/i;

/** `width="120"`, `width="120px"` and `width="120mm"` — a percentage is not a size. */
const SIZED_ATTRIBUTE_PATTERN = /^\s*(\d+(?:\.\d+)?|\.\d+)\s*(?:px|mm)?\s*$/i;

/** A stored file name a download may reuse: one base name with an `.svg` suffix. */
const PLAIN_SVG_NAME_PATTERN = /^[\w .-]+\.svg$/i;

/** Longest stored file name a download reuses; a longer one falls back to the title. */
const MAX_DOWNLOAD_NAME_CHARS = 120;

/** Longest title slug a download name is built from. */
const MAX_DOWNLOAD_SLUG_CHARS = 60;

/** Size and origin of the drawing, read from `viewBox` or the root's width/height attributes. */
export interface DiagramSvgBox {
    /** Left edge of the drawing's coordinate system. */
    x: number;
    /** Top edge of the drawing's coordinate system. */
    y: number;
    /** Width of the drawing in its own units. */
    width: number;
    /** Height of the drawing in its own units. */
    height: number;
}

/** Why an import was refused; the view maps each reason to one message. */
export type DiagramSvgRejection = 'empty' | 'too-large' | 'not-svg' | 'parse-error';

/** Outcome of a sanitising pass: either clean markup or one refusal reason. */
export type DiagramSvgResult =
    | { ok: true; svg: string; box: DiagramSvgBox | null; stripped: string[] }
    | { ok: false; reason: DiagramSvgRejection };

/** Options of {@link sanitizeDiagramSvg}. */
export interface SanitizeDiagramSvgOptions {
    /** Largest input accepted, in characters; defaults to the storage cap. */
    maxChars?: number;
}

/**
 * Read the lower-cased local name of an element.
 *
 * The document is parsed as XML, where tag matching is case-sensitive and `foreignObject` keeps its
 * capitals, so every comparison goes through this helper instead of a CSS selector.
 *
 * @param element Element to read.
 * @returns The local name, lower-cased.
 */
function localNameOf(element: Element): string {
    return (element.localName ?? element.nodeName).toLowerCase();
}

/**
 * Collect the root and every descendant element, in document order.
 *
 * A plain walk avoids `querySelectorAll()`, whose tag selectors are case-sensitive in an XML
 * document, and `getElementsByTagName()`, which would have to be called once per name.
 *
 * @param root Element to start from.
 * @returns The root first, then its descendants.
 */
function collectElements(root: Element): Element[] {
    const elements: Element[] = [root];
    for (let index = 0; index < elements.length; index += 1) {
        for (const child of Array.from(elements[index].childNodes)) {
            if (child.nodeType === 1) {
                elements.push(child as Element);
            }
        }
    }
    return elements;
}

/**
 * Remove an element from its parent when it still has one.
 *
 * A descendant of an element removed earlier has no parent any more; skipping it keeps one unsafe
 * wrapper from failing the pass.
 *
 * @param element Element to remove.
 */
function removeElement(element: Element): void {
    element.parentNode?.removeChild(element);
}

/**
 * Tell whether a `href` value stays inside the document.
 *
 * Only a bare fragment (`#grad`) is same-document; `https://…`, `data:…`, `javascript:…` and a
 * relative path all point somewhere else.
 *
 * @param value Attribute value, or `null` when the attribute is absent.
 * @returns True when the value is a fragment reference.
 */
function isFragmentReference(value: string | null): boolean {
    return typeof value === 'string' && value.trim().startsWith('#');
}

/**
 * Apply the attribute rules to one element, recording what was removed.
 *
 * The rules, in one place: no event handler (`on*`), no non-fragment `href`/`xlink:href`, no
 * `url(...)` that is not a fragment, and no `style` carrying `expression(` or `@import`.
 *
 * @param element Element to clean.
 * @param stripped Names of removed constructs, appended to.
 * @returns True when the element itself must go because its only reference was remote.
 */
function sanitizeElementAttributes(element: Element, stripped: string[]): boolean {
    let lostReference = false;

    for (const attribute of Array.from(element.attributes)) {
        const name = attribute.name;
        const lowerName = name.toLowerCase();
        const localName = (attribute.localName ?? name).toLowerCase();
        const value = attribute.value ?? '';

        if (lowerName.startsWith('on')) {
            element.removeAttributeNode(attribute);
            stripped.push(name);
            continue;
        }

        if (localName === 'href') {
            if (!isFragmentReference(value)) {
                element.removeAttributeNode(attribute);
                stripped.push(name);
                lostReference = true;
            }
            continue;
        }

        if (lowerName === 'style') {
            if (UNSAFE_STYLE_PATTERN.test(value) || EXTERNAL_URL_PATTERN.test(value)) {
                element.removeAttributeNode(attribute);
                stripped.push(name);
            }
            continue;
        }

        if (EXTERNAL_URL_PATTERN.test(value)) {
            element.removeAttributeNode(attribute);
            stripped.push(name);
        }
    }

    return lostReference && HREF_DEPENDENT_ELEMENT_NAMES.has(localNameOf(element));
}

/**
 * Read a positive number out of a sizing attribute.
 *
 * @param value Raw attribute value, or `null`.
 * @returns The number, or `null` when the value is not a plain pixel or millimetre size.
 */
function readSizedAttribute(value: string | null): number | null {
    if (typeof value !== 'string') {
        return null;
    }

    const match = SIZED_ATTRIBUTE_PATTERN.exec(value);
    if (!match) {
        return null;
    }

    const size = Number(match[1]);
    return Number.isFinite(size) && size > 0 ? size : null;
}

/**
 * Read the drawing's box from its root element.
 *
 * `viewBox` wins because it is the coordinate system the drawing was authored in; width/height are
 * the fallback a tool emits instead. A value that cannot be read as four finite numbers with a
 * positive extent yields `null`, which the view treats as "fit by the pane alone".
 *
 * @param root The `<svg>` root element.
 * @returns The box, or `null` when the drawing states no usable size.
 */
function readDiagramBox(root: Element): DiagramSvgBox | null {
    const viewBox = root.getAttribute('viewBox');
    if (typeof viewBox === 'string' && viewBox.trim() !== '') {
        const parts = viewBox.trim().split(/[\s,]+/).map(Number);
        if (
            parts.length === 4 &&
            parts.every((part) => Number.isFinite(part)) &&
            parts[2] > 0 &&
            parts[3] > 0
        ) {
            return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
        }
        return null;
    }

    const width = readSizedAttribute(root.getAttribute('width'));
    const height = readSizedAttribute(root.getAttribute('height'));
    if (width === null || height === null) {
        return null;
    }

    return { x: 0, y: 0, width, height };
}

/**
 * Make one imported file safe to keep and safe to show.
 *
 * The order matters: size is checked *before* parsing, because the cap exists so a hostile file
 * cannot make the parser do unbounded work; the root is checked before anything is removed, so a
 * refusal never returns half-cleaned markup; and the result is serialised from the cleaned tree and
 * kept byte for byte, because indentation and line breaks inside `<text>` are drawing content.
 *
 * The pass is idempotent: sanitising its own output returns the same string with an empty `stripped`
 * list, which is what lets the view sanitise a stored block again before rendering it.
 *
 * @param text File text, or anything a caller passed instead.
 * @param options Optional cap override, for tests and for a stricter caller.
 * @returns The clean markup with its box, or the one reason it was refused.
 */
export function sanitizeDiagramSvg(
    text: unknown,
    { maxChars = DIAGRAM_MAX_SVG_CHARS }: SanitizeDiagramSvgOptions = {}
): DiagramSvgResult {
    if (typeof text !== 'string' || text.trim() === '') {
        return { ok: false, reason: 'empty' };
    }

    if (text.length > maxChars) {
        return { ok: false, reason: 'too-large' };
    }

    const document = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (document.getElementsByTagName('parsererror').length > 0) {
        return { ok: false, reason: 'parse-error' };
    }

    const root = document.documentElement;
    if (!root || localNameOf(root) !== 'svg' || root.namespaceURI !== SVG_NAMESPACE) {
        return { ok: false, reason: 'not-svg' };
    }

    const stripped: string[] = [];

    // Elements first, deepest last: removing a wrapper also removes its children, and
    // `removeElement()` skips a child that has already lost its parent.
    for (const element of collectElements(root)) {
        if (!element.parentNode) {
            continue;
        }

        const name = localNameOf(element);
        if (UNSAFE_ELEMENT_NAMES.has(name)) {
            removeElement(element);
            stripped.push(name);
        }
    }

    for (const element of collectElements(root)) {
        if (!element.parentNode) {
            continue;
        }

        const name = localNameOf(element);
        if (name === 'style') {
            if (STYLE_ELEMENT_NETWORK_PATTERN.test(element.textContent ?? '')) {
                removeElement(element);
                stripped.push('style');
            }
            continue;
        }

        if (sanitizeElementAttributes(element, stripped)) {
            removeElement(element);
            stripped.push(name);
        }
    }

    return {
        ok: true,
        svg: new XMLSerializer().serializeToString(root),
        box: readDiagramBox(root),
        stripped: [...new Set(stripped)],
    };
}

/**
 * Build the URL an `<img>` shows the stored markup with.
 *
 * An SVG inside an `<img>` is a separate document: no script runs and no handler fires into this
 * page. The hosted CSP already allows `img-src data:`, so this needs no policy change, and no
 * untrusted markup ever reaches `innerHTML`.
 *
 * @param svg Stored markup, or anything a caller passed instead.
 * @returns The `data:` URL, or `''` when there is no markup to show.
 */
export function formatDiagramDataUrl(svg: unknown): string {
    if (typeof svg !== 'string' || svg === '') {
        return '';
    }

    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Build the name a download must use.
 *
 * A stored `.svg` base name is reused so the file keeps the name the user knows; anything else — a
 * stored path, a foreign suffix, a name that is only the suffix, an over-long name — falls back to a
 * slug of the collection title, and a title that slugs to nothing falls back to
 * `wiring-diagram.svg`.
 *
 * @param collectionTitle Title of the collection, or anything a caller passed instead.
 * @param fileName Stored file name, or anything a caller passed instead.
 * @returns A file name ending in `.svg`.
 */
export function formatDiagramDownloadName(collectionTitle: unknown, fileName: unknown): string {
    if (
        typeof fileName === 'string' &&
        fileName.length <= MAX_DOWNLOAD_NAME_CHARS &&
        PLAIN_SVG_NAME_PATTERN.test(fileName) &&
        fileName.toLowerCase() !== '.svg'
    ) {
        return fileName;
    }

    const slug = (typeof collectionTitle === 'string' ? collectionTitle : '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, MAX_DOWNLOAD_SLUG_CHARS)
        .replace(/-+$/, '');

    return slug === '' ? 'wiring-diagram.svg' : `${slug}.svg`;
}


