// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
// The demo inserter: the only I/O around the pure library. No DOM, no real network, no real store.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    DemoCollectionInserter,
    DemoInsertError,
} from '../../src/micro_otter/nodes/html/js/core/demo-collection-inserter.js';
import { logger } from '../../src/micro_otter/nodes/html/js/core/log.js';

const BASE_URL = '/device';

/** A graph payload with the fields the parser reads. */
function graph(id, nodes, connections = []) {
    return { id, nodes, connections };
}

/** A node payload with the fields the parser and the probe read. */
function node(id, type) {
    return { id: String(id), type };
}

/**
 * A valid demo document, carrying its own Collection Settings.
 * @param {object} [overrides] - Fields to replace.
 * @returns {object} The demo document.
 */
function demoDocument(overrides = {}) {
    return {
        id: 'author-collection-id',
        title: 'Basics',
        targetId: 'generic_micropython',
        deviceRuntimeId: 'general',
        version: { major: 1, minor: 0, patch: 0, dirty: { major: false, minor: false, patch: false } },
        graphs: [
            graph(
                'graph-1',
                [node(1, 'core.const'), node(2, 'core.print')],
                [{ fromNode: '1', fromIndex: 0, toNode: '2', toIndex: 2 }]
            ),
        ],
        activeGraphIdx: 0,
        metadata: {
            description: 'A demo.',
            tags: ['led'],
            author: 'Micro-Otter project',
            licence: 'GPL-3.0-only',
            licenceUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
            source: '',
        },
        ...overrides,
    };
}

/**
 * A demo catalogue listing the demo documents a build ships.
 * @param {string[]} demos - Demo file names.
 * @param {string|null} [starter] - Starter file name; the first demo by default.
 * @returns {object} The catalogue record.
 */
function catalog(demos, starter = demos[0] ?? null) {
    return { schemaVersion: 2, starter, demos };
}

/** A fake `fetchJson` that records the URLs it was asked for. */
function fetcher(documents) {
    const urls = [];
    const fetchJson = async (url) => {
        urls.push(url);
        if (!(url in documents)) {
            throw new Error(`request for '${url}' failed with 404`);
        }
        const value = documents[url];
        return typeof value === 'function' ? value() : value;
    };
    return { urls, fetchJson };
}

/** A fake store that mirrors `CollectionManager`'s ordering contract. */
function store() {
    const collections = new Map();
    const writes = [];
    const state = { activeId: null };

    return {
        collections,
        writes,
        state,
        getCollections: () => collections,
        saveCollection: async (collection) => {
            writes.push(collection);
            collections.set(collection.getId(), collection);
        },
        setActiveCollectionId: (collectionId) => {
            if (collectionId && !collections.has(collectionId)) {
                throw new Error(`Collection id "${collectionId}" does not exist`);
            }
            state.activeId = collectionId;
        },
    };
}

/** The device endpoints every test needs. */
function deviceDocuments(overrides = {}) {
    return {
        [`${BASE_URL}/manifest.json`]: { version: '1.0.0', graphsPath: 'graphs' },
        [`${BASE_URL}/graphs/demo/catalog.json`]: catalog(['basics.json']),
        [`${BASE_URL}/graphs/demo/basics.json`]: demoDocument(),
        ...overrides,
    };
}

/** Build an inserter over the given fakes. */
function inserter({ documents = deviceDocuments(), probe = {}, storeLike = store() } = {}) {
    const { urls, fetchJson } = fetcher(documents);
    let generated = 0;
    const instance = new DemoCollectionInserter({
        collectionManager: storeLike,
        probe: {
            runtimeAvailable: () => true,
            targetAvailable: () => true,
            nodeTypeAvailable: () => true,
            ...probe,
        },
        defaultSource: (title) => `Based on the ${title} demo`,
        fetchJson,
        // A deterministic id per call, so two inserts never collide.
        generateCollectionId: () => {
            generated += 1;
            return `33333333-3333-4333-8333-${String(generated).padStart(12, '0')}`;
        },
        baseUrl: BASE_URL,
    });

    return { instance, urls, storeLike };
}

