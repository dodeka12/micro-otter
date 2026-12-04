// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
// The pure demo library: catalogue parsing, document validation, compatibility checking and the
// collection build. No DOM, no fetch, no workspace.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
    buildDemoCollection,
    checkDemoCompatibility,
    demoTitleFromFileName,
    nextFreeCollectionTitle,
    parseDemoCatalog,
    parseDemoDocument,
} from '../../src/micro_otter/nodes/html/js/data/demo-collection-library.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const demoDir = path.join(repoRoot, 'src', 'micro_otter', 'nodes', 'device', 'graphs', 'demo');

/**
 * A node payload with the fields the parser reads.
 * @param {number|string} id - Node id.
 * @param {string} type - Node type id.
 * @returns {object} The node payload.
 */
function node(id, type) {
    return { id: String(id), type };
}

/**
 * A graph payload with the fields the parser reads.
 * @param {string} id - Graph id.
 * @param {object[]} nodes - Node payloads.
 * @param {object[]} [connections] - Connection payloads.
 * @returns {object} The graph payload.
 */
function graph(id, nodes, connections = []) {
    return { id, nodes, connections };
}

/**
 * A valid demo document with two graphs and the author's own Collection Settings.
 * @param {object} [overrides] - Fields to replace.
 * @returns {object} The demo document.
 */
