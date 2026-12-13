// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
// Emit the oracle fixture the Python node-docs model is compared against.
//
// The server-side model in `src/micro_otter/tools/node_docs.py` describes the same packages the app
// reads, so the two can only stay in step if one of them is checked against the other. This tool is
// the app's side of that check: it hydrates every type through the app's own `NodeType`, takes the
// runtime snapshot the app stores on a node, and answers the questions the model has to answer —
// which ports exist in which order, which control defaults a fresh node gets, and which ports a
// dropdown selection leaves visible.
//
// The fixture is written to `tests/fixtures/node-docs/oracle.json` and committed.
// `tests/tools/node-docs-oracle.test.js` fails when the committed file has drifted, and
// `tests/test_node_docs_golden.py` compares the Python model against it, so neither language has to
// be installed to check the other.
//
// The tool imports the TypeScript data layer, so it runs with the repository's `tsx` loader:
// `node --import tsx tools/node-docs-oracle.mjs`.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    buildControlValuesForRuntimeSnapshot,
    buildRuntimeNodeTypeSnapshot,
} from '../src/micro_otter/nodes/html/js/data/runtime-node-definition-migration.js';
import { resolveActiveInputIds } from '../src/micro_otter/nodes/html/js/data/type-conversions.js';
import { buildPackageNodeTypes, readNodePackages } from './node-package-definitions.mjs';

/** Version of the oracle schema; a Python reader that cannot read it must refuse the fixture. */
export const ORACLE_SCHEMA_VERSION = 1;

/** Path segments of the fixture folder. */
const FIXTURE_SEGMENTS = ['tests', 'fixtures', 'node-docs'];

/** File name of the committed fixture. */
export const ORACLE_FILE_NAME = 'oracle.json';

/**
 * Absolute path of the committed oracle fixture.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {string} Absolute path of `tests/fixtures/node-docs/oracle.json`.
 */
export function oracleFilePath({ root = process.cwd() } = {}) {
    return path.join(root, ...FIXTURE_SEGMENTS, ORACLE_FILE_NAME);
}

/**
 * Write one selection the way the Python model keys it.
 *
 * A string value is used verbatim; anything else is written like `JSON.stringify()` writes it, so
 * `true`, `3` and `null` produce the same key on both sides.
 *
 * @param {string} controlId - Id of the narrowing dropdown.
 * @param {unknown} value - The option value of the selection.
 * @returns {string} The `"<controlId>=<value>"` key.
 */
function selectionKey(controlId, value) {
    return `${controlId}=${typeof value === 'string' ? value : JSON.stringify(value)}`;
}

/**
 * Read the value an unwired input contributes, the way the app's input row holds it.
 *
 * `NodeType` normalizes every input's `defaultControl` into the control class the definition
 * names, so the snapshot carries an instance and its `defaultValue` is the seeded value the
 * transpiler falls back to when `inputDefaults` has no entry.
 *
 * @param {Record<string, unknown>} snapshot - Runtime snapshot of one node type.
 * @returns {Record<string, unknown>} Input id to seeded value, for every input that declares one.
 */
function buildSeededInputValues(snapshot) {
    const seeded = {};
    (Array.isArray(snapshot.inputs) ? snapshot.inputs : []).forEach((input) => {
        const control = input?.defaultControl;
        if (!control || typeof control !== 'object') {
            return;
        }
        const value = control.defaultValue;
        if (value === undefined || value === null) {
            return;
        }
        seeded[input.id] = value;
    });
    return seeded;
}

/**
 * Describe one node type the way the app sees it.
 *
 * @param {{typeId: string, nodeType: import('../src/micro_otter/nodes/html/js/data/node-type.js').NodeType}} entry
 *   One type as {@link buildPackageNodeTypes} returns it.
 * @returns {Record<string, unknown>} Port and output ids in declaration order, the controls with
 *   their declared defaults, the values a fresh node gets, the value an unwired input
 *   contributes, and every dropdown selection with the ports it leaves visible.
 */
