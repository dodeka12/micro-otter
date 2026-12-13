// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
// Check a hand-written collection document against the shipped node packages.
//
// A document that is written by hand — a demo, a test fixture, a bug reproduction — has to be
// read the way the app reads it, so this tool loads it through `Collection.fromData()` and
// hydrates it with the same definition lookup the app installs. Only then is it safe to judge the
// node types, the connection indices and the control keys: before hydration a node has no ports at
// all, and a connection index means nothing.
//
// Two rules that a generator cannot derive are judged here as well: a node id has to survive being
// turned into a Python name, and a wire may not land on a port the node's own option hides. The
// second rule calls the app's `resolveActiveInputIds()`, so the tool cannot disagree with the
// editor about which ports a selection leaves visible.
//
// The tool imports the TypeScript data layer, so it runs with the repository's `tsx` loader:
// `npm run validate:collection-json -- <file>`, or `--demos` for every shipped demo document.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Collection } from '../src/micro_otter/nodes/html/js/data/collection.js';
import { createNodeDefinitionLookup } from '../src/micro_otter/nodes/html/js/data/node-definition-resolver.js';
import { resolveActiveInputIds } from '../src/micro_otter/nodes/html/js/data/type-conversions.js';
import {
    buildShippedNodeTypeMap,
    readShippedRuntimeIds,
    readShippedTargetIds,
} from './node-package-definitions.mjs';

/**
 * Characters a node id may contain, because every generator and the transpiler turn the id into a
 * Python name.
 *
 * The transpiler names a node's outputs `node_<id>_out<n>` and a function node's instance
 * `node_<id>_impl` without rewriting the id, and each package's generators sanitize it with
 * `String(id).replace(/[^A-Za-z0-9_]/g, '_')` and prepend a prefix. A digit may therefore lead an
 * id — the editor mints `"1"`, `"2"`, … for every node it creates — while any other character
 * yields either invalid Python or two nodes sharing one variable.
 */
const NODE_ID_PATTERN = /^[A-Za-z0-9_]+$/;

/**
 * Rewrite a node id the way the node packages do, so two ids can be compared as generated names.
 *
 * @param {unknown} nodeId - Node id as the document writes it.
 * @returns {string} The id with every character outside `[A-Za-z0-9_]` replaced by `_`.
 */
function sanitizeNodeId(nodeId) {
    return String(nodeId).replace(/[^A-Za-z0-9_]/g, '_');
}

/**
 * Read one collection document from disk and validate it.
 *
 * @param {string} filePath - Path of the document, as the user typed it.
 * @param {{root?: string}} [options] - Repository root of the shipped device tree.
 * @returns {string[]} One message per problem, or an empty array when the document is sound.
 */
export function validateCollectionFile(filePath, { root = process.cwd() } = {}) {
    let data;
    try {
        data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch (error) {
        return [
            `document → unreadable → ${error instanceof Error ? error.message : String(error)}`,
        ];
    }
    return validateCollectionData(data, { root });
}

/**
 * Validate a parsed collection document against the shipped node packages.
 *
 * @param {unknown} data - Parsed document.
 * @param {{root?: string}} [options] - Repository root of the shipped device tree.
 * @returns {string[]} One message per problem, in document order; empty when nothing is wrong.
 */
export function validateCollectionData(data, { root = process.cwd() } = {}) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return ['document → shape → a collection document is a JSON object'];
    }

    const shippedTypes = buildShippedNodeTypeMap({ root });

    let collection;
    try {
        collection = Collection.fromData(data);
    } catch (error) {
        return [
            `document → unreadable → ${error instanceof Error ? error.message : String(error)}`,
        ];
    }

    // Hydration is what gives a node its ports, its controls and its placeholder flag, so the
    // lookup goes on before anything is judged.
    collection.setNodeTypeDefinitionLookup(
        createNodeDefinitionLookup({
            getNodeType: (typeId) => shippedTypes.get(typeId) ?? null,
        })
    );

    const problems = validateTarget(collection, { root });
    const rawGraphs = Array.isArray(data.graphs) ? data.graphs : [];
    const hydratedGraphs = collection.getGraphArray();

    hydratedGraphs.forEach((graph, index) => {
        problems.push(...validateGraph(graph, rawGraphs[index]));
    });

    if (rawGraphs.length > hydratedGraphs.length) {
        problems.push(
            `document → graphs → ${rawGraphs.length} graphs written, ` +
                `${hydratedGraphs.length} loaded`
        );
    }

    return problems;
}

