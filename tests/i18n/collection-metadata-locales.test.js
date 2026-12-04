// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Locale parity for the collection metadata rows in the settings panel.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const localeDir = path.join(repoRoot, 'src', 'micro_otter', 'nodes', 'html', 'locales');

/** The metadata fields the settings view renders, in its rendering order. */
const METADATA_FIELDS = ['description', 'tags', 'author', 'licence', 'licenceUrl', 'source'];

/**
 * Load one locale document.
 * @param {string} code The locale code, e.g. `en`.
 * @returns {Record<string, unknown>} The parsed locale.
 */
function loadLocale(code) {
    return JSON.parse(readFileSync(path.join(localeDir, `${code}.json`), 'utf8'));
}

/**
 * Collect the leaf key paths of an object.
 * @param {unknown} obj The subtree to walk.
 * @param {string} prefix Path accumulated so far.
 * @returns {string[]} Leaf paths relative to the whole locale document.
 */
function collectPaths(obj, prefix = '') {
    const paths = [];
    for (const [key, value] of Object.entries(obj || {})) {
        const full = prefix ? `${prefix}.${key}` : key;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            paths.push(...collectPaths(value, full));
        } else {
            paths.push(full);
        }
    }
    return paths;
}

describe('collection metadata locale parity', () => {
    const en = loadLocale('en').settings.collection.metadata;
    const de = loadLocale('de').settings.collection.metadata;

    it('has a metadata tree in both locales', () => {
        assert.ok(en);
        assert.ok(de);
    });

    it('translates exactly the six metadata labels in both locales', () => {
        const expected = METADATA_FIELDS.map((field) => `${field}.label`).sort();
        assert.deepEqual(collectPaths(en).sort(), expected);
        assert.deepEqual(collectPaths(de).sort(), expected);
    });

    it('has no empty label in either locale', () => {
        for (const field of METADATA_FIELDS) {
            assert.ok(en[field].label.trim().length > 0, `en metadata.${field}.label is blank`);
            assert.ok(de[field].label.trim().length > 0, `de metadata.${field}.label is blank`);
        }
    });

    it('words every label in German, not English', () => {
        for (const field of METADATA_FIELDS) {
            assert.notEqual(
                de[field].label,
                en[field].label,
                `metadata.${field}.label is not translated`
            );
        }
    });
});

describe('collection verified-run locale parity', () => {
    const en = loadLocale('en').settings.collection.verifiedRun;
    const de = loadLocale('de').settings.collection.verifiedRun;

    /** The keys the panel reads, spelled out so a lost or added key fails the comparison. */
    const EXPECTED_KEYS = [
        'empty',
        'hint',
        'label',
        'needsRuntime',
        'noPackages',
        'record',
        'remove',
        'stale',
        'summary',
        'target',
        'unknown',
    ];

    /**
     * Collect the `{{placeholder}}` names a string interpolates.
     * @param {string} value The locale string.
     * @returns {string[]} The placeholder names, sorted.
     */
    function placeholders(value) {
        return [...String(value).matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
    }

    it('has the same eleven keys in both locales', () => {
        assert.deepEqual(collectPaths(en).sort(), EXPECTED_KEYS);
        assert.deepEqual(collectPaths(de).sort(), EXPECTED_KEYS);
    });

    it('has no empty string in either locale', () => {
        for (const key of EXPECTED_KEYS) {
            assert.ok(en[key].trim().length > 0, `en verifiedRun.${key} is blank`);
            assert.ok(de[key].trim().length > 0, `de verifiedRun.${key} is blank`);
        }
    });

    it('interpolates the same placeholders in both locales', () => {
        for (const key of EXPECTED_KEYS) {
            assert.deepEqual(
                placeholders(de[key]),
                placeholders(en[key]),
                `verifiedRun.${key} interpolates a different set of names`
            );
        }
    });

    it('words the visible strings in German, not English', () => {
        for (const key of [
            'label',
            'empty',
            'record',
            'remove',
            'hint',
            'stale',
            'noPackages',
            'needsRuntime',
            'unknown',
        ]) {
            assert.notEqual(de[key], en[key], `verifiedRun.${key} is not translated`);
        }
    });

    it('names the recorded versions and the runtime/target in the two sentences', () => {
        for (const locale of [en, de]) {
            assert.deepEqual(placeholders(locale.summary), [
                'appVersion',
                'collectionVersion',
                'count',
            ]);
            assert.deepEqual(placeholders(locale.target), ['runtime', 'target']);
        }
    });
});
