// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests that the Wiring tab's strings exist in both locales, are translated, and interpolate
 * the same parameters — a missing key renders as the key itself in the running app.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const localeDir = path.join(repoRoot, 'src', 'micro_otter', 'nodes', 'html', 'locales');

/**
 * Load one locale file.
 * @param {string} code Locale code.
 * @returns {object} Parsed locale tree.
 */
function loadLocale(code) {
    return JSON.parse(readFileSync(path.join(localeDir, `${code}.json`), 'utf8'));
}

/**
 * Collect every leaf path of a locale tree.
 * @param {object} node Tree to walk.
 * @param {string} [prefix] Path of the parent object.
 * @returns {string[]} Leaf paths.
 */
function collectPaths(node, prefix = '') {
    const paths = [];
    for (const [key, value] of Object.entries(node)) {
        const full = prefix ? `${prefix}.${key}` : key;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            paths.push(...collectPaths(value, full));
        } else {
            paths.push(full);
        }
    }
    return paths;
}

/**
 * Read a dotted path out of a tree.
 * @param {object} tree Tree to read.
 * @param {string} keyPath Dotted path.
 * @returns {unknown} The value, or `undefined`.
 */
function readPath(tree, keyPath) {
    return keyPath.split('.').reduce((value, part) => value?.[part], tree);
}

/**
 * Collect the `{{param}}` names of a string, sorted.
 * @param {unknown} value Candidate string.
 * @returns {string[]} Placeholder names.
 */
function placeholders(value) {
    if (typeof value !== 'string') {
        return [];
    }
    return [...value.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
}

const WIRING_KEYS = [
    'tabTitle',
    'column.graph',
    'column.node',
    'column.pin',
    'column.capability',
    'column.note',
    'unassigned',
    'optional',
    'offTargetPin',
    'notePlaceholder',
    'empty',
    'diagram.title',
    'diagram.empty',
    'diagram.add',
    'diagram.replace',
    'diagram.download',
    'diagram.remove',
    'diagram.fit',
    'diagram.captionPlaceholder',
    'diagram.importTitle',
    'diagram.confirmRemoveTitle',
    'diagram.confirmRemoveMessage',
    'diagram.confirmRemoveDetail',
    'diagram.confirmRemoveLabel',
    'diagram.errorEmpty',
    'diagram.errorTooLarge',
    'diagram.errorNotSvg',
    'diagram.errorParseError',
];

describe('collection.wiring locale keys', () => {
    const en = loadLocale('en').collection?.wiring;
    const de = loadLocale('de').collection?.wiring;

    it('has a wiring tree in both locales', () => {
        assert.ok(en);
        assert.ok(de);
    });

    it('defines every key in both locales as a non-empty string', () => {
        for (const [code, tree] of [
            ['en', en],
            ['de', de],
        ]) {
            for (const key of WIRING_KEYS) {
                const value = readPath(tree, key);
                assert.equal(typeof value, 'string', `${code}: collection.wiring.${key}`);
                assert.ok(
                    value.trim().length > 0,
                    `${code}: collection.wiring.${key} is blank`
                );
                assert.notEqual(
                    value,
                    `collection.wiring.${key}`,
                    `${code}: collection.wiring.${key} echoes its own key path`
                );
            }
        }
    });

    it('has identical key paths in en and de', () => {
        assert.deepEqual(collectPaths(de).sort(), collectPaths(en).sort());
    });

    it('interpolates the same parameters in both languages', () => {
        for (const keyPath of collectPaths(en)) {
            assert.deepEqual(
                placeholders(readPath(de, keyPath)),
                placeholders(readPath(en, keyPath)),
                keyPath
            );
        }
        assert.deepEqual(placeholders(en.offTargetPin), ['capability', 'pin']);
    });

    it('words the strings the user reads differently in German', () => {
        for (const key of [
            'tabTitle',
            'column.node',
            'column.capability',
            'column.note',
            'diagram.title',
            'diagram.add',
        ]) {
            assert.notEqual(
                readPath(de, key),
                readPath(en, key),
                `collection.wiring.${key} is not translated`
            );
        }
        assert.equal(en.tabTitle, 'Wiring');
        assert.equal(de.tabTitle, 'Verdrahtung');
    });

    it('uses plain hyphens and no HTML in the strings', () => {
        for (const keyPath of collectPaths(en)) {
            for (const tree of [en, de]) {
                const value = readPath(tree, keyPath);
                assert.doesNotMatch(value, /<[a-z]/i, keyPath);
                assert.doesNotMatch(value, /[–—]/, keyPath);
            }
        }
    });
});
