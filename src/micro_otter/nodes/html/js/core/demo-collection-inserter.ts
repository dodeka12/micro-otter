// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * The demo-collection inserter: the only place that fetches a demo and the only place that writes
 * one.
 *
 * It wraps the pure demo library (`data/demo-collection-library.ts`) with the three effects that
 * library must not have — fetching two JSON documents, probing the live runtime, and saving and
 * activating the new collection — so the parse/build rules stay testable without a DOM.
 *
 * The catalogue is a generated list of file names, so a demo is addressed by its file name
 * (`welcome.json`) throughout: the picker reports it, `insert()` takes it, and the shelf row keeps
 * it. Everything the row says about the demo comes from the demo's own document, read once and
 * reused for the compatibility verdict.
 *
 * **Write guarantee:** {@link DemoCollectionInserter.insert} reads and validates everything before
 * it touches the store. An unknown file, an unreadable document, or an incompatible demo throws a
 * {@link DemoInsertError} and leaves no collection behind.
 */

import { Collection } from '../data/collection.js';
import {
    buildDemoCollection,
    checkDemoCompatibility,
    demoTitleFromFileName,
    nextFreeCollectionTitle,
    parseDemoCatalog,
    parseDemoDocument,
} from '../data/demo-collection-library.js';
import type {
    DemoCatalog,
    DemoCollectionDocument,
    DemoCompatibilityIssue,
    DemoCompatibilityProbe,
} from '../data/demo-collection-library.js';
import { generateUuidV4 } from '../data/uuid.js';
import { createLogger } from './log.js';

/** Folder the manifest names when it is missing or unusable. */
const FALLBACK_GRAPHS_PATH = 'graphs';

/** Default device root the app serves the `device` tree from. */
const DEFAULT_BASE_URL = '/device';

/** Project logger for this module; silent until the class is registered. */
const logEvent = createLogger('DemoCollectionInserter');

/**
 * The slice of `CollectionManager` an insert needs.
 */
export interface DemoCollectionStoreLike {
    /** The loaded collections, keyed by id. */
    getCollections(): Map<string, Collection>;
    /** Persist a collection and publish it in the manager. */
    saveCollection(collection: Collection): Promise<void>;
    /** Make a saved collection the active one. */
    setActiveCollectionId(collectionId: string | null): void;
}

/**
 * Everything the inserter needs from the live app.
 */
export interface DemoCollectionInserterOptions {
    /** Where a loaded collection is stored and activated. */
    collectionManager: DemoCollectionStoreLike;
    /** Compatibility probe built from the loaded runtime catalogue. */
    probe: DemoCompatibilityProbe;
    /** Localised provenance note written into the inserted copy's `metadata.source`. */
    defaultSource: (title: string) => string;
    /** Fetches and parses one URL; defaults to `fetch` plus `response.json()`. */
    fetchJson?: (url: string) => Promise<unknown>;
    /** Generates the collection id of an insert; defaults to `generateUuidV4`. */
    generateCollectionId?: () => string;
    /** Root the `device` tree is served from; defaults to `/device`. */
    baseUrl?: string;
}

/**
 * Why a demo could not be inserted.
 *
 * `issues` carries the compatibility verdict when the demo does not fit the loaded runtime, and one
 * or more problem strings when the catalogue entry or the document itself is unusable.
 */
export class DemoInsertError extends Error {
    /** Compatibility issues, or the parser problems that refused the demo. */
    readonly issues: DemoCompatibilityIssue[] | string[];

    /**
     * @param message - Developer-facing description of the refusal.
     * @param issues - Compatibility issues, or parser problems.
     */
    constructor(message: string, issues: DemoCompatibilityIssue[] | string[]) {
        super(message);
        this.name = 'DemoInsertError';
        this.issues = issues;
    }
}

/**
 * One row of the demo shelf.
 *
 * Every field but `starter` and `issues` is the demo's own: the file name is the catalogue's, the
 * title, tags and attribution are read from the document. A document that cannot be read still gets
 * a row — the title falls back to the humanised file name — because a demo that vanishes from the
 * shelf is harder to diagnose than one with a visible reason.
 */
export interface DemoCollectionListItem {
    /** Sibling file name of the demo document; the value `insert()` takes. */
    file: string;
    /** The demo's own title, or the humanised file name when it has none. */
    title: string;
    /** The demo's own tags, as written. */
    tags: string[];
    /** Attribution the inserted copy will record. */
    attribution: { author: string; licence: string; licenceUrl: string };
    /** Whether the welcome dialog offers this demo. */
    starter: boolean;
    /** Why the demo is not insertable; empty means it is. */
    issues: DemoCompatibilityIssue[];
}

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
 * One demo document as loaded, with the problems that refused it.
 */
interface LoadedDemoDocument {
    /** The parsed document, or `null` when it could not be used. */
    document: DemoCollectionDocument | null;
    /** Why the document was refused; empty when `document` is set. */
    problems: string[];
}

