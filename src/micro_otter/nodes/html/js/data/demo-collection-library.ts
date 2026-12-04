// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * The pure demo-collection library: parse the catalogue, validate a demo document, decide whether
 * the loaded runtime can host it, and build the collection an insert stores.
 *
 * Nothing here touches the DOM, `fetch` or the workspace — every effect a caller needs is injected
 * — so the whole module is testable in `node:test`. The I/O (two JSON fetches) and the one write
 * (save and activate a collection) live in `core/demo-collection-inserter.ts`.
 *
 * A demo file is an exported collection (`Collection.toData()`), so the graph payload is validated
 * by the `Collection` deserialiser plus the structural checks here, and never by a second schema
 * that could drift away from it. What the shelf says about a demo — its title, tags and author — is
 * read from that same document, so a demo has one description, written once by its author.
 */

import { Collection, normalizeCollectionMetadata } from './collection.js';
import type { CollectionMetadata } from './collection.js';

/**
 * The parsed demo catalogue: which files under `graphs/demo/` this build ships.
 *
 * The list is generated from the folder (`tools/generate-demo-catalog.mjs`), so the folder is the
 * only place a demo is added or removed. It carries no presentation text: a shelf row's title,
 * tags and author are the demo's own Collection Settings, read from the document itself.
 */
export interface DemoCatalog {
    /** Catalogue shape version; only `2` is understood. */
    schemaVersion: 2;
    /** File name the welcome dialog offers, or `null` when the folder ships no demo. */
    starter: string | null;
    /** Accepted demo file names, in catalogue order. */
    demos: string[];
}

/**
 * A demo document: an exported collection, typed shallowly on purpose.
 *
 * `graphs` is validated by the `Collection` deserialiser and by {@link parseDemoDocument}, and
 * `history`, `metadata` and `verifiedRun` are carried only because a verbatim export has them —
 * the insert replaces the id, the version and the `history`/`verifiedRun` records. The `metadata`
 * block is kept, because the author wrote the description, tags and attribution the user should
 * see; only its `source` line is replaced by the provenance note.
 */
export interface DemoCollectionDocument {
    /** Author's collection id; replaced by the insert. */
    id: string;
    /** The demo's own title; the insert keeps it unless it is empty. */
    title: string;
    /** Device target the demo was authored for. */
    targetId: string;
    /** Device runtime the demo was authored for. */
    deviceRuntimeId: string;
    /** Author's version record; replaced by the insert. */
    version: Record<string, unknown>;
    /** Graphs and their nodes, in the export shape. */
    graphs: Array<Record<string, unknown>>;
    /** Index of the graph the author left active. */
    activeGraphIdx: number;
    /** Author's undo stack; dropped by the insert. */
    history?: unknown;
    /** The demo's own Collection Settings, already normalised by {@link parseDemoDocument}. */
    metadata: CollectionMetadata;
    /** Author's confirmed-run record; dropped by the insert. */
    verifiedRun?: unknown;
}

/**
 * Why a demo cannot be inserted into the loaded runtime.
 */
export interface DemoCompatibilityIssue {
    /**
     * Machine-readable reason; the picker localises it as `demo.issue.<code>`. `document-invalid`
     * is raised by the inserter for a document that cannot be fetched or parsed at all.
     */
    code: 'runtime-missing' | 'target-missing' | 'node-type-missing' | 'document-invalid';
    /** Ids the reason is about, or the parser problems for `document-invalid`. */
    detail: string;
    /** Unknown node type ids, for `node-type-missing` only. */
    nodeTypes?: string[];
}

/**
 * What the caller can tell the library about the loaded runtime.
 */
export interface DemoCompatibilityProbe {
    /** Whether a runtime with this id is loaded. */
    runtimeAvailable(runtimeId: string): boolean;
    /** Whether the runtime offers this target. */
    targetAvailable(runtimeId: string, targetId: string): boolean;
    /** Whether the runtime resolves this node type id. */
    nodeTypeAvailable(runtimeId: string, nodeTypeId: string): boolean;
}

/** File extension a demo document carries. */
const DEMO_FILE_EXTENSION = '.json';

/** Trailing `(<n>)` a duplicate-title counter adds. */
const TITLE_COUNTER_PATTERN = /\s*\(\d+\)$/;

/**
 * Whether a value is a plain object we can read keys from.
 *
 * @param value - Candidate.
 * @returns True for a non-null, non-array object.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Read a trimmed, non-empty string.
 *
 * @param value - Candidate.
 * @returns The trimmed string, or `''`.
 */
