// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Drift guard for the collection JSON format page.
 *
 * The page carries one complete example, and a reader copies it. A page that shows a document the
 * app cannot load is worse than no page, so the example is extracted here and put through the same
 * reader, the same hydration and the same validator the author's `npm run validate:collection-json`
 * uses.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { createNodeDefinitionLookup } from '../../src/micro_otter/nodes/html/js/data/node-definition-resolver.js';
import {
    resolveActiveInputIds,
    resolveHiddenControlIds,
} from '../../src/micro_otter/nodes/html/js/data/type-conversions.js';
import { buildShippedNodeTypeMap } from '../../tools/node-package-definitions.mjs';
import { validateCollectionData } from '../../tools/validate-collection-json.mjs';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const formatPage = path.join(repoRoot, 'docs', 'dev', 'nodes', 'graph-json-format.md');

/** Node id of the constant in the page's example. */
const CONST_NODE_ID = '1';

/** Node id of the print node in the page's example. */
const PRINT_NODE_ID = '2';

/** Node id of the `vars.array-set` node the page's example fixture uses. */
const ARRAY_SET_NODE_ID = '4';

/** Node id of the single node the control tests hydrate. */
const SINGLE_NODE_ID = '1';

/** Heading of the page section that explains which ports a control value leaves visible. */
const PORT_VISIBILITY_HEADING = '## Which ports a selection shows';

/** Heading of the page section that explains Node ids becoming Python names. */
const IDENTIFIERS_HEADING = '## Identifiers in the generated code';

/** Heading of the page section that explains the values a node reads at run time. */
const RUNTIME_VALUES_HEADING = '## Values a node reads at run time';

/** Heading of the page section that explains the in-place switches of the array types. */
const IN_PLACE_HEADING = '## In-place writes';

/** Heading of the page section that says which page answers what a shipped type does. */
const BEHAVIOUR_PAGES_HEADING = "## Where a type's behaviour is written down";

/** Position of the `index` input of `vars.array-set` that only the `set` option shows. */
const ARRAY_SET_INDEX_INPUT_INDEX = 1;

/**
 * Read the body of one page section.
 *
 * The section runs from its heading to the next second-level heading, so a test can quote from it
 * without matching text elsewhere on the page.
 * @param {string} heading - Heading line, `## ` included.
 * @returns {string} The section body, heading included.
 */
function readSection(heading) {
    const content = readFileSync(formatPage, 'utf-8');
    const start = content.indexOf(heading);
    assert.notEqual(start, -1, `the page has no "${heading}" section`);

    const next = content.indexOf('\n## ', start + heading.length);
    return next === -1 ? content.slice(start) : content.slice(start, next);
}

/**
 * Read the page and return the JSON example it shows under "A complete example".
 *
 * The heading is what keeps the page's other JSON snippets — a single connection record, for
 * instance — from being mistaken for the example.
 * @returns {string} The fenced JSON body of the example, without the fence lines.
 */
function readExampleSource() {
    const content = readFileSync(formatPage, 'utf-8');
    const heading = content.indexOf('## A complete example');
    assert.notEqual(heading, -1, 'the page has no "A complete example" section');

    const match = /```json\n([\s\S]*?)```/.exec(content.slice(heading));
    assert.ok(match, 'the example section has no fenced JSON block');
    return match[1];
}

/**
 * Load a document the way the app does, definitions included.
 * @param {Record<string, unknown>} document - Collection document.
 * @returns {Collection} The hydrated collection.
 */
function hydrateDocument(document) {
    const collection = Collection.fromData(document);
    const shippedTypes = buildShippedNodeTypeMap({ root: repoRoot });
    collection.setNodeTypeDefinitionLookup(
        createNodeDefinitionLookup({
            getNodeType: (typeId) => shippedTypes.get(typeId) ?? null,
        })
    );
    return collection;
}

/** Cached `typeId → NodeType` map of the shipped node types, built on first use. */
let shippedTypeMap = null;

/**
 * Read the shipped definition of one node type, as the app builds it.
 *
 * The map is built once per process: every declaration it holds comes from the device tree, and a
 * test that cites a control of one type should not read the whole tree again for the next one.
 * @param {string} typeId - Fully qualified node type id, such as `core.time`.
 * @returns {import('../../src/micro_otter/nodes/html/js/data/node-type.js').NodeType} The type.
 */