function buildTypeOracle({ typeId, nodeType }) {
    const snapshot = buildRuntimeNodeTypeSnapshot(nodeType, typeId);
    const inputIds = snapshot.inputs.map((input) => input.id);

    const selections = [];
    snapshot.controls.forEach((control) => {
        const isNarrowing =
            control.type === 'dropdown' && Boolean(control.affectsInputs) && Boolean(control.id);
        if (!isNarrowing) {
            return;
        }
        const options = Array.isArray(control.options) ? control.options : [];
        options.forEach((option) => {
            const active = resolveActiveInputIds({
                ...snapshot,
                controlValues: { [control.id]: option.value },
            });
            const visible = active ? inputIds.filter((id) => active.has(id)) : [...inputIds];
            selections.push({
                key: selectionKey(control.id, option.value),
                visibleInputs: [...visible].sort(),
            });
        });
    });

    return {
        typeId,
        executionPhase: nodeType.executionPhase,
        inputs: inputIds,
        outputs: snapshot.outputs.map((output) => output.id),
        controls: snapshot.controls.map((control) => ({
            id: control.id,
            type: control.type,
            default: control.default ?? null,
        })),
        seededControlValues: buildControlValuesForRuntimeSnapshot(snapshot.controls),
        seededInputValues: buildSeededInputValues(snapshot),
        selections,
    };
}

/**
 * Build the whole oracle from the shipped packages.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {Record<string, unknown>} The oracle payload: schema version, then one record per
 *   package in index order with its types in declaration order.
 */
export function buildOracle({ root = process.cwd() } = {}) {
    return {
        schemaVersion: ORACLE_SCHEMA_VERSION,
        packages: readNodePackages({ root }).map((nodePackage) => ({
            id: nodePackage.id,
            types: buildPackageNodeTypes(nodePackage).map(buildTypeOracle),
        })),
    };
}

/**
 * Serialize the oracle exactly as the committed fixture stores it.
 *
 * @param {Record<string, unknown>} oracle - Payload from {@link buildOracle}.
 * @returns {string} The file content, including the trailing newline.
 */
export function serializeOracle(oracle) {
    return `${JSON.stringify(oracle, null, 4)}\n`;
}

/**
 * Write the committed fixture.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {{filePath: string, changed: boolean}} Where the fixture lives and whether it moved.
 */
export function writeOracle({ root = process.cwd() } = {}) {
    const filePath = oracleFilePath({ root });
    const content = serializeOracle(buildOracle({ root }));
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : null;
    if (existing === content) {
        return { filePath, changed: false };
    }
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf-8');
    return { filePath, changed: true };
}

/**
 * Report whether the committed fixture still matches a fresh build.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {string[]} One problem per drifted fact; an empty list means the fixture is current.
 */
export function findOracleDrift({ root = process.cwd() } = {}) {
    const filePath = oracleFilePath({ root });
    if (!fs.existsSync(filePath)) {
        return [`${ORACLE_FILE_NAME} is missing`];
    }
    if (fs.readFileSync(filePath, 'utf-8') !== serializeOracle(buildOracle({ root }))) {
        return [`${ORACLE_FILE_NAME} is out of date`];
    }
    return [];
}

/**
 * Command-line entry point: regenerate the fixture, or only check it.
 *
 * @param {string[]} [argv] - Command-line arguments; `--check` reports drift instead of writing.
 * @returns {number} Process exit code.
 */
function main(argv = process.argv.slice(2)) {
    const root = process.cwd();
    if (argv.includes('--check')) {
        const problems = findOracleDrift({ root });
        if (problems.length === 0) {
            console.log('Node docs oracle is up to date.');
            return 0;
        }
        console.error('Node docs oracle is stale:');
        problems.forEach((problem) => console.error(`  - ${problem}`));
        console.error('Run `node --import tsx tools/node-docs-oracle.mjs` and commit the result.');
        return 1;
    }

    const { filePath, changed } = writeOracle({ root });
    console.log(
        changed
            ? `Node docs oracle written to ${path.relative(root, filePath)}.`
            : 'Node docs oracle unchanged.'
    );
    return 0;
}

/** Whether this module is the process entry point. */
const invokedDirectly =
    process.argv[1] &&
    path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (invokedDirectly) {
    process.exitCode = main();
}
