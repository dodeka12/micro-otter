// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Drift guard for the node-docs oracle fixture.
 *
 * `tests/fixtures/node-docs/oracle.json` is the app's answer to the questions the Python
 * documentation model has to answer. `tests/test_node_docs_golden.py` compares the model against
 * the committed file, so the file has to keep matching the shipped definitions — otherwise the
 * comparison would happily confirm a stale truth.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
    ORACLE_FILE_NAME,
    ORACLE_SCHEMA_VERSION,
    buildOracle,
    findOracleDrift,
    oracleFilePath,
    serializeOracle,
} from '../../tools/node-docs-oracle.mjs';

/** Number of node types the shipped packages declare. */
const SHIPPED_TYPE_COUNT = 92;

describe('node docs oracle', () => {
    it('keeps the committed fixture current', () => {
        const problems = findOracleDrift();

        assert.deepEqual(
            problems,
            [],
            `${problems.join('; ')} — regenerate with \`node --import tsx tools/node-docs-oracle.mjs\``
        );
    });

    it('covers every shipped node type', () => {
        const types = buildOracle().packages.flatMap((nodePackage) => nodePackage.types);

        assert.equal(types.length, SHIPPED_TYPE_COUNT);
        assert.ok(types.every((entry) => entry.typeId.includes('.')));
    });

    it('hides at least one port, so a model that hides nothing cannot pass', () => {
        const hidesAPort = buildOracle().packages.some((nodePackage) =>
            nodePackage.types.some((entry) =>
                entry.selections.some(
                    (selection) => selection.visibleInputs.length < entry.inputs.length
                )
            )
        );

        assert.ok(hidesAPort);
    });

    it('records the schema version and file name the comparison expects', () => {
        const committed = JSON.parse(fs.readFileSync(oracleFilePath(), 'utf-8'));

        assert.equal(committed.schemaVersion, ORACLE_SCHEMA_VERSION);
        assert.equal(ORACLE_FILE_NAME, 'oracle.json');
    });

    it('serializes to the same bytes on every run', () => {
        assert.equal(serializeOracle(buildOracle()), serializeOracle(buildOracle()));
    });
});