function shippedType(typeId) {
    shippedTypeMap ??= buildShippedNodeTypeMap({ root: repoRoot });
    const nodeType = shippedTypeMap.get(typeId);
    assert.ok(nodeType, `the device tree ships no type ${typeId}`);
    return nodeType;
}

/**
 * List the option values of a dropdown control of a shipped type.
 * @param {string} typeId - Fully qualified node type id.
 * @param {string} controlId - Id of the control.
 * @returns {unknown[]} The option values, in declaration order.
 */
function dropdownValues(typeId, controlId) {
    const control = shippedType(typeId).getControlById(controlId);
    assert.ok(control, `${typeId} declares no control ${controlId}`);
    assert.equal(control.type, 'dropdown', `${typeId}.${controlId} is not a dropdown`);
    return control.getOptions().map((option) => option.value);
}

/**
 * Parse the example into a document and load it the way the app does.
 * @returns {{document: Record<string, unknown>, collection: Collection}} The parsed document and the
 *   hydrated collection, so a test can judge both what the page says and what the app makes of it.
 */
function loadExample() {
    const document = JSON.parse(readExampleSource());
    return { document, collection: hydrateDocument(document) };
}

/**
 * Build a document around one graph.
 *
 * The envelope is the one the page describes, reduced to what these tests need: one graph, the
 * persisted node keys, no history.
 * @param {Array<Record<string, unknown>>} nodes - Node records of the graph, in canvas order.
 * @param {Array<Record<string, unknown>>} connections - Connection records of the graph.
 * @param {string} description - Metadata description of the collection.
 * @returns {Record<string, unknown>} The document, ready for the validator.
 */
function buildDocument(nodes, connections, description) {
    return {
        id: '0bd1e2f4-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
        title: 'Doc test',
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
            description,
            tags: ['demo'],
            author: 'Christian Perwass',
            licence: 'GPL3.0',
            licenceUrl: '',
            source: '',
        },
        graphs: [
            {
                id: 'graph-1',
                name: 'Main',
                executionType: 'continuous',
                enabled: true,
                nodes,
                connections,
            },
        ],
        activeGraphIdx: 0,
        history: null,
    };
}

/**
 * Build a node record carrying only the keys the page says are persisted.
 * @param {string} id - Node id.
 * @param {string} typeId - Fully qualified node type id.
 * @param {Record<string, unknown>} controlValues - Values the node's controls carry.
 * @param {number} x - Left position on the canvas.
 * @returns {Record<string, unknown>} The node record.
 */
function buildNodeRecord(id, typeId, controlValues, x) {
    return {
        id,
        type: typeId,
        userName: null,
        x,
        y: 0,
        width: 150,
        collapsed: false,
        controlValues,
        inputDefaults: {},
    };
}

/**
 * Build the document the page's port-visibility section describes: a constant wired into one input
 * of a `vars.array-set` node.
 * @param {string} setType - Value the `setType` control carries.
 * @param {number} toIndex - Input index the wire lands on.
 * @returns {Record<string, unknown>} The document, ready for the validator.
 */
function buildArraySetDocument(setType, toIndex) {
    return buildDocument(
        [
            buildNodeRecord(CONST_NODE_ID, 'core.const', {}, 0),
            buildNodeRecord(ARRAY_SET_NODE_ID, 'vars.array-set', { setType }, 300),
        ],
        [{ fromNode: CONST_NODE_ID, fromIndex: 0, toNode: ARRAY_SET_NODE_ID, toIndex }],
        'Sets one value into an array.'
    );
}

/**
 * Load one shipped node type with the given control values, the way the app does.
 * @param {string} typeId - Fully qualified node type id.
 * @param {Record<string, unknown>} controlValues - Values the node's controls carry.
 * @returns {object} The hydrated node, so a test can ask the app which controls it shows.
 */
function hydrateSingleNode(typeId, controlValues) {
    const document = buildDocument(
        [buildNodeRecord(SINGLE_NODE_ID, typeId, controlValues, 0)],
        [],
        'One node.'
    );
    return hydrateDocument(document).getGraphArray()[0].getNode(SINGLE_NODE_ID);
}

/**
 * List the shipped type ids whose outputs declare `typeInputSources`.
 * @returns {string[]} The type ids; empty when no output follows another port's type.
 */
