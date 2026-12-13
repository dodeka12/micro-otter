// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import NodeControlDropdown from '../../src/micro_otter/nodes/html/js/data/node-control-dropdown.js';

/**
 * Build a dropdown with one option and return the option as the app exposes it.
 *
 * @param {object} option - Option definition handed to the control.
 * @returns {object} The option as `getOptions()` reports it.
 */
function optionState(option) {
    const control = new NodeControlDropdown({
        id: 'setType',
        type: 'dropdown',
        default: option.value,
        options: [option],
    });
    return control.getOptions()[0];
}

describe('DropdownOption description', () => {
    it('normalizes a plain-string description like the label', () => {
        const option = optionState({
            value: 'set',
            label: 'Set',
            description: 'Writes one value at one index.',
        });

        assert.deepEqual(option.description, { en: 'Writes one value at one index.' });
    });

    it('keeps every locale of a declared description map', () => {
        const option = optionState({
            value: 'sin',
            label: { en: 'Sine', de: 'Sinus' },
            description: {
                en: 'Fills the range with a sine of the given period.',
                de: 'Füllt den Bereich mit einer Sinuskurve der angegebenen Periode.',
            },
        });

        assert.deepEqual(option.description, {
            en: 'Fills the range with a sine of the given period.',
            de: 'Füllt den Bereich mit einer Sinuskurve der angegebenen Periode.',
        });
    });

    it('omits the key entirely when the option declares no description', () => {
        const option = optionState({ value: 'set', label: 'Set' });

        assert.ok(!('description' in option), 'absent description must not create a key');
        assert.deepEqual(Object.keys(option).includes('displayLabel'), false);
    });

    it('carries the description through the control state', () => {
        const control = new NodeControlDropdown({
            id: 'setType',
            type: 'dropdown',
            default: 'set',
            options: [
                { value: 'set', label: 'Set', description: 'Writes one value at one index.' },
                { value: 'fill', label: 'Fill' },
            ],
        });

        const state = control.toState();
        assert.deepEqual(state.options[0].description, { en: 'Writes one value at one index.' });
        assert.ok(!('description' in state.options[1]));
    });

    it('keeps descriptions when the option list is replaced', () => {
        const control = new NodeControlDropdown({
            id: 'pull',
            type: 'dropdown',
            default: 'up',
            options: [{ value: 'up', label: 'Up' }],
        });

        control.setOptions([
            { value: 'up', label: 'Up', description: 'Enables the internal pull-up.' },
        ]);

        assert.deepEqual(control.getOptions()[0].description, {
            en: 'Enables the internal pull-up.',
        });
    });
});