/**
 * Check the collection-wide ids against the shipped trees.
 *
 * @param {Collection} collection - Hydrated collection.
 * @param {{root?: string}} [options] - Repository root of the shipped device tree.
 * @returns {string[]} One message per problem.
 */
function validateTarget(collection, { root = process.cwd() } = {}) {
    const problems = [];
    const runtimeIds = readShippedRuntimeIds({ root });
    const targetIds = readShippedTargetIds({ root });

    const deviceRuntimeId = collection.getDeviceRuntimeId();
    if (runtimeIds && deviceRuntimeId && !runtimeIds.has(deviceRuntimeId)) {
        problems.push(
            `collection → deviceRuntimeId → ${JSON.stringify(deviceRuntimeId)} is not a shipped ` +
                `device runtime (${[...runtimeIds].sort().join(', ')})`
        );
    }

    const targetId = collection.getTargetId();
    if (targetIds && targetId && !targetIds.has(targetId)) {
        problems.push(
            `collection → targetId → ${JSON.stringify(targetId)} is not a shipped device target ` +
                `(${[...targetIds].sort().join(', ')})`
        );
    }

    return problems;
}

/**
 * Check the control values one node writes against the controls its type declares.
 *
 * @param {string} where - Message prefix naming the graph and node.
 * @param {object} node - Hydrated node.
 * @param {unknown} written - The `controlValues` map as the document writes it.
 * @returns {string[]} One message per problem.
 */
function validateControlValues(where, node, written) {
    if (!written || typeof written !== 'object' || Array.isArray(written)) {
        return [];
    }

    const declared = new Set(node.controls.map((control) => control.id));
    return Object.keys(written)
        .sort()
        .filter((controlId) => !declared.has(controlId))
        .map(
            (controlId) =>
                `${where} → control value ${JSON.stringify(controlId)} is not declared by ` +
                `${node.type}`
        );
}

/**
 * Check the input default values one node writes against the inputs its type declares.
 *
 * An `inputDefaults` key names an input, and a key that names no input is dropped on load without
 * a trace: the default the author meant to pre-fill silently never reaches a wire.
 *
 * @param {string} where - Message prefix naming the graph and node.
 * @param {object} node - Hydrated node.
 * @param {unknown} written - The `inputDefaults` map as the document writes it.
 * @returns {string[]} One message per problem.
 */
function validateInputDefaults(where, node, written) {
    if (!written || typeof written !== 'object' || Array.isArray(written)) {
        return [];
    }

    const declared = new Set(node.inputs.map((input) => input.id));
    return Object.keys(written)
        .sort()
        .filter((inputId) => !declared.has(inputId))
        .map(
            (inputId) =>
                `${where} → input default ${JSON.stringify(inputId)} is not declared by ` +
                `${node.type}`
        );
}

/**
 * Check the node ids of one graph as the names the generated code builds from them.
 *
 * Two rules, both derived from the transpiler rather than from the document format: an id may only
 * use the characters that survive being turned into a Python name, and no two ids of one graph may
 * end up as the same name. The editor mints `"1"`, `"2"`, … for the nodes it creates, so a leading
 * digit is expected and allowed; a dot, a space or a dash is not.
 *
 * @param {string} graphId - Id of the graph the nodes belong to.
 * @param {object[]} rawNodes - The `nodes` array as the document writes it.
 * @returns {string[]} One message per problem.
 */
function validateNodeIdentifiers(graphId, rawNodes) {
    const problems = [];
    const idsByIdentifier = new Map();

    rawNodes.forEach((rawNode) => {
        if (rawNode?.id === undefined || rawNode?.id === null) {
            return;
        }

        const nodeId = String(rawNode.id);
        const identifier = sanitizeNodeId(nodeId);
        if (!NODE_ID_PATTERN.test(nodeId)) {
            problems.push(
                `${graphId} → node ${nodeId} → id ${JSON.stringify(nodeId)} has a character ` +
                    'outside letters, digits and underscores, so the generated Python name is ' +
                    'broken'
            );
        }

        const ids = idsByIdentifier.get(identifier) ?? [];
        if (!ids.includes(nodeId)) {
            ids.push(nodeId);
        }
        idsByIdentifier.set(identifier, ids);
    });

    idsByIdentifier.forEach((ids, identifier) => {
        if (ids.length < 2) {
            return;
        }

        problems.push(
            `${graphId} → nodes ${ids.map((id) => JSON.stringify(id)).join(', ')} → ids collapse ` +
                `to the same generated name ${JSON.stringify(identifier)}, so the nodes would ` +
                'share variables'
        );
    });

    return problems;
}