function typesWithTypedOutputs() {
    shippedType('core.const');
    return [...shippedTypeMap.entries()]
        .filter(([, nodeType]) =>
            nodeType.outputs.some((output) => Array.isArray(output.typeInputSources))
        )
        .map(([typeId]) => typeId);
}

/**
 * List the inputs the app shows for one `setType` of `vars.array-set`, in the page's notation.
 * @param {string} setType - Value the `setType` control carries.
 * @returns {string} The visible inputs as `` `index id` `` pairs, comma separated.
 */
function visibleInputsOfArraySet(setType) {
    const node = hydrateDocument(buildArraySetDocument(setType, 0))
        .getGraphArray()[0]
        .getNode(ARRAY_SET_NODE_ID);
    const activeInputIds = resolveActiveInputIds(node);
    assert.ok(activeInputIds, 'vars.array-set must have a dropdown that reveals or hides inputs');

    return node.inputs
        .map((input, index) => ({ index, id: input.id }))
        .filter((input) => activeInputIds.has(input.id))
        .map((input) => `\`${input.index} ${input.id}\``)
        .join(', ');
}

describe('collection JSON format page', () => {
    it('exists and is linked from the node documentation index', () => {
        assert.ok(existsSync(formatPage));

        const index = readFileSync(
            path.join(repoRoot, 'docs', 'dev', 'nodes', 'index.md'),
            'utf-8'
        );
        assert.ok(index.includes('graph-json-format.md'));
    });

    it('resolves every relative Markdown link inside the page', () => {
        const content = readFileSync(formatPage, 'utf-8');
        const pageDir = path.dirname(formatPage);

        for (const match of content.matchAll(/\]\(([^)]+)\)/g)) {
            const target = match[1];
            if (target.startsWith('http') || target.startsWith('#')) {
                continue;
            }
            const resolved = path.resolve(pageDir, target.split('#')[0]);
            assert.ok(existsSync(resolved), `broken link in the format page: ${target}`);
        }
    });

    it('shows an example the validator accepts', () => {
        const { document } = loadExample();

        assert.deepEqual(validateCollectionData(document, { root: repoRoot }), []);
    });

    it('shows an example that stores only the persisted node keys', () => {
        const { document } = loadExample();
        const nodes = document.graphs[0].nodes;

        for (const node of nodes) {
            assert.deepEqual(Object.keys(node), [
                'id',
                'type',
                'userName',
                'x',
                'y',
                'width',
                'collapsed',
                'controlValues',
                'inputDefaults',
            ]);
        }
        assert.equal(document.graphs[0].connections.length, 1);
        assert.equal(document.history, null);
    });

    it('connects the constant output to the third input of the print node', () => {
        const { document, collection } = loadExample();
        const [connection] = document.graphs[0].connections;
        const graph = collection.getGraphArray()[0];

        assert.equal(connection.fromNode, CONST_NODE_ID);
        assert.equal(connection.fromIndex, 0);
        assert.equal(connection.toNode, PRINT_NODE_ID);
        assert.equal(connection.toIndex, 2);

        const constant = graph.getNode(CONST_NODE_ID);
        const print = graph.getNode(PRINT_NODE_ID);

        assert.equal(constant.type, 'core.const');
        assert.equal(constant.outputs[connection.fromIndex].id, 'out0');
        assert.equal(print.type, 'core.print');
        assert.equal(print.inputs[connection.toIndex].id, 'in0');
        assert.equal(constant.isDefinitionMissing(), false);
        assert.equal(print.isDefinitionMissing(), false);
    });

    it('quotes the visible inputs of vars.array-set that the app computes', () => {
        const section = readSection(PORT_VISIBILITY_HEADING);

        for (const [setType, expected] of [
            ['set', '`0 in`, `1 index`, `2 value`, `17 fillValue`'],
            ['fill', '`0 in`, `2 value`, `4 start`, `5 width`'],
        ]) {
            assert.equal(visibleInputsOfArraySet(setType), expected, `setType=${setType}`);
            assert.ok(section.includes(expected), `the page does not quote ${expected}`);
        }
    });

    it('quotes a hidden-port report the validator produces', () => {
        const section = readSection(PORT_VISIBILITY_HEADING);
        const match = /```\n([^\n]*hidden by control[^\n]*)\n```/.exec(section);
        assert.ok(match, 'the port-visibility section shows no hidden-port report');

        const document = buildArraySetDocument('fill', ARRAY_SET_INDEX_INPUT_INDEX);
        assert.deepEqual(validateCollectionData(document, { root: repoRoot }), [match[1]]);
    });

    it('quotes a node-id rule the validator enforces', () => {
        const section = readSection(IDENTIFIERS_HEADING);
        const document = buildArraySetDocument('set', 0);
        const node = document.graphs[0].nodes.find((entry) => entry.id === ARRAY_SET_NODE_ID);
        node.id = 'a.1';
        document.graphs[0].connections[0].toNode = 'a.1';

        const problems = validateCollectionData(document, { root: repoRoot });
        assert.equal(problems.length, 1);
        assert.match(problems[0], /outside letters, digits and underscores/);

        assert.ok(
            section.includes('A-Za-z0-9_'),
            'the section does not name the characters an id may use'
        );
        assert.ok(
            section.includes('`node_1_out0`'),
            'the section does not show the name a leading digit produces'
        );
    });

    it('quotes the run-time values the shipped types declare', () => {
        const section = readSection(RUNTIME_VALUES_HEADING);

        assert.deepEqual(dropdownValues('core.time', 'unit'), [
            'seconds',
            'milliseconds',
            'microseconds',
        ]);
        assert.equal(shippedType('core.time').getControlById('unit').defaultValue, 'seconds');
        assert.notDeepEqual(dropdownValues('core.math', 'angleUnit'), []);

        for (const value of ['seconds', 'milliseconds', 'microseconds']) {
            assert.ok(section.includes(`\`${value}\``), `the page does not quote ${value}`);
        }
        assert.ok(section.includes('`unit`'));
        assert.ok(section.includes('`angleUnit`'));
    });

    it('quotes the in-place switches and the option that hides them', () => {
        const section = readSection(IN_PLACE_HEADING);

        for (const typeId of ['vars.array-set', 'vars.array-modify']) {
            const inplace = shippedType(typeId).getControlById('inplace');
            assert.ok(inplace, `${typeId} declares no inplace control`);
            assert.equal(inplace.defaultValue, false, `${typeId}.inplace must default to off`);
            assert.ok(section.includes(`\`${typeId}\``), `the page does not name ${typeId}`);
        }

        assert.equal(shippedType('vars.array-modify').getControlById('clamp').defaultValue, false);
        assert.ok(dropdownValues('vars.array-modify', 'modifyType').includes('repeat'));

        const hidden = resolveHiddenControlIds(
            hydrateSingleNode('vars.array-modify', { modifyType: 'repeat' })
        );
        assert.ok(hidden.has('inplace'), 'repeat must hide the inplace switch');
        assert.equal(hidden.has('clamp'), false, 'repeat must keep the clamp switch');

        assert.ok(section.includes('`modifyType`'));
        assert.ok(section.includes('`repeat`'));
    });

    it('quotes the type and em-dash rules the shipped pages show', () => {
        const section = readSection(RUNTIME_VALUES_HEADING);

        assert.notDeepEqual(
            typesWithTypedOutputs(),
            [],
            'no shipped output declares typeInputSources, so the page claims something absent'
        );
        assert.ok(section.includes('`typeInputSources`'));
        assert.ok(section.includes('node-definition-reference.md'));

        const valueMode = shippedType('core.const').getControlById('valueMode');
        assert.ok(
            valueMode.getOptions().every((option) => option.activeInputs.length === 0),
            'core.const.valueMode must narrow no input port'
        );
        assert.equal(resolveActiveInputIds(hydrateSingleNode('core.const', {})), null);

        assert.ok(section.includes('em dash'));
        assert.ok(section.includes('`valueMode`'));
    });
});