/**
 * Fetch and parse one URL, throwing on a transport or parse failure.
 *
 * @param url - Absolute or root-relative URL.
 * @returns The parsed JSON.
 */
async function defaultFetchJson(url: string): Promise<unknown> {
    const fetchImpl = (globalThis as { fetch?: typeof fetch }).fetch;
    if (typeof fetchImpl !== 'function') {
        throw new Error('fetch is not available');
    }

    const response = await fetchImpl(url, { cache: 'no-store' });
    if (!response || !response.ok) {
        throw new Error(`request for '${url}' failed with ${String(response?.status)}`);
    }
    return response.json();
}

/**
 * Insert a demo collection and read the demo shelf.
 *
 * The inserter owns the three effects the library must not have: fetching the catalogue and the
 * demo documents, probing the live runtime, and saving and activating the one collection an insert
 * produces. Nothing is written before every check has passed, so a refused insert leaves no record
 * behind; {@link insert} states that guarantee at its call site.
 */
export class DemoCollectionInserter {
    #collectionManager: DemoCollectionStoreLike;
    #probe: DemoCompatibilityProbe;
    #defaultSource: (title: string) => string;
    #fetchJson: (url: string) => Promise<unknown>;
    #generateCollectionId: () => string;
    #baseUrl: string;
    #demoBaseUrl: string | null = null;
    #catalog: DemoCatalog | null = null;
    #catalogLoaded = false;
    #documents = new Map<string, LoadedDemoDocument>();

    /**
     * @param options - Store, probe and optional I/O overrides.
     */
    constructor({
        collectionManager,
        probe,
        defaultSource,
        fetchJson = defaultFetchJson,
        generateCollectionId = generateUuidV4,
        baseUrl = DEFAULT_BASE_URL,
    }: DemoCollectionInserterOptions) {
        this.#collectionManager = collectionManager;
        this.#probe = probe;
        this.#defaultSource = defaultSource;
        this.#fetchJson = fetchJson;
        this.#generateCollectionId = generateCollectionId;
        this.#baseUrl = baseUrl.replace(/\/+$/, '');
    }

    /**
     * Load the demo catalogue once.
     *
     * The manifest supplies `graphsPath`; a missing, unparsable or unusable manifest falls back to
     * `graphs`. Never throws: a failed or invalid fetch resolves `null` and logs
     * `demo-catalog-unavailable`, because the welcome dialog calls this during startup and a broken
     * catalogue must never keep the editor from starting. A successful load is cached for the
     * instance's lifetime; a failure is retried by the next call, so a backend that was not ready yet
     * does not disable the shelf for the session.
     *
     * @returns The catalogue, or `null` when it could not be read.
     */
    async loadCatalog(): Promise<DemoCatalog | null> {
        if (this.#catalogLoaded) {
            return this.#catalog;
        }

        const baseUrl = await this.#resolveDemoBaseUrl();
        const url = `${baseUrl}/catalog.json`;
        const raw = await this.#fetchJsonSafe(url, 'demo-catalog-unavailable');
        if (raw === null) {
            return null;
        }

        const { catalog, problems } = parseDemoCatalog(raw);
        problems.forEach((problem) => {
            logEvent('demo-catalog-entry-dropped', 'warn', { url, problem });
        });

        this.#catalog = catalog;
        this.#catalogLoaded = true;
        return catalog;
    }