function readString(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

/**
 * Turn a demo file name into a readable title.
 *
 * This is the fallback for a demo whose document cannot be read, and for a document whose author
 * left the title empty: `weather-board.json` reads `Weather board`. A name the catalogue accepted is
 * never empty, so a broken file still gets a labelled row instead of a blank one.
 *
 * @param fileName - Sibling file name such as `weather-board.json`.
 * @returns The humanised stem, or `''` for an empty name.
 */
export function demoTitleFromFileName(fileName: string): string {
    const stem = readString(fileName)
        .replace(/\.json$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim();
    return stem ? stem.charAt(0).toUpperCase() + stem.slice(1) : '';
}

/**
 * Whether a demo file name is a plain sibling name this catalogue may point at.
 *
 * Rejected: a path separator, a parent reference, an absolute path, and anything but `.json`, so a
 * catalogue can never make the loader read outside the demo folder.
 *
 * @param value - Candidate file name.
 * @returns True when the name is a plain sibling `.json` name.
 */
function isSiblingJsonFileName(value: string): boolean {
    return (
        value.length > DEMO_FILE_EXTENSION.length &&
        value.endsWith(DEMO_FILE_EXTENSION) &&
        !value.includes('/') &&
        !value.includes('\\') &&
        !value.includes('..') &&
        !/^[a-zA-Z]:/.test(value)
    );
}

/**
 * Parse a demo catalogue.
 *
 * Never throws: a file name that is not a plain sibling `.json` name, or a repeat of one already
 * listed, is dropped and described in one `problems` string, so one bad line cannot hide the shelf.
 * A `starter` that names no listed demo is reported and resolved to `null`, because a welcome dialog
 * with nothing to offer is still a working app. A catalogue whose `schemaVersion` is not `2`, or
 * whose `demos` is not a list, yields an empty catalogue.
 *
 * The catalogue is generated from the demo folder, so these problems describe a file that was
 * trimmed or hand-edited — not an authoring mistake, which the generator prevents.
 *
 * @param raw - Parsed `catalog.json`.
 * @returns The accepted catalogue and one problem per dropped line.
 */
export function parseDemoCatalog(raw: unknown): { catalog: DemoCatalog; problems: string[] } {
    const problems: string[] = [];
    const empty: DemoCatalog = { schemaVersion: 2, starter: null, demos: [] };

    if (!isRecord(raw)) {
        problems.push('catalogue is not an object');
        return { catalog: empty, problems };
    }
    if (raw.schemaVersion !== 2) {
        problems.push(`catalogue schemaVersion '${String(raw.schemaVersion)}' is not 2`);
        return { catalog: empty, problems };
    }
    if (!Array.isArray(raw.demos)) {
        problems.push('catalogue demos is not a list');
        return { catalog: empty, problems };
    }

    const demos: string[] = [];
    const seen = new Set<string>();

    raw.demos.forEach((candidate, index) => {
        if (typeof candidate !== 'string') {
            problems.push(`demo #${index}: file name is not a string`);
            return;
        }

        const file = candidate.trim();
        if (!isSiblingJsonFileName(file)) {
            problems.push(`demo #${index}: file '${file}' must be a plain sibling .json name`);
            return;
        }
        if (seen.has(file)) {
            problems.push(`demo '${file}': duplicate file`);
            return;
        }

        seen.add(file);
        demos.push(file);
    });

    let starter: string | null = null;
    if (raw.starter !== null && raw.starter !== undefined) {
        const declared = readString(raw.starter);
        if (seen.has(declared)) {
            starter = declared;
        } else {
            problems.push(`starter '${declared}' is not a listed demo`);
        }
    }

    return { catalog: { schemaVersion: 2, starter, demos }, problems };
}

/**
 * Validate the structural contract of one demo graph.
 *
 * The node-id and connection checks live here rather than in the deserialiser because
 * `Collection.fromData()` silently drops a connection that names an unknown node — a hand-edited
 * demo would otherwise insert as a graph with missing wires and no error. Node *types* and control
 * ids stay out: they depend on the loaded runtime, so {@link checkDemoCompatibility} decides them.
 *
 * @param graph - Candidate graph.
 * @param label - Graph label for problem strings.
 * @param seenGraphIds - Graph ids already used by the document.
 * @param problems - Collector for problem strings.
 */
function validateDemoGraph(
    graph: unknown,
    label: string,
    seenGraphIds: Set<string>,
    problems: string[]
): void {
    if (!isRecord(graph)) {
        problems.push(`${label} is not an object`);
        return;
    }

    const graphId = readString(graph.id);
    if (!graphId) {
        problems.push(`${label} has no id`);
    } else if (seenGraphIds.has(graphId)) {
        problems.push(`duplicate graph id '${graphId}'`);
    } else {
        seenGraphIds.add(graphId);
    }

    const nodeIds = new Set<string>();
    const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
    nodes.forEach((node, index) => {
        const nodeId = isRecord(node) ? readString(node.id) : '';
        if (!nodeId) {
            problems.push(`${label}: node #${index} has no id`);
            return;
        }
        if (nodeIds.has(nodeId)) {
            problems.push(`${label}: duplicate node id '${nodeId}'`);
            return;
        }
        nodeIds.add(nodeId);
    });

    const connections = Array.isArray(graph.connections) ? graph.connections : [];
    connections.forEach((connection, index) => {
        if (!isRecord(connection)) {
            problems.push(`${label}: connection #${index} is not an object`);
            return;
        }
        ['fromNode', 'toNode'].forEach((end) => {
            const nodeId = readString(connection[end]);
            if (!nodeIds.has(nodeId)) {
                problems.push(`${label}: connection #${index} names unknown node '${nodeId}'`);
            }
        });
    });
}

/**
 * Validate a demo document before it is built into a collection.
 *
 * Rejects a non-object, a missing or non-list `graphs`, an empty graph list, duplicate graph ids, a
 * node without an id, two nodes sharing an id inside one graph, a connection naming no node of its
 * graph, a non-integer or out-of-range `activeGraphIdx`, and a `targetId` or `deviceRuntimeId` that
 * is not a non-empty string. Never throws.
 *
 * The demo's own `metadata` block is normalised here, once, so the shelf and the inserted copy read
 * one already-sanitised block: the description, the tags and the attribution the author wrote. A
 * document without a usable block reads as the empty block rather than being refused, because the
 * shelf can still show the demo under its file name.
 *
 * @param raw - Parsed demo document.
 * @returns The document, or `null` plus the problems that rejected it.
 */
export function parseDemoDocument(raw: unknown): {
    document: DemoCollectionDocument | null;
    problems: string[];
} {
    const problems: string[] = [];

    if (!isRecord(raw)) {
        return { document: null, problems: ['document is not an object'] };
    }

    const graphs = Array.isArray(raw.graphs) ? raw.graphs : null;
    if (!graphs) {
        problems.push("document has no 'graphs' list");
    } else if (graphs.length === 0) {
        problems.push('document has no graphs');
    }

    const targetId = readString(raw.targetId);
    if (!targetId) {
        problems.push("'targetId' must be a non-empty string");
    }

    const deviceRuntimeId = readString(raw.deviceRuntimeId);
    if (!deviceRuntimeId) {
        problems.push("'deviceRuntimeId' must be a non-empty string");
    }

    const seenGraphIds = new Set<string>();
    if (graphs) {
        graphs.forEach((graph, index) => {
            validateDemoGraph(graph, `graph #${index}`, seenGraphIds, problems);
        });
    }

    const activeGraphIdx = raw.activeGraphIdx;
    const graphCount = graphs ? graphs.length : 0;
    if (
        !Number.isInteger(activeGraphIdx) ||
        (activeGraphIdx as number) < 0 ||
        (activeGraphIdx as number) >= graphCount
    ) {
        problems.push(`'activeGraphIdx' ${String(activeGraphIdx)} is outside the graph list`);
    }

    if (problems.length > 0 || !graphs) {
        return { document: null, problems };
    }

    return {
        document: {
            id: readString(raw.id),
            title: readString(raw.title),
            targetId,
            deviceRuntimeId,
            version: isRecord(raw.version) ? raw.version : {},
            graphs: graphs as Array<Record<string, unknown>>,
            activeGraphIdx: activeGraphIdx as number,
            history: raw.history,
            metadata: normalizeCollectionMetadata(raw.metadata).metadata,
            verifiedRun: raw.verifiedRun,
        },
        problems,
    };
}

/**
 * Decide whether the loaded runtime can host a demo.
 *
 * Compatibility is decided by what the data needs, never by an app-version string: the runtime must
 * be loaded, the target must exist for it, and every node type in every graph must resolve through
 * it. A missing runtime returns that one issue, because nothing else can be probed without it.
 *
 * @param options - The demo document and the probe the caller built from the live app.
 * @returns The issues, empty when the demo is insertable.
 */
export function checkDemoCompatibility({
    document,
    probe,
}: {
    document: DemoCollectionDocument;
    probe: DemoCompatibilityProbe;
}): DemoCompatibilityIssue[] {
    const issues: DemoCompatibilityIssue[] = [];

    if (!probe.runtimeAvailable(document.deviceRuntimeId)) {
        issues.push({ code: 'runtime-missing', detail: document.deviceRuntimeId });
        return issues;
    }

    if (!probe.targetAvailable(document.deviceRuntimeId, document.targetId)) {
        issues.push({ code: 'target-missing', detail: document.targetId });
    }

    const unknownNodeTypes: string[] = [];
    document.graphs.forEach((graph) => {
        const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
        nodes.forEach((node) => {
            const typeId = isRecord(node) ? readString(node.type) : '';
            if (!typeId || unknownNodeTypes.includes(typeId)) {
                return;
            }
            if (!probe.nodeTypeAvailable(document.deviceRuntimeId, typeId)) {
                unknownNodeTypes.push(typeId);
            }
        });
    });

    if (unknownNodeTypes.length > 0) {
        issues.push({
            code: 'node-type-missing',
            detail: unknownNodeTypes.join(', '),
            nodeTypes: unknownNodeTypes,
        });
    }

    return issues;
}

/**
 * Build the collection an insert stores.
 *
 * The record is assembled as data and loaded through `Collection.fromDataWithRepair()` — exactly
 * as an import is — so a demo meets the same reader as a user's file and inherits any migration the
 * reader performs. Graph ids and node type ids pass through untouched, because a placed
 * function-call node's type id encodes its graph id; five keys are replaced:
 *
 * - `id` — the caller's fresh collection id;
 * - `title` — the demo's own title, or the caller's file-name fallback when the author left it empty;
 * - `version` — the fresh `0.0.0` a new collection starts at;
 * - `history` — dropped, because an undo stack binds to the collection it was recorded in;
 * - `verifiedRun` — dropped, because the record is the author's evidence, not the user's;
 * - `metadata.source` — replaced by the provenance note, because the copy's history starts on the
 *   shelf; every other metadata field is the author's own, as the user sees it on the shelf.
 *
 * Repairs the loader reports are applied and are not an error: {@link parseDemoDocument} has
 * already rejected the structural defects a repair could mask, so this function never throws for a
 * document the parser accepted.
 *
 * @param options - Parsed document, resolved title, fresh id and provenance note.
 * @returns The collection to save and activate.
 */
export function buildDemoCollection({
    document,
    title,
    collectionId,
    defaultSource,
}: {
    document: DemoCollectionDocument;
    title: string;
    collectionId: string;
    defaultSource: string;
}): Collection {
    const metadata = normalizeCollectionMetadata({
        ...document.metadata,
        source: defaultSource || document.metadata.source,
    }).metadata;

    const record: Record<string, unknown> = {
        ...document,
        id: collectionId,
        title,
        version: undefined,
        history: undefined,
        verifiedRun: null,
        metadata,
    };

    return Collection.fromDataWithRepair(record).collection;
}

/**
 * Choose a collection title that does not collide with an existing one.
 *
 * A demo insert never overwrites or renames an existing collection, so a taken title gets a counter
 * (`Basics`, `Basics (2)`, `Basics (3)`). A base title that itself ends in `(<n>)` is reduced to its
 * stem first, so inserting a demo literally titled `Basics (2)` continues the same series instead of
 * producing `Basics (2) (2)`.
 *
 * @param baseTitle - Title the caller wants.
 * @param existingTitles - Titles already in the collection manager.
 * @returns The base title when free, otherwise the first free `"<stem> (n)"` for `n >= 2`.
 */
export function nextFreeCollectionTitle(baseTitle: string, existingTitles: string[]): string {
    const base = typeof baseTitle === 'string' ? baseTitle.trim() : '';
    if (!base) {
        return base;
    }

    const taken = new Set(
        (Array.isArray(existingTitles) ? existingTitles : [])
            .map((title) => (typeof title === 'string' ? title.trim() : ''))
            .filter((title) => title.length > 0)
    );

    if (!taken.has(base)) {
        return base;
    }

    const stem = base.replace(TITLE_COUNTER_PATTERN, '').trim() || base;
    for (let counter = 2; counter < Number.MAX_SAFE_INTEGER; counter += 1) {
        const candidate = `${stem} (${counter})`;
        if (!taken.has(candidate)) {
            return candidate;
        }
    }

    return `${stem} (${taken.size + 1})`;
}