/**
 * Read the line of the page's graph-record table that documents one key.
 * @param {string} key - Inline-code key the row starts with, e.g. `triggerIntervalMs`.
 * @returns {string} The table row, or an empty string when no row starts with that key.
 */
function graphRecordRow(key) {
    const content = readFileSync(formatPage, 'utf-8');
    return content.split('\n').find((line) => line.startsWith(`| \`${key}\``)) ?? '';
}

describe('graph JSON format page — behaviour pages and cadence', () => {
    it('sends the reader to a user page for every type it names', () => {
        const section = readSection(BEHAVIOUR_PAGES_HEADING);

        assert.ok(
            section.includes('user-docs/nodes/<package>/<type>.md'),
            'the section does not name the user page pattern'
        );
        assert.ok(section.includes('`core.math`'), 'the section shows no type id to file name example');
        assert.ok(section.includes('`core/math.md`'));

        for (const userPage of ['core/math.md', 'vars/array-set.md', 'led/led-neopixel-output.md']) {
            assert.ok(
                existsSync(path.join(repoRoot, 'user-docs', 'nodes', userPage)),
                `the page names ${userPage}, which does not exist`
            );
        }
        assert.ok(section.includes('vars.array-set'));
        assert.ok(section.includes('NeoPixel'));
    });

    it('keeps the interval out of the event settings and explains it as the loop cadence', () => {
        const eventRow = graphRecordRow('signalNames');
        assert.ok(eventRow, 'the event settings no longer have a row of their own');
        assert.equal(
            eventRow.includes('triggerIntervalMs'),
            false,
            'triggerIntervalMs is filed under the event settings again'
        );

        const intervalRow = graphRecordRow('triggerIntervalMs');
        assert.ok(intervalRow, 'the graph record no longer explains triggerIntervalMs');
        assert.ok(intervalRow.includes('`continuous`'));
        assert.ok(intervalRow.includes('cadence'));
        assert.ok(intervalRow.includes('graph-cadence-and-interval'), 'no pointer to the emitter');
        for (const mode of ['startup', 'irq', 'event', 'function']) {
            assert.ok(
                intervalRow.includes(`\`${mode}\``),
                `the row does not say that ${mode} graphs ignore the interval`
            );
        }
    });

    it('lists every execution type the reader may store', () => {
        const row = graphRecordRow('executionType');
        assert.ok(row, 'the graph record no longer documents executionType');
        for (const mode of ['startup', 'continuous', 'irq', 'event', 'function']) {
            assert.ok(row.includes(`\`${mode}\``), `the row does not list ${mode}`);
        }
        assert.ok(row.includes('irq-node-system.md'));
    });
});

