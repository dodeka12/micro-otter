// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Contract tests for the hand-written collection validator.
 *
 * The validator is the only check between an author and a document the app misreads: the loader
 * silently drops a connection whose endpoint is unknown and ignores a control key the type does not
 * declare, so a broken file opens without complaint. Each test therefore takes one realistic
 * mistake, asserts the exact message, and asserts that a sound document stays quiet.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    DEMO_DIR,
    validateCollectionData,
    validateCollectionFile,
    validateDemoCorpus,
} from '../../tools/validate-collection-json.mjs';

/** Repository root, so the corpus test finds the shipped demo folder. */
const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Node id of the constant in the fixture document. */
const CONST_NODE_ID = '1';

/** Node id of the print node in the fixture document. */
const PRINT_NODE_ID = '2';

/** Node id of an unconnected time node, which tests break without touching a connection. */
const TIME_NODE_ID = '3';

/** Node id of the array-set node in the hidden-port fixture. */
const ARRAY_SET_NODE_ID = '4';

/** Index of the `phase` input of `vars.array-set`; only a waveform option shows it. */
const PHASE_INPUT_INDEX = 12;

/** Node id of the Home Assistant switch used to check a multi-dropdown. */
const SWITCH_NODE_ID = '5';

/**
 * Build the sound fixture document: a constant feeding a print node, plus a lone time node.
 *
 * `core.const` declares one output and `core.print` declares three inputs, so the connection below
 * is legal in every respect the validator judges, and it reaches the print node's *third* input to
 * show that an index is a position rather than a connector id. The time node has no connectors, so
 * a test can break its type or its control map and see exactly one message.
 * @returns {Record<string, unknown>} A fresh document that may be mutated by the caller.
 */
function buildDocument() {
    return {
        id: '0bd1e2f4-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
        title: 'Threshold demo',
        targetId: 'generic_micropython',
        deviceRuntimeId: 'general',
        version: {
            major: 1,
            minor: 0,
            patch: 0,
            dirty: { major: false, minor: false, patch: false },
        },
        webAssetGenerationMode: 'compressed',
        metadata: {
            description: 'Prints a constant once per interval.',
            tags: ['demo'],
            author: 'Christian Perwass',
            licence: 'GPL3.0',
            licenceUrl: '',
            source: '',
        },
        verifiedRun: null,
        wiring: { version: 1, notes: {} },
        diagram: { version: 1, fileName: '', caption: '', svg: '' },
        graphs: [
            {
                id: 'graph-1',
                name: 'Main',
                executionType: 'continuous',
                enabled: true,
                triggerName: '',
                signalNames: [],
                signalMode: 'any',
                runOnStart: true,
                triggerIntervalMs: 500,
                highlightColor: '#5b7fc7',
                nodes: [
                    {
                        id: CONST_NODE_ID,
                        type: 'core.const',
                        userName: null,
                        x: 0,
                        y: 0,
                        width: 150,
                        collapsed: false,
                        controlValues: {
                            valueMode: 'custom',
                            valueType: 'float',
                            floatValue: 50,
                            intValue: 50,
                            boolValue: false,
                            stringValue: 'Hello',
                            specialValue: 'pi',
                        },
                        inputDefaults: {},
                    },
                    {
                        id: PRINT_NODE_ID,
                        type: 'core.print',
                        userName: null,
                        x: 300,
                        y: 0,
                        width: 150,
                        collapsed: false,
                        controlValues: {},
                        inputDefaults: {},
                    },
                    {
                        id: TIME_NODE_ID,
                        type: 'core.time',
                        userName: null,
                        x: 0,
                        y: 200,
                        width: 150,
                        collapsed: false,
                        controlValues: { unit: 'seconds' },
                        inputDefaults: {},
                    },
                ],
                connections: [
                    {
                        fromNode: CONST_NODE_ID,
                        fromIndex: 0,
                        toNode: PRINT_NODE_ID,
                        toIndex: 2,
                    },
                ],
                documentationAreas: [],
                viewportConfig: { translateX: 0, translateY: 0, scale: 1 },
            },
        ],
        activeGraphIdx: 0,
        history: null,
    };
}

/**
 * The record of one node of the fixture graph.
 * @param {Record<string, unknown>} document - Fixture document.
 * @param {string} nodeId - Node id to look for.
 * @returns {Record<string, unknown>} The node record.
 */
function nodeRecord(document, nodeId) {
    return document.graphs[0].nodes.find((node) => node.id === nodeId);
}