    /**
     * Read the demo shelf.
     *
     * One item per catalogue file name, in catalogue order. The document is already fetched for the
     * compatibility verdict, so the row's title, tags and attribution come from it at no extra
     * request. A document that cannot be fetched or parsed is reported as a row with the humanised
     * file name and a single `document-invalid` issue instead of being dropped, so the shelf stays
     * stable and the reason stays visible. Never throws for a broken catalogue or document.
     *
     * @returns The shelf rows; empty when the catalogue could not be read.
     */
    async listDemos(): Promise<DemoCollectionListItem[]> {
        const catalog = await this.loadCatalog();
        if (!catalog) {
            return [];
        }

        return Promise.all(
            catalog.demos.map(async (file) => {
                const { document, problems } = await this.#loadDocument(file);
                const issues: DemoCompatibilityIssue[] = document
                    ? checkDemoCompatibility({ document, probe: this.#probe })
                    : [{ code: 'document-invalid', detail: problems.join('; ') }];

                return {
                    file,
                    title: document?.title || demoTitleFromFileName(file),
                    tags: document ? [...document.metadata.tags] : [],
                    attribution: {
                        author: document?.metadata.author ?? '',
                        licence: document?.metadata.licence ?? '',
                        licenceUrl: document?.metadata.licenceUrl ?? '',
                    },
                    starter: file === catalog.starter,
                    issues,
                };
            })
        );
    }

    /**
     * Insert one demo as a new collection and activate it.
     *
     * Runs in this order and writes nothing before the last step: find the file name in the catalogue
     * (unknown name → {@link DemoInsertError} with one problem string), fetch and parse its document
     * ({@link DemoInsertError} naming the parser's problems), check compatibility
     * ({@link DemoInsertError} carrying the issues), build the collection with a title that does not
     * collide with an existing one, then save and activate it. A refusal therefore never leaves a
     * record behind.
     *
     * @param demoFile - Catalogue file name of the demo to insert.
     * @returns The saved, now active collection.
     * @throws {DemoInsertError} When the file is not in the catalogue, the document is unusable, or
     *   the demo does not fit the loaded runtime.
     */
    async insert(demoFile: string): Promise<Collection> {
        const catalog = await this.loadCatalog();
        const fileName = typeof demoFile === 'string' ? demoFile.trim() : '';
        if (!catalog || !catalog.demos.includes(fileName)) {
            throw new DemoInsertError(`Unknown demo '${fileName}'`, [`unknown demo '${fileName}'`]);
        }

        const { document, problems } = await this.#loadDocument(fileName);
        if (!document) {
            throw new DemoInsertError(`Demo '${fileName}' could not be read`, problems);
        }

        const issues = checkDemoCompatibility({ document, probe: this.#probe });
        if (issues.length > 0) {
            throw new DemoInsertError(`Demo '${fileName}' does not fit the loaded runtime`, issues);
        }

        const existingTitles = Array.from(this.#collectionManager.getCollections().values()).map(
            (collection) => collection.getTitle()
        );
        const title = document.title || demoTitleFromFileName(fileName);
        const collection = buildDemoCollection({
            document,
            title,
            collectionId: this.#generateCollectionId(),
            defaultSource: this.#defaultSource(title),
        });

        // A demo never overwrites or renames an existing collection; the counter is computed at
        // insert time from the titles the manager already holds. `setTitle` does not touch the
        // version, so the copy still starts at the clean `0.0.0` the builder produced.
        const uniqueTitle = nextFreeCollectionTitle(
            collection.getTitle(),
            existingTitles
        );
        if (uniqueTitle !== collection.getTitle()) {
            collection.setTitle(uniqueTitle);
        }

        await this.#collectionManager.saveCollection(collection);
        this.#collectionManager.setActiveCollectionId(collection.getId());
        return collection;
    }

    /**
     * Resolve and cache the URL folder the catalogue and its documents live in.
     *
     * The folder is `<baseUrl>/<graphsPath>/demo`, where `graphsPath` comes from the device
     * manifest. A manifest that cannot be read, or whose `graphsPath` is not a usable string, falls
     * back to `graphs` — the folder the shipped tree always uses.
     *
     * @returns The folder URL, without a trailing slash.
     */
    async #resolveDemoBaseUrl(): Promise<string> {
        if (this.#demoBaseUrl !== null) {
            return this.#demoBaseUrl;
        }

        const manifest = await this.#fetchJsonSafe(
            `${this.#baseUrl}/manifest.json`,
            'demo-manifest-unavailable'
        );
        const declaredPath = isRecord(manifest) ? manifest.graphsPath : null;
        const graphsPath =
            typeof declaredPath === 'string' && declaredPath.trim()
                ? declaredPath.trim().replace(/^\/+|\/+$/g, '')
                : FALLBACK_GRAPHS_PATH;

        this.#demoBaseUrl = `${this.#baseUrl}/${graphsPath}/demo`;
        return this.#demoBaseUrl;
    }

    /**
     * Load and parse one demo document, caching a successful load.
     *
     * A failed fetch or a rejected document is not cached, so a later call retries instead of
     * pinning a transient failure onto the shelf for the session.
     *
     * @param file - Catalogue file name of the document.
     * @returns The document, or `null` plus the problems that refused it.
     */
    async #loadDocument(file: string): Promise<LoadedDemoDocument> {
        const cached = this.#documents.get(file);
        if (cached) {
            return cached;
        }

        const baseUrl = await this.#resolveDemoBaseUrl();
        const url = `${baseUrl}/${file}`;
        const raw = await this.#fetchJsonSafe(url, 'demo-document-unavailable');
        if (raw === null) {
            return { document: null, problems: [`'${file}' could not be fetched`] };
        }

        const { document, problems } = parseDemoDocument(raw);
        problems.forEach((problem) => {
            logEvent('demo-document-rejected', 'warn', { url, problem });
        });
        if (!document) {
            return { document: null, problems };
        }

        const loaded: LoadedDemoDocument = { document, problems: [] };
        this.#documents.set(file, loaded);
        return loaded;
    }

    /**
     * Fetch and parse one URL, reporting a failure instead of throwing.
     *
     * @param url - URL to read.
     * @param reason - Log reason used when the read fails.
     * @returns The parsed JSON, or `null` when the read failed.
     */
    async #fetchJsonSafe(url: string, reason: string): Promise<unknown> {
        try {
            const value = await this.#fetchJson(url);
            if (value === null || value === undefined) {
                throw new Error('response was empty');
            }
            return value;
        } catch (error) {
            logEvent(reason, 'warn', {
                url,
                error: error instanceof Error ? error.message : String(error),
            });
            return null;
        }
    }
}