/** Canonical directory of the skill that teaches this format. */
const skillDir = path.join(repoRoot, 'ai', 'skills', 'graph-json');

/** Cline adapter of the same skill. */
const clineAdapter = path.join(repoRoot, '.cline', 'skills', 'graph-json', 'SKILL.md');

/**
 * Read the YAML frontmatter of a skill file.
 * @param {string} filePath - Path of the `SKILL.md` to read.
 * @returns {string} The frontmatter block, fences included, so two files can be compared verbatim.
 */
function readFrontmatter(filePath) {
    const content = readFileSync(filePath, 'utf-8');
    const match = /^---\n[\s\S]*?\n---\n/.exec(content);
    assert.ok(match, `${filePath} has no frontmatter`);
    return match[0];
}

describe('graph-json skill', () => {
    it('ships the canonical skill with its references', () => {
        assert.ok(existsSync(path.join(skillDir, 'SKILL.md')));
        for (const reference of [
            'envelope.md',
            'minimal-node.md',
            'connector-indices.md',
            'worked-example.md',
        ]) {
            assert.ok(existsSync(path.join(skillDir, 'references', reference)), reference);
        }
    });

    it('keeps the Cline adapter thin and in step with the canonical frontmatter', () => {
        const adapter = readFileSync(clineAdapter, 'utf-8');

        assert.equal(
            readFrontmatter(clineAdapter),
            readFrontmatter(path.join(skillDir, 'SKILL.md'))
        );
        assert.ok(adapter.includes('../../../ai/skills/graph-json/SKILL.md'));
        assert.ok(adapter.includes('../../../AGENTS.md'));
    });

    it('is listed in both AGENTS bodies', () => {
        for (const agentsFile of ['AGENTS.md', path.join('ldev', 'agents', 'AGENTS.public.md')]) {
            const content = readFileSync(path.join(repoRoot, agentsFile), 'utf-8');
            assert.ok(content.includes('(ai/skills/graph-json/SKILL.md)'), agentsFile);
        }
    });

    it('shows a worked example the validator accepts', () => {
        const reference = path.join(skillDir, 'references', 'worked-example.md');
        const content = readFileSync(reference, 'utf-8');
        const match = /```json\n([\s\S]*?)```/.exec(content);
        assert.ok(match, 'the worked example has no fenced JSON block');

        assert.deepEqual(validateCollectionData(JSON.parse(match[1]), { root: repoRoot }), []);
    });
});
