// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Unit tests for the multiline form of `TextControl` (`multiline: true`).
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import { TextControl } from '../../src/micro_otter/nodes/html/js/views/controls/custom-runtime-controls.js';

describe('TextControl multiline', () => {
    let dom;
    let container;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        global.window = dom.window;
        global.document = dom.window.document;
        global.HTMLElement = dom.window.HTMLElement;
        global.HTMLInputElement = dom.window.HTMLInputElement;
        global.HTMLTextAreaElement = dom.window.HTMLTextAreaElement;
        global.EventTarget = dom.window.EventTarget;
        global.Event = dom.window.Event;

        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(() => {
        global.window = undefined;
        global.document = undefined;
        global.HTMLElement = undefined;
        global.HTMLInputElement = undefined;
        global.HTMLTextAreaElement = undefined;
        global.EventTarget = undefined;
        global.Event = undefined;
        dom.window.close();
    });

    it('renders a labelled textarea with the default value', () => {
        const control = new TextControl({
            label: 'Description',
            defaultValue: 'Blink',
            multiline: true,
        });
        control.render(container);

        const wrapper = container.querySelector('.custom-control--text');
        const textarea = container.querySelector('textarea');

        assert.ok(wrapper);
        assert.ok(textarea);
        assert.equal(wrapper.querySelector('.custom-control__label').textContent, 'Description');
        assert.equal(textarea.value, 'Blink');
        assert.equal(textarea.classList.contains('custom-control__input'), true);
        assert.equal(textarea.classList.contains('custom-control__input--textarea'), true);
        assert.equal(container.querySelector('input'), null);
    });

    it('keeps the single-line input when multiline is not requested', () => {
        const control = new TextControl({ label: 'Author', defaultValue: 'Ada' });
        control.render(container);

        const input = container.querySelector('input');

        assert.ok(input);
        assert.equal(input.type, 'text');
        assert.equal(input.value, 'Ada');
        assert.equal(container.querySelector('textarea'), null);
        assert.equal(input.classList.contains('custom-control__input--textarea'), false);
    });

    it('notifies the change callback when the user types', () => {
        const control = new TextControl({ label: 'Description', multiline: true });
        const received = [];
        control.onChange((value) => received.push(value));
        control.render(container);

        const textarea = container.querySelector('textarea');
        textarea.value = 'Blink an LED';
        textarea.dispatchEvent(new window.Event('input', { bubbles: true }));

        assert.deepEqual(received, ['Blink an LED']);
        assert.equal(control.getValue(), 'Blink an LED');
    });

    it('updates the textarea from setValue() without firing a change', () => {
        const control = new TextControl({
            label: 'Description',
            defaultValue: 'first',
            multiline: true,
        });
        const received = [];
        control.onChange((value) => received.push(value));
        control.render(container);

        control.setValue('second');

        assert.equal(container.querySelector('textarea').value, 'second');
        assert.deepEqual(received, []);
    });

    it('defaults to three rows and applies the rows option', () => {
        const defaultControl = new TextControl({ label: 'Description', multiline: true });
        defaultControl.render(container);
        assert.equal(container.querySelector('textarea').rows, 3);

        container.replaceChildren();
        const twoRowControl = new TextControl({ label: 'Source', multiline: true, rows: 2 });
        twoRowControl.render(container);
        assert.equal(container.querySelector('textarea').rows, 2);
    });

    it('renders a disabled textarea and can be re-enabled', () => {
        const control = new TextControl({ label: 'Description', multiline: true, disabled: true });
        control.render(container);

        const textarea = container.querySelector('textarea');
        assert.equal(textarea.disabled, true);

        control.setDisabled(false);
        assert.equal(textarea.disabled, false);
    });

    it('keeps the placeholder in the markup', () => {
        const control = new TextControl({
            label: 'Source',
            placeholder: 'Where from?',
            multiline: true,
        });
        control.render(container);

        assert.equal(container.querySelector('textarea').placeholder, 'Where from?');
        assert.equal(control.element, container.querySelector('textarea'));
    });

    it('renders the read-only content instead of a textarea when readonly wins', () => {
        const control = new TextControl({
            label: 'Description',
            defaultValue: 'fixed',
            multiline: true,
            readonly: true,
        });
        control.render(container);

        assert.equal(container.querySelector('textarea'), null);
        assert.equal(
            container.querySelector('.custom-control__readonly-content').textContent,
            'fixed'
        );
    });
});