/**
 * Report a wire that lands on a port the node's own dropdown selection hides.
 *
 * The verdict comes from the app's `resolveActiveInputIds()`, which reads the same control values
 * the editor reads, so a port the graph panel hides is exactly a port this check reports.
 *
 * @param {string} where - Message prefix naming the graph and connection.
 * @param {object} target - Hydrated node the wire lands on.
 * @param {number} toIndex - Index the wire declares.
 * @returns {string[]} One message, or none when the port is visible.
 */
function validateVisibleInput(where, target, toIndex) {
    const activeInputIds = resolveActiveInputIds(target);
    if (!activeInputIds) {
        return [];
    }

    const inputId = target.inputs[toIndex]?.id;
    if (typeof inputId !== 'string' || inputId === '' || activeInputIds.has(inputId)) {
        return [];
    }

    const blame = findHidingSelection(target, inputId);
    if (!blame) {
        return [];
    }

    const shown = blame.activeInputs.length > 0 ? blame.activeInputs.join(', ') : 'no input';
    return [
        `${where} → input ${JSON.stringify(inputId)} is hidden by control ` +
            `${JSON.stringify(blame.controlId)} = ${JSON.stringify(blame.value)}, which shows ` +
            shown,
    ];
}

/**
 * Find the dropdown selection that hides one input of a node.
 *
 * Only a single-choice `dropdown` decides which ports exist; a `multi-dropdown` adds values to a
 * port that is always there, and a hidden port therefore has no such control to blame.
 *
 * @param {object} node - Hydrated node.
 * @param {string} inputId - Input the wire lands on.
 * @returns {{controlId: string, value: unknown, activeInputs: string[]}|null} The controlling
 *   dropdown, its selected value and the inputs that value shows; `null` when no single dropdown
 *   explains the hidden port.
 */
function findHidingSelection(node, inputId) {
    const controls = Array.isArray(node.controls) ? node.controls : [];
    const controlValues =
        node.controlValues && typeof node.controlValues === 'object' ? node.controlValues : {};

    for (const control of controls) {
        if (!control || typeof control !== 'object' || control.type !== 'dropdown') {
            continue;
        }
        if (!control.affectsInputs || typeof control.id !== 'string') {
            continue;
        }

        const selected = controlValues[control.id] ?? control.default;
        const options = Array.isArray(control.options) ? control.options : [];
        const option = options.find(
            (candidate) =>
                candidate && typeof candidate === 'object' && candidate.value === selected
        );
        if (!option) {
            continue;
        }

        const activeInputs = Array.isArray(option.activeInputs) ? option.activeInputs : [];
        if (!activeInputs.includes(inputId)) {
            return { controlId: control.id, value: selected, activeInputs };
        }
    }

    return null;
}

/**
 * Check the nodes and connections one graph declares.
 *
 * The graph object is the hydrated model: it knows the ports and the controls a type declares.
 * The raw record is what the document says, because loading silently drops a connection whose
 * endpoint is missing and ignores a control key the type does not declare — and those are exactly
 * the mistakes this check exists to report.
 *
 * @param {object} graph - Hydrated graph.
 * @param {object|undefined} rawGraph - The same graph as written in the document.
 * @returns {string[]} One message per problem.
 */