/**
 * The single connection of the fixture graph.
 * @param {Record<string, unknown>} document - Fixture document.
 * @returns {Record<string, unknown>} The connection record.
 */
function connection(document) {
    return document.graphs[0].connections[0];
}

/**
 * Build a document whose single connection lands on `vars.array-set` input 12 (`phase`).
 *
 * That input exists only for the option values that draw a waveform: `setType = "set"` hides it
 * through `activeInputs`, so the document can be made to wire into a port the node itself does not
 * show. The constant node acts as the source, because a connection needs two real endpoints.
 * @param {Record<string, unknown>} controlValues - Control values of the array-set node.
 * @returns {Record<string, unknown>} A fresh document that may be mutated by the caller.
 */
function buildHiddenPortDocument(controlValues) {
    const document = buildDocument();
    document.graphs[0].nodes = [
        nodeRecord(document, CONST_NODE_ID),
        {
            id: ARRAY_SET_NODE_ID,
            type: 'vars.array-set',
            userName: null,
            x: 300,
            y: 0,
            width: 150,
            collapsed: false,
            controlValues,
            inputDefaults: {},
        },
    ];
    document.graphs[0].connections = [
        {
            fromNode: CONST_NODE_ID,
            fromIndex: 0,
            toNode: ARRAY_SET_NODE_ID,
            toIndex: PHASE_INPUT_INDEX,
        },
    ];
    return document;
}