describe('DemoCollectionInserter.loadCatalog', () => {
    it('reads the manifest first and honours its graphsPath', async () => {
        const documents = deviceDocuments();
        documents[`${BASE_URL}/manifest.json`] = { graphsPath: 'demo-graphs' };
        documents[`${BASE_URL}/demo-graphs/demo/catalog.json`] = catalog(['basics.json']);
        delete documents[`${BASE_URL}/graphs/demo/catalog.json`];
        const { instance, urls } = inserter({ documents });

        const loaded = await instance.loadCatalog();

        assert.deepEqual(loaded.demos, ['basics.json']);
        assert.deepEqual(urls.slice(0, 2), [
            `${BASE_URL}/manifest.json`,
            `${BASE_URL}/demo-graphs/demo/catalog.json`,
        ]);
    });

    it('falls back to graphs when the manifest cannot be read', async () => {
        const documents = deviceDocuments();
        delete documents[`${BASE_URL}/manifest.json`];
        const { instance, urls } = inserter({ documents });

        const loaded = await instance.loadCatalog();

        assert.deepEqual(loaded.demos, ['basics.json']);
        assert.deepEqual(urls, [
            `${BASE_URL}/manifest.json`,
            `${BASE_URL}/graphs/demo/catalog.json`,
        ]);
    });

    it('resolves null and logs when the catalogue cannot be read', async () => {
        const documents = deviceDocuments();
        documents[`${BASE_URL}/graphs/demo/catalog.json`] = () => {
            throw new Error('offline');
        };
        const { instance } = inserter({ documents });

        assert.equal(await instance.loadCatalog(), null);
    });
});

describe('DemoCollectionInserter.listDemos', () => {
    it('reads every row from the demo own document, in catalogue order', async () => {
        const documents = deviceDocuments();
        documents[`${BASE_URL}/graphs/demo/catalog.json`] = catalog([
            'basics.json',
            'second.json',
        ]);
        documents[`${BASE_URL}/graphs/demo/second.json`] = demoDocument({
            title: 'Second demo',
            metadata: {
                description: 'Another demo.',
                tags: ['sensor', 'mqtt'],
                author: 'Ada Lovelace',
                licence: 'MIT',
                licenceUrl: '',
                source: '',
            },
        });
        const { instance } = inserter({ documents });

        const items = await instance.listDemos();

        assert.deepEqual(items.map((item) => item.file), ['basics.json', 'second.json']);
        assert.equal(items[0].title, 'Basics');
        assert.deepEqual(items[0].tags, ['led']);
        assert.deepEqual(items[0].attribution, {
            author: 'Micro-Otter project',
            licence: 'GPL-3.0-only',
            licenceUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
        });
        assert.equal(items[0].starter, true, 'the catalogue starter is flagged on the row');
        assert.deepEqual(items[0].issues, []);

        assert.equal(items[1].title, 'Second demo');
        assert.deepEqual(items[1].tags, ['sensor', 'mqtt']);
        assert.equal(items[1].attribution.author, 'Ada Lovelace');
        assert.equal(items[1].starter, false);
    });

    it('reports an unknown node type once per row', async () => {
        const { instance } = inserter({
            probe: { nodeTypeAvailable: (runtime, type) => type !== 'core.print' },
        });

        const items = await instance.listDemos();

        assert.equal(items.length, 1);
        assert.deepEqual(items[0].issues.map((issue) => issue.code), ['node-type-missing']);
        assert.deepEqual(items[0].issues[0].nodeTypes, ['core.print']);
    });

    it('keeps a row for an unreadable document, titled from its file name', async () => {
        const documents = deviceDocuments();
        documents[`${BASE_URL}/graphs/demo/catalog.json`] = catalog(['weather-board.json']);
        documents[`${BASE_URL}/graphs/demo/weather-board.json`] = { graphs: [] };
        const { instance } = inserter({ documents });

        const items = await instance.listDemos();

        assert.equal(items.length, 1);
        assert.equal(items[0].file, 'weather-board.json');
        assert.equal(items[0].title, 'Weather board');
        assert.deepEqual(items[0].tags, []);
        assert.deepEqual(items[0].attribution, { author: '', licence: '', licenceUrl: '' });
        assert.deepEqual(items[0].issues.map((issue) => issue.code), ['document-invalid']);
        assert.ok(items[0].issues[0].detail.includes('graphs'));
    });


    it('returns an empty shelf when the catalogue is unavailable', async () => {
        const documents = deviceDocuments();
        delete documents[`${BASE_URL}/graphs/demo/catalog.json`];
        const { instance } = inserter({ documents });

        assert.deepEqual(await instance.listDemos(), []);
    });
});

/**
 * Run `run` with the project logger enabled for the inserter, capturing `console.warn` lines.
 *
 * The inserter logs through the shared logger, which is silent until a class is registered; the
 * test enables exactly one class and restores the console afterwards.
 */
async function captureWarnings(run) {
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    logger.register('DemoCollectionInserter');
    logger.setEnabled(true);
    try {
        await run();
    } finally {
        logger.setEnabled(false);
        logger.unregister('DemoCollectionInserter');
        console.warn = originalWarn;
    }
    return warnings;
}