function demoDocument(overrides = {}) {
    return {
        id: 'author-collection-id',
        title: 'Basics',
        targetId: 'generic_micropython',
        deviceRuntimeId: 'general',
        version: {
            major: 1,
            minor: 0,
            patch: 0,
            dirty: { major: false, minor: false, patch: false },
        },
        graphs: [
            graph(
                'graph-1',
                [node(1, 'core.const'), node(2, 'core.print')],
                [{ fromNode: '1', fromIndex: 0, toNode: '2', toIndex: 2 }]
            ),
            graph('graph-2', [node(1, 'core.math')]),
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
 * A probe that reports everything as available.
 * @param {object} [overrides] - Members to replace.
 * @returns {object} The probe.
 */
function probe(overrides = {}) {
    return {
        runtimeAvailable: () => true,
        targetAvailable: () => true,
        nodeTypeAvailable: () => true,
        ...overrides,
    };
}


describe('demoTitleFromFileName', () => {
    it('humanises the stem of a demo file name', () => {
        assert.equal(demoTitleFromFileName('welcome.json'), 'Welcome');
        assert.equal(demoTitleFromFileName('weather-board.json'), 'Weather board');
        assert.equal(demoTitleFromFileName('led_ring.json'), 'Led ring');
    });

    it('yields an empty string for an empty name', () => {
        assert.equal(demoTitleFromFileName(''), '');
        assert.equal(demoTitleFromFileName('   '), '');
    });
});

describe('parseDemoCatalog', () => {
    it('accepts a catalogue of file names and keeps the starter', () => {
        const { catalog, problems } = parseDemoCatalog({
            schemaVersion: 2,
            starter: 'welcome.json',
            demos: ['welcome.json', 'blink.json'],
        });

        assert.deepEqual(problems, []);
        assert.equal(catalog.schemaVersion, 2);
        assert.equal(catalog.starter, 'welcome.json');
        assert.deepEqual(catalog.demos, ['welcome.json', 'blink.json']);
    });

    it('accepts a catalogue without a starter', () => {
        const { catalog, problems } = parseDemoCatalog({
            schemaVersion: 2,
            starter: null,
            demos: ['blink.json'],
        });

        assert.deepEqual(problems, []);
        assert.equal(catalog.starter, null);
    });

    it('yields an empty catalogue and one problem for a non-object', () => {
        const { catalog, problems } = parseDemoCatalog('nope');

        assert.deepEqual(catalog, { schemaVersion: 2, starter: null, demos: [] });
        assert.equal(problems.length, 1);
    });

    it('rejects the withdrawn level-list shape', () => {
        const { catalog, problems } = parseDemoCatalog({
            schemaVersion: 1,
            demos: [{ id: 'basics', file: 'basics.json' }],
        });

        assert.deepEqual(catalog, { schemaVersion: 2, starter: null, demos: [] });
        assert.equal(problems.length, 1);
    });

    it('yields an empty catalogue when demos is not a list', () => {
        const { catalog, problems } = parseDemoCatalog({ schemaVersion: 2, demos: 'welcome.json' });

        assert.deepEqual(catalog.demos, []);
        assert.equal(problems.length, 1);
    });

    it('drops a name that escapes the demo folder or is not JSON', () => {
        const { catalog, problems } = parseDemoCatalog({
            schemaVersion: 2,
            demos: ['welcome.json', '../other.json', '/etc/demo.json', 'sub/demo.json', 'demo.txt'],
        });

        assert.deepEqual(catalog.demos, ['welcome.json']);
        assert.equal(problems.length, 4);
    });

    it('drops a non-string and a repeated name', () => {
        const { catalog, problems } = parseDemoCatalog({
            schemaVersion: 2,
            demos: ['welcome.json', 'welcome.json', 7],
        });

        assert.deepEqual(catalog.demos, ['welcome.json']);
        assert.equal(problems.length, 2);
    });

    it('resolves a starter that names no listed demo to null', () => {
        const { catalog, problems } = parseDemoCatalog({
            schemaVersion: 2,
            starter: 'missing.json',
            demos: ['welcome.json'],
        });

        assert.equal(catalog.starter, null);
        assert.equal(problems.length, 1);
    });
});

describe('the shipped catalogue', () => {
    it('lists exactly the demo documents in the folder', () => {
        const raw = JSON.parse(readFileSync(path.join(demoDir, 'catalog.json'), 'utf8'));
        const { catalog, problems } = parseDemoCatalog(raw);

        assert.deepEqual(problems, [], 'the committed catalogue must parse cleanly');

        const files = readdirSync(demoDir, { withFileTypes: true })
            .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
            .map((entry) => entry.name)
            .filter((name) => name !== 'catalog.json')
            .sort((left, right) => left.localeCompare(right, 'en'));

        assert.deepEqual(
            catalog.demos,
            files,
            'run `npm run generate:demo-catalog` after adding or removing a demo'
        );
        assert.equal(
            catalog.starter,
            files.includes('welcome.json') ? 'welcome.json' : (files[0] ?? null)
        );
    });
});

describe('parseDemoDocument', () => {
    it('accepts a valid exported document', () => {
        const { document, problems } = parseDemoDocument(demoDocument());

        assert.deepEqual(problems, []);
        assert.equal(document.graphs.length, 2);
        assert.equal(document.deviceRuntimeId, 'general');
        assert.equal(document.activeGraphIdx, 0);
        assert.equal(document.title, 'Basics');
    });

    it('normalises the demo own Collection Settings', () => {
        const raw = demoDocument({
            metadata: {
                description: '  A demo.  ',
                tags: [' Led ', 'led', 'sensor', 7],
                author: ' Micro-Otter project ',
                licence: 'GPL-3.0-only',
                licenceUrl: 'not a url',
                source: 'Author note',
                unknown: 'dropped',
            },
        });
        const { document } = parseDemoDocument(raw);

        assert.equal(document.metadata.description, 'A demo.');
        assert.deepEqual(document.metadata.tags, ['Led', 'sensor']);
        assert.equal(document.metadata.author, 'Micro-Otter project');
        assert.equal(document.metadata.licenceUrl, '');
        assert.equal(document.metadata.source, 'Author note');
        assert.deepEqual(Object.keys(document.metadata).sort(), [
            'author',
            'description',
            'licence',
            'licenceUrl',
            'source',
            'tags',
        ]);
    });

    it('reads a missing metadata block as the empty block instead of refusing the demo', () => {
        const raw = demoDocument();
        delete raw.metadata;
        const { document, problems } = parseDemoDocument(raw);

        assert.deepEqual(problems, []);
        assert.deepEqual(document.metadata, {
            description: '',
            tags: [],
            author: '',
            licence: '',
            licenceUrl: '',
            source: '',
        });
    });

    it('rejects a document without a graphs list', () => {
        const raw = demoDocument();
        delete raw.graphs;
        const { document, problems } = parseDemoDocument(raw);

        assert.equal(document, null);
        assert.ok(problems.some((problem) => problem.includes('graphs')));
    });

    it('rejects an active graph index outside the graph list', () => {
        const { document } = parseDemoDocument(demoDocument({ activeGraphIdx: 5 }));
        assert.equal(document, null);
    });

    it('rejects duplicate graph ids', () => {
        const raw = demoDocument();
        raw.graphs[1].id = 'graph-1';
        const { document } = parseDemoDocument(raw);
        assert.equal(document, null);
    });

    it('rejects an empty target or runtime id', () => {
        assert.equal(parseDemoDocument(demoDocument({ targetId: '' })).document, null);
        assert.equal(parseDemoDocument(demoDocument({ deviceRuntimeId: '  ' })).document, null);
    });

    it('rejects two nodes sharing an id inside one graph', () => {
        const raw = demoDocument();
        raw.graphs[0].nodes = [node(1, 'core.const'), node(1, 'core.print')];
        raw.graphs[0].connections = [];
        const { document } = parseDemoDocument(raw);
        assert.equal(document, null);
    });

    it('rejects a connection naming a node that is not in its graph', () => {
        // `Collection.fromData()` drops such a connection without complaining, so this parser
        // and the demo-file test are the only places the defect is caught.
        const raw = demoDocument();
        raw.graphs[0].connections = [{ fromNode: '1', fromIndex: 0, toNode: '99', toIndex: 1 }];
        const { document, problems } = parseDemoDocument(raw);

        assert.equal(document, null);
        assert.ok(problems.some((problem) => problem.includes('99')));
    });
});

describe('checkDemoCompatibility', () => {
    it('reports a missing runtime and nothing else', () => {
        const { document } = parseDemoDocument(demoDocument());
        const issues = checkDemoCompatibility({
            document,
            probe: probe({ runtimeAvailable: () => false }),
        });

        assert.deepEqual(
            issues.map((issue) => issue.code),
            ['runtime-missing']
        );
        assert.equal(issues[0].detail, 'general');
    });

    it('reports a missing target', () => {
        const { document } = parseDemoDocument(demoDocument());
        const issues = checkDemoCompatibility({
            document,
            probe: probe({ targetAvailable: () => false }),
        });

        assert.equal(issues.length, 1);
        assert.equal(issues[0].code, 'target-missing');
        assert.equal(issues[0].detail, 'generic_micropython');
    });

    it('names a node type missing from two graphs once', () => {
        const raw = demoDocument();
        raw.graphs[0].nodes.push(node(3, 'led.strip'));
        raw.graphs[1].nodes.push(node(2, 'led.strip'));
        const { document } = parseDemoDocument(raw);

        const issues = checkDemoCompatibility({
            document,
            probe: probe({ nodeTypeAvailable: (runtime, type) => type !== 'led.strip' }),
        });

        assert.equal(issues.length, 1);
        assert.equal(issues[0].code, 'node-type-missing');
        assert.deepEqual(issues[0].nodeTypes, ['led.strip']);
    });

    it('reports nothing for a fully available demo', () => {
        const { document } = parseDemoDocument(demoDocument());
        assert.deepEqual(checkDemoCompatibility({ document, probe: probe() }), []);
    });
});

describe('buildDemoCollection', () => {
    const collectionId = '22222222-2222-4222-8222-222222222222';

    function build(overrides = {}, options = {}) {
        const { document } = parseDemoDocument(demoDocument(overrides.document));
        return buildDemoCollection({
            document,
            title: options.title ?? 'Basics',
            collectionId,
            defaultSource: options.defaultSource ?? 'Based on the Basics demo',
        });
    }

    it('uses the supplied id, title and graph ids', () => {
        const collection = build({}, { title: 'Blink the built-in LED' });

        assert.equal(collection.getId(), collectionId);
        assert.equal(collection.getTitle(), 'Blink the built-in LED');
        assert.deepEqual(
            collection.getGraphArray().map((graph) => graph.getId()),
            ['graph-1', 'graph-2']
        );
        assert.equal(collection.getActiveGraphIdx(), 0);
    });

    it('keeps a function-call node type id, which encodes its graph id', () => {
        const raw = demoDocument();
        raw.graphs[1].nodes = [node(1, 'function_graph.graph-2')];
        const collection = build({ document: raw });

        const nodeIds = collection
            .getGraphs()['graph-2']
            .getNodes()
            .map((node) => node.type);
        assert.deepEqual(nodeIds, ['function_graph.graph-2']);
    });

    it('starts the copy at a clean 0.0.0 with nothing to undo', () => {
        const collection = build();

        assert.equal(collection.getVersionString(), '0.0.0');
        assert.deepEqual(collection.getVersion().dirty, {
            major: false,
            minor: false,
            patch: false,
        });
        assert.equal(collection.getHistoryManager().canUndo(), false);
    });

    it('keeps the demo own Collection Settings', () => {
        const metadata = build().getMetadata();

        assert.equal(metadata.description, 'A demo.');
        assert.deepEqual(metadata.tags, ['led']);
        assert.equal(metadata.author, 'Micro-Otter project');
        assert.equal(metadata.licence, 'GPL-3.0-only');
        assert.equal(metadata.licenceUrl, 'https://www.gnu.org/licenses/gpl-3.0.html');
    });

    it('replaces only the source line with the provenance note', () => {
        const raw = demoDocument();
        raw.metadata.source = 'Adapted from the Arduino Blink sketch';
        const metadata = build({ document: raw }).getMetadata();

        assert.equal(metadata.source, 'Based on the Basics demo');
        assert.equal(metadata.author, 'Micro-Otter project', 'the author line survives');
        assert.deepEqual(metadata.tags, ['led']);
    });

    it('never keeps the author confirmed run', () => {
        const collection = build({
            document: {
                verifiedRun: {
                    verifiedAt: '2026-12-01T10:00:00.000Z',
                    appVersion: '1.0.0',
                    deviceRuntimeId: 'general',
                    targetId: 'generic_micropython',
                    collectionVersion: { major: 1, minor: 0, patch: 0 },
                    packages: [],
                },
            },
        });

        assert.equal(collection.getVerifiedRun(), null);
    });

    it('builds a document whose active graph index the loader has to repair', () => {
        const { document } = parseDemoDocument(demoDocument());
        const collection = buildDemoCollection({
            document: { ...document, activeGraphIdx: 7 },
            title: 'Basics',
            collectionId,
            defaultSource: 'Based on the Basics demo',
        });

        // The reader repairs an out-of-range index to the first graph; the build keeps whatever
        // the reader decided instead of throwing.
        assert.equal(collection.getActiveGraphIdx(), 0);
    });
});

describe('nextFreeCollectionTitle', () => {
    it('keeps a free title, trimmed', () => {
        assert.equal(nextFreeCollectionTitle('  Basics  ', ['Other']), 'Basics');
    });

    it('counts up from a taken title', () => {
        assert.equal(nextFreeCollectionTitle('Basics', ['Basics']), 'Basics (2)');
        assert.equal(nextFreeCollectionTitle('Basics', ['Basics', 'Basics (2)']), 'Basics (3)');
    });

    it('does not treat an existing counter as part of the name', () => {
        assert.equal(nextFreeCollectionTitle('Basics (2)', ['Basics', 'Basics (2)']), 'Basics (3)');
    });
});