describe('validate-collection-json', () => {
    it('accepts a sound document and reports nothing', () => {
        assert.deepEqual(validateCollectionData(buildDocument()), []);
    });

    it('reports an unknown node type once', () => {
        const document = buildDocument();
        nodeRecord(document, TIME_NODE_ID).type = 'core.nope';

        assert.deepEqual(validateCollectionData(document), [
            'graph-1 → node 3 → unknown type "core.nope": no shipped node package provides it',
        ]);
    });

    it('reports a connection to a node that does not exist', () => {
        const document = buildDocument();
        connection(document).toNode = '9';

        // The loader drops such a connection instead of refusing the document, which is why the
        // check judges the written connection and not the loaded graph.
        assert.deepEqual(validateCollectionData(document), [
            'graph-1 → connection 1:0 → 9:2 → to-node 9 does not exist',
        ]);
    });

    it('reports a connector index outside the hydrated port list', () => {
        const document = buildDocument();
        connection(document).toIndex = 5;

        assert.deepEqual(validateCollectionData(document), [
            'graph-1 → connection 1:0 → 2:5 → toIndex 5 is outside the 3 inputs of core.print',
        ]);
    });

    it('reports a control key the node type does not declare', () => {
        const document = buildDocument();
        nodeRecord(document, CONST_NODE_ID).controlValues.floatValu = 50;

        assert.deepEqual(validateCollectionData(document), [
            'graph-1 → node 1 → control value "floatValu" is not declared by core.const',
        ]);
    });

    it('reports a target the shipped tree does not define', () => {
        const document = buildDocument();
        document.targetId = 'esp32_nope';

        const problems = validateCollectionData(document);

        assert.equal(problems.length, 1);
        assert.match(
            problems[0],
            /^collection → targetId → "esp32_nope" is not a shipped device target/
        );
    });

    it('lists both problems of a document that has two', () => {
        const document = buildDocument();
        document.targetId = 'esp32_nope';
        nodeRecord(document, TIME_NODE_ID).type = 'core.nope';

        const problems = validateCollectionData(document);

        assert.deepEqual(problems, [
            'collection → targetId → "esp32_nope" is not a shipped device target (esp32_s2, ' +
                'esp32_s3, esp32_s3_mini, esp32_wroom, generic_micropython)',
            'graph-1 → node 3 → unknown type "core.nope": no shipped node package provides it',
        ]);
    });

    it('reports a wire that lands on a port the selected option hides', () => {
        const document = buildHiddenPortDocument({ setType: 'set' });

        assert.deepEqual(validateCollectionData(document), [
            'graph-1 → connection 1:0 → 4:12 → input "phase" is hidden by control "setType" = ' +
                '"set", which shows in, index, value, fillValue',
        ]);
    });

    it('accepts the same wire once the option shows the port', () => {
        const document = buildHiddenPortDocument({ setType: 'sin' });

        assert.deepEqual(validateCollectionData(document), []);
    });

    it('reports the hidden port even when the document leaves the option at its default', () => {
        // The loader seeds every control with its default, so `setType` reads "set" and the editor
        // hides `phase`: the wire is invisible in the panel, and staying quiet would approve a
        // document the author cannot see the wire in.
        const document = buildHiddenPortDocument({});

        assert.deepEqual(validateCollectionData(document), [
            'graph-1 → connection 1:0 → 4:12 → input "phase" is hidden by control "setType" = ' +
                '"set", which shows in, index, value, fillValue',
        ]);
    });

    it('reports nothing for a multi-dropdown, which adds values to a port instead of hiding one', () => {
        const document = buildDocument();
        document.graphs[0].connections = [
            {
                fromNode: CONST_NODE_ID,
                fromIndex: 0,
                toNode: SWITCH_NODE_ID,
                toIndex: 0,
            },
        ];
        document.graphs[0].nodes.push({
            id: SWITCH_NODE_ID,
            type: 'hass.hass-switch',
            userName: null,
            x: 300,
            y: 200,
            width: 150,
            collapsed: false,
            controlValues: { availabilityFlags: ['available'] },
            inputDefaults: {},
        });

        assert.deepEqual(validateCollectionData(document), []);
    });

    it('reports a node id the generated Python name cannot survive', () => {
        const document = buildDocument();
        nodeRecord(document, TIME_NODE_ID).id = 'a.1';
        document.graphs[0].connections = [];

        assert.deepEqual(validateCollectionData(document), [
            'graph-1 → node a.1 → id "a.1" has a character outside letters, digits and ' +
                'underscores, so the generated Python name is broken',
        ]);
    });

    it('accepts the numeric node ids the editor mints', () => {
        // Every node the editor creates is named after a counter, and those ids reach the generated
        // code as `node_1_out0`. A leading digit is a Python name's business, not the id's.
        const document = buildDocument();
        nodeRecord(document, TIME_NODE_ID).id = '12';

        assert.deepEqual(validateCollectionData(document), []);
    });

    it('reports two ids that collapse to the same generated name', () => {
        const document = buildDocument();
        nodeRecord(document, TIME_NODE_ID).id = 'a.1';
        document.graphs[0].nodes.push({
            ...nodeRecord(document, CONST_NODE_ID),
            id: 'a_1',
            x: 0,
            y: 400,
        });
        document.graphs[0].connections = [];

        assert.deepEqual(validateCollectionData(document), [
            'graph-1 → node a.1 → id "a.1" has a character outside letters, digits and ' +
                'underscores, so the generated Python name is broken',
            'graph-1 → nodes "a.1", "a_1" → ids collapse to the same generated name "a_1", so ' +
                'the nodes would share variables',
        ]);
    });

    it('reports an input default the node type does not declare', () => {
        const document = buildDocument();
        nodeRecord(document, CONST_NODE_ID).inputDefaults = { floatValu: 50 };

        assert.deepEqual(validateCollectionData(document), [
            'graph-1 → node 1 → input default "floatValu" is not declared by core.const',
        ]);
    });

    it('accepts every shipped demo document', () => {
        const reports = validateDemoCorpus({ root: repoRoot });

        assert.ok(reports.length > 0, 'the demo folder must ship at least one document');
        assert.deepEqual(
            reports.flatMap((report) =>
                report.problems.map((problem) => `${report.file}: ${problem}`)
            ),
            []
        );
    });

    it('reports a broken copy of a demo document in the corpus mode', () => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-corpus-'));
        const demoFolder = path.join(repoRoot, DEMO_DIR);
        const demoFile = fs
            .readdirSync(demoFolder)
            .filter((name) => name.endsWith('.json') && name !== 'catalog.json')
            .sort()[0];
        const document = JSON.parse(fs.readFileSync(path.join(demoFolder, demoFile), 'utf-8'));
        document.graphs[0].nodes[0].type = 'core.nope';
        fs.writeFileSync(path.join(directory, demoFile), JSON.stringify(document), 'utf-8');

        const reports = validateDemoCorpus({ root: repoRoot, demoDir: directory });

        assert.equal(reports.length, 1);
        assert.equal(reports[0].file, demoFile);
        assert.match(reports[0].problems[0], /unknown type "core\.nope"/);
    });

    it('reports an unreadable file instead of throwing', () => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'collection-json-'));
        const filePath = path.join(directory, 'broken.json');
        fs.writeFileSync(filePath, '{ "graphs": [', 'utf-8');

        const problems = validateCollectionFile(filePath);

        assert.equal(problems.length, 1);
        assert.match(problems[0], /^document → unreadable → /);
    });
});