function validateGraph(graph, rawGraph) {
    const problems = [];
    const graphId = graph.getId();
    const rawNodes = Array.isArray(rawGraph?.nodes) ? rawGraph.nodes : [];

    rawNodes.forEach((rawNode) => {
        const nodeId = rawNode?.id;
        const where = `${graphId} → node ${nodeId}`;
        const node = graph.getNode(nodeId);

        if (!node) {
            problems.push(`${where} → disappeared while loading`);
            return;
        }

        if (node.isDefinitionMissing()) {
            problems.push(
                `${where} → unknown type ${JSON.stringify(node.type)}: no shipped node package ` +
                    'provides it'
            );
            return;
        }

        problems.push(...validateControlValues(where, node, rawNode.controlValues));
        problems.push(...validateInputDefaults(where, node, rawNode.inputDefaults));
    });

    problems.push(...validateNodeIdentifiers(graphId, rawNodes));

    const rawConnections = Array.isArray(rawGraph?.connections) ? rawGraph.connections : [];
    rawConnections.forEach((connection) => {
        const where =
            `${graphId} → connection ${connection?.fromNode}:${connection?.fromIndex} → ` +
            `${connection?.toNode}:${connection?.toIndex}`;
        const source = graph.getNode(connection?.fromNode);
        const target = graph.getNode(connection?.toNode);

        if (!source) {
            problems.push(`${where} → from-node ${connection?.fromNode} does not exist`);
        } else if (!(connection.fromIndex < source.outputs.length)) {
            problems.push(
                `${where} → fromIndex ${connection.fromIndex} is outside the ` +
                    `${source.outputs.length} outputs of ${source.type}`
            );
        }

        if (!target) {
            problems.push(`${where} → to-node ${connection?.toNode} does not exist`);
        } else if (!(connection.toIndex < target.inputs.length)) {
            problems.push(
                `${where} → toIndex ${connection.toIndex} is outside the ` +
                    `${target.inputs.length} inputs of ${target.type}`
            );
        } else {
            problems.push(...validateVisibleInput(where, target, connection.toIndex));
        }
    });

    return problems;
}

/**
 * The demo folder the corpus mode checks, relative to the repository root: the `demo/`
 * subfolder of the collection graphs root the device manifest declares.
 */
export const DEMO_DIR = path.join('src', 'micro_otter', 'nodes', 'device', 'graphs', 'demo');

/** The generated catalogue in that folder; it is not a collection document. */
const CATALOG_FILE = 'catalog.json';

/**
 * Check every collection document in one folder.
 *
 * This is the gate for documents nobody hand-writes: the shipped demos are regenerated by the
 * app's own writer, so a problem here means a package changed its ports or its options while a
 * demo still addresses the old ones.
 *
 * @param {string} directory - Absolute path of the folder to check.
 * @param {{root?: string}} [options] - Repository root of the shipped device tree.
 * @returns {{file: string, problems: string[]}[]} One entry per document, in name order.
 */
export function validateCollectionDirectory(directory, { root = process.cwd() } = {}) {
    return fs
        .readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name !== CATALOG_FILE)
        .map((entry) => entry.name)
        .filter((name) => name.toLowerCase().endsWith('.json'))
        .sort((left, right) => left.localeCompare(right, 'en'))
        .map((file) => ({
            file,
            problems: validateCollectionFile(path.join(directory, file), { root }),
        }));
}

/**
 * Check every shipped demo document.
 *
 * @param {{root?: string, demoDir?: string}} [options] - Repository root of the shipped device
 *   tree, and an override for the demo folder.
 * @returns {{file: string, problems: string[]}[]} One entry per demo document, in name order.
 */
export function validateDemoCorpus({ root = process.cwd(), demoDir } = {}) {
    return validateCollectionDirectory(demoDir ?? path.join(root, DEMO_DIR), { root });
}

/**
 * Command-line entry point: validate one document and report what is wrong with it.
 *
 * `--demos` checks the whole shipped demo corpus instead of the file named on the command line.
 *
 * @param {string[]} [argv] - Command-line arguments; the first non-flag one is the document path.
 * @param {{root?: string}} [options] - Repository root of the shipped device tree.
 * @returns {number} Process exit code: `0` when every checked document is sound, `1` when one is
 *   not, `2` when the command was called without a file and without `--demos`.
 */
export function main(argv = process.argv.slice(2), { root = process.cwd() } = {}) {
    if (argv.includes('--demos')) {
        const reports = validateDemoCorpus({ root });
        const failed = reports.filter((report) => report.problems.length > 0);
        if (failed.length === 0) {
            console.log(`ok (${reports.length} demo documents)`);
            return 0;
        }

        failed.forEach((report) => {
            report.problems.forEach((problem) => console.error(`${report.file}: ${problem}`));
        });
        return 1;
    }

    const filePath = argv.find((argument) => !argument.startsWith('-'));

    if (!filePath) {
        console.error('usage: npm run validate:collection-json -- <file> | --demos');
        return 2;
    }

    const problems = validateCollectionFile(filePath, { root });
    if (problems.length === 0) {
        console.log('ok');
        return 0;
    }

    problems.forEach((problem) => console.error(problem));
    return 1;
}

/** Whether this module is the process entry point. */
const invokedDirectly =
    process.argv[1] &&
    path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (invokedDirectly) {
    process.exitCode = main();
}