describe('DemoCollectionInserter logging', () => {
    it('logs demo-catalog-unavailable instead of throwing', async () => {
        const documents = deviceDocuments();
        documents[`${BASE_URL}/graphs/demo/catalog.json`] = () => {
            throw new Error('offline');
        };
        const { instance } = inserter({ documents });

        const warnings = await captureWarnings(async () => {
            assert.equal(await instance.loadCatalog(), null);
        });

        assert.ok(
            warnings.some((line) => line.includes('demo-catalog-unavailable')),
            `expected the catalogue failure to be logged, got ${JSON.stringify(warnings)}`
        );
    });
});

describe('DemoCollectionInserter.insert', () => {
    it('writes once, activates the saved collection and returns it', async () => {
        const { instance, storeLike } = inserter();

        const collection = await instance.insert('basics.json');

        assert.equal(storeLike.writes.length, 1);
        assert.equal(collection.getId(), '33333333-3333-4333-8333-000000000001');
        assert.equal(storeLike.state.activeId, collection.getId());
        assert.equal(collection.getTitle(), 'Basics');
        assert.equal(collection.getVersionString(), '0.0.0');
        assert.equal(collection.getVerifiedRun(), null);
        assert.deepEqual(collection.getMetadata().tags, ['led']);
        assert.equal(collection.getMetadata().author, 'Micro-Otter project');
        assert.equal(collection.getMetadata().source, 'Based on the Basics demo');
    });

    it('titles an untitled demo from its file name', async () => {
        const documents = deviceDocuments();
        documents[`${BASE_URL}/graphs/demo/catalog.json`] = catalog(['weather-board.json']);
        documents[`${BASE_URL}/graphs/demo/weather-board.json`] = demoDocument({ title: '' });
        const { instance } = inserter({ documents });

        const collection = await instance.insert('weather-board.json');

        assert.equal(collection.getTitle(), 'Weather board');
        assert.equal(collection.getMetadata().source, 'Based on the Weather board demo');
    });


    it('refuses an incompatible demo and writes nothing', async () => {
        const { instance, storeLike } = inserter({
            probe: { runtimeAvailable: () => false },
        });

        await assert.rejects(
            () => instance.insert('basics.json'),
            (error) => {
                assert.ok(error instanceof DemoInsertError);
                assert.deepEqual(error.issues.map((issue) => issue.code), ['runtime-missing']);
                assert.equal(error.issues[0].detail, 'general');
                return true;
            }
        );
        assert.equal(storeLike.writes.length, 0);
    });

    it('refuses a structurally broken document and writes nothing', async () => {
        const documents = deviceDocuments();
        const broken = demoDocument();
        broken.graphs[0].connections = [{ fromNode: '1', fromIndex: 0, toNode: '99', toIndex: 1 }];
        documents[`${BASE_URL}/graphs/demo/basics.json`] = broken;
        const { instance, storeLike } = inserter({ documents });

        await assert.rejects(
            () => instance.insert('basics.json'),
            (error) => {
                assert.ok(error instanceof DemoInsertError);
                assert.ok(Array.isArray(error.issues));
                assert.ok(error.issues.some((issue) => String(issue).includes('99')));
                return true;
            }
        );
        assert.equal(storeLike.writes.length, 0);
    });

    it('refuses a document whose active graph index is outside its graphs', async () => {
        // The parser owns this rule, so the loader never sees such a document: an out-of-range
        // index is a structural defect of the file, not a migration the reader should silently
        // absorb. `buildDemoCollection` still keeps whatever repair the reader reports, so a future
        // reader migration is not refused.
        const documents = deviceDocuments();
        documents[`${BASE_URL}/graphs/demo/basics.json`] = demoDocument({ activeGraphIdx: 9 });
        const { instance, storeLike } = inserter({ documents });

        await assert.rejects(
            () => instance.insert('basics.json'),
            (error) => {
                assert.ok(error instanceof DemoInsertError);
                assert.ok(error.issues.some((issue) => String(issue).includes('activeGraphIdx')));
                return true;
            }
        );
        assert.equal(storeLike.writes.length, 0);
    });

    it('stores two copies as Basics and Basics (2)', async () => {
        const { instance, storeLike } = inserter();

        const first = await instance.insert('basics.json');
        const second = await instance.insert('basics.json');

        assert.equal(first.getTitle(), 'Basics');
        assert.equal(second.getTitle(), 'Basics (2)');
        assert.equal(storeLike.writes.length, 2);
        assert.equal(storeLike.collections.size, 2);
    });

    it('refuses an unknown demo before any demo document is fetched', async () => {
        const { instance, urls } = inserter();

        await assert.rejects(
            () => instance.insert('nope.json'),
            (error) => {
                assert.ok(error instanceof DemoInsertError);
                assert.deepEqual(error.issues, ["unknown demo 'nope.json'"]);
                return true;
            }
        );
        assert.deepEqual(urls, [
            `${BASE_URL}/manifest.json`,
            `${BASE_URL}/graphs/demo/catalog.json`,
        ]);
    });
});

