// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Drift guard for the dropdown-option contract in the definition reference.
 *
 * The reference prints one dropdown control, and an author copies it. The sample is extracted here
 * and hydrated through the app's own definition loader, so the keys the page prints are the keys the
 * app reads: a renamed field, or a sample the loader quietly ignores, fails this test instead of
 * teaching a shape that never reaches the option record.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { NodeType } from '../../src/micro_otter/nodes/html/js/data/node-type.js';
import NodeControlDropdown from '../../src/micro_otter/nodes/html/js/data/node-control-dropdown.js';

/** Repository root, resolved from this file's folder. */
const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The definition reference the sample is read from. */
const referencePage = path.join(repoRoot, 'docs', 'dev', 'nodes', 'node-definition-reference.md');

/** Heading of the section that documents the dropdown control and its option object. */
const DROPDOWN_HEADING = '### Dropdown Control';

/** Heading of the section that states the option-description rule. */
const OPTION_DESCRIPTIONS_HEADING = '#### Option descriptions';

/** Node type id the extracted sample is hydrated as; only a label for the test. */
const SAMPLE_TYPE_ID = 'sample.operation';

/**
 * Read the reference page.
 * @returns {string} Page text.
 */
function readReferencePage() {
    return readFileSync(referencePage, 'utf-8');
}

/**
 * Return one section of the page, heading included.
 *
 * The section runs from its heading to the next heading of the same or a higher level, so a test can
 * quote from it without matching text elsewhere on the page.
 * @param {string} heading - Heading line, `#` marks included.
 * @returns {string} The section body.
 */
function readSection(heading) {
    const content = readReferencePage();
    const start = content.indexOf(heading);
    assert.notEqual(start, -1, `the page has no "${heading}" section`);

    const level = heading.match(/^#+/)[0].length;
    const next = new RegExp(`\\n#{1,${level}} `).exec(content.slice(start + heading.length));
    return next === null
        ? content.slice(start)
        : content.slice(start, start + heading.length + next.index);
}

/**
 * Return the first fenced JSON block after a heading, parsed.
 * @param {string} heading - Heading the block belongs to.
 * @returns {Record<string, unknown>} The parsed sample.
 */
function readJsonBlockAfter(heading) {
    const content = readReferencePage();
    const start = content.indexOf(heading);
    assert.notEqual(start, -1, `the page has no "${heading}" section`);

    const match = /```json\n([\s\S]*?)```/.exec(content.slice(start));
    assert.ok(match, `the "${heading}" section has no fenced JSON block`);
    return JSON.parse(match[1]);
}

/**
 * Hydrate the page's dropdown sample the way the app hydrates a definition.
 * @returns {{ sample: Record<string, unknown>, control: NodeControlDropdown }} The sample and the
 *     control instance the loader built from it.
 */
function hydrateSample() {
    const sample = readJsonBlockAfter(DROPDOWN_HEADING);
    const nodeType = NodeType.fromDefinition({
        type: SAMPLE_TYPE_ID,
        title: { en: 'Sample' },
        controls: [sample],
    });

    const control = nodeType.getControlById(/** @type {string} */ (sample.id));
    assert.ok(control, `the loader dropped the control "${sample.id}"`);
    assert.ok(
        control instanceof NodeControlDropdown,
        `the loader built a ${control.constructor.name}, not a dropdown`
    );
    return { sample, control };
}

describe('Definition reference — dropdown options', () => {
    it('hydrates the page’s sample as the app hydrates a definition', () => {
        const { sample, control } = hydrateSample();

        assert.equal(control.type, 'dropdown');
        assert.deepEqual(
            control.getOptions().map((option) => option.value),
            /** @type {{ value: unknown }[]} */ (sample.options).map((option) => option.value)
        );
    });

    it('prints only option keys the loader reads', () => {
        const { sample, control } = hydrateSample();
        const hydrated = control.getOptions();

        /** @type {{ value: unknown }[]} */ (sample.options).forEach((option, index) => {
            for (const key of Object.keys(option)) {
                assert.ok(
                    key in hydrated[index],
                    `the page prints option key "${key}", which the loader does not carry`
                );
            }
        });
    });

    it('carries every printed option description into the hydrated option', () => {
        const { sample, control } = hydrateSample();
        const hydrated = control.getOptions();

        /** @type {{ description?: Record<string, string> }[]} */ (sample.options).forEach(
            (option, index) => {
                assert.ok(
                    option.description,
                    'the page’s own sample must describe every option it prints'
                );
                assert.deepEqual(hydrated[index].description, option.description);
            }
        );
    });

    it('states the rule the doc build enforces, exemptions included', () => {
        const section = readSection(OPTION_DESCRIPTIONS_HEADING);

        for (const phrase of [
            'affectsInputs',
            'affectsControls',
            'multi-dropdown',
            'dynamicOptions',
            'describe itself',
            'uv run mo nodes docs',
        ]) {
            assert.ok(
                section.includes(phrase),
                `the option-description rule no longer names "${phrase}"`
            );
        }
    });
});
