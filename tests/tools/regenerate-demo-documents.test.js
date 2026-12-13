// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Contract tests for the demo-document regeneration tool.
 *
 * The shipped demos are collection documents, so they must be written by the collection writer.
 * These tests hold the committed folder to that: a run over the committed files is a no-op, every
 * stored node carries the nine authored keys and nothing else, no demo ships an undo history, and
 * the folder listing the demo catalogue describes has not changed.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path, { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    listDemoDocuments,
    regenerateDemoDocuments,
} from '../../tools/regenerate-demo-documents.mjs';

const REPO_ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const DEMO_DIR = path.join(REPO_ROOT, 'src', 'micro_otter', 'nodes', 'device', 'graphs', 'demo');

/** The nine keys a saved node carries, in the order the writer produces them. */
const STORED_NODE_KEYS = [
    'id',
    'type',
    'userName',
    'x',
    'y',
    'width',
    'collapsed',
    'controlValues',
    'inputDefaults',
];

/**
 * Read one committed demo document.
 * @param {string} fileName - Demo file name inside the demo folder.
 * @returns {object} The parsed document.
 */
function readDemoDocument(fileName) {
    return JSON.parse(fs.readFileSync(path.join(DEMO_DIR, fileName), 'utf-8'));
}

describe('demo document regeneration', () => {
    it('leaves the committed demo folder untouched', () => {
        const files = listDemoDocuments();
        assert.deepEqual(files, [
            'led-web-demo-1-v2.0.4.json',
            'neopixel-sine-wave.json',
            'welcome.json',
        ]);

        const results = regenerateDemoDocuments();

        assert.deepEqual(
            results.map((result) => result.file),
            files
        );
        results.forEach((result) => {
            assert.equal(result.written, false, `${result.file} drifted from the writer`);
            assert.equal(result.after, result.before);
        });
    });

    it('stores exactly the nine authored keys on every node', () => {
        listDemoDocuments().forEach((fileName) => {
            const document = readDemoDocument(fileName);
            document.graphs.forEach((graph) => {
                assert.ok(
                    Array.isArray(graph.nodes),
                    `${fileName} graph ${graph.id} has no node list`
                );
                graph.nodes.forEach((node) => {
                    assert.deepEqual(Object.keys(node), STORED_NODE_KEYS, `${fileName} node ${node.id}`);
                });
            });
        });
    });

    it('ships no undo history in any demo document', () => {
        listDemoDocuments().forEach((fileName) => {
            assert.equal(readDemoDocument(fileName).history, null, `${fileName} still stores history`);
        });
    });

    it('keeps the demo catalogue in step with the folder listing', () => {
        const catalog = readDemoDocument('catalog.json');
        assert.deepEqual(catalog.demos, listDemoDocuments());

        const check = spawnSync('npm', ['run', 'check:demo-catalog'], {
            cwd: REPO_ROOT,
            encoding: 'utf8',
            shell: process.platform === 'win32',
        });

        assert.equal(check.status, 0, check.stderr || check.stdout);
    });
});
