// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

// DemoWelcomeDialogView: the starter offer, the one-action fallback without a catalogue, the
// browse button closing the dialog before it opens the picker, and the documentation link.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { JSDOM } from 'jsdom';

import { DemoWelcomeDialogView } from '../../src/micro_otter/nodes/html/js/views/demo-welcome-dialog-view.js';

const require = createRequire(import.meta.url);
const marked = require(path.resolve('src/micro_otter/nodes/html/vendor/marked/marked.umd.js'));

const DOCS_URL = 'https://example.org/docs/';

const TRANSLATIONS = {
    'demo.welcome.title': 'Welcome to Micro-Otter',
    'demo.welcome.intro': 'Collections are the programs you build.',
    'demo.welcome.pointerMenu': '- **Collection → Browse demos** lists every demo.',
    'demo.welcome.pointerSettings': '- Settings holds the language and the theme.',
    'demo.welcome.pointerDocs': '- The [documentation]({{url}}) explains the rest.',
    'demo.welcome.browse': 'Browse demos',
    'demo.welcome.openStarter': 'Open {{title}}',
    'demo.welcome.notNow': 'Not now',
    'demo.welcome.start': 'Start',
};

/**
 * Translator double over the `demo.welcome.*` keys.
 * @param {string} key - Locale key.
 * @param {object} [params] - Interpolation values.
 * @returns {string} Translated text, or the key.
 */
function translate(key, params = {}) {
    const template = TRANSLATIONS[key];
    if (typeof template !== 'string') {
        return key;
    }
    return template.replace(/\{\{(\w+)\}\}/g, (match, name) =>
        name in params ? String(params[name]) : match
    );
}

const i18nService = {
    currentLocale: 'en',
    t: translate,
    addEventListener: () => {},
    removeEventListener: () => {},
};

describe('DemoWelcomeDialogView', () => {
    let dom;
    let container;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
        global.window = dom.window;
        global.document = dom.window.document;
        global.HTMLElement = dom.window.HTMLElement;
        global.CustomEvent = dom.window.CustomEvent;
        global.EventTarget = dom.window.EventTarget;
        // The Markdown pointer list needs the vendored lexer, as the app loads it in the page.
        dom.window.marked = marked;

        container = dom.window.document.createElement('div');
        dom.window.document.body.appendChild(container);
    });

    afterEach(() => {
        container?.remove();
        delete global.window;
        delete global.document;
        delete global.HTMLElement;
        delete global.CustomEvent;
        delete global.EventTarget;
        dom?.window?.close();
    });

    /**
     * Attach a welcome dialog.
     * @param {object} [options] - Option overrides.
     * @returns {DemoWelcomeDialogView} The attached dialog.
     */
    function createDialog(options = {}) {
        const dialog = new DemoWelcomeDialogView({
            starterTitle: 'Basics',
            docsUrl: DOCS_URL,
            onBrowseDemos: () => {},
            i18nService,
            ...options,
        });
        dialog.attachTo(container);
        return dialog;
    }

    /** Footer buttons of the rendered dialog. */
    function footerButtons() {
        return Array.from(container.querySelectorAll('.modal-dialog__footer button'));
    }

    it('offers the starter demo and a way to decline it', () => {
        createDialog();

        const [confirm, cancel] = footerButtons();
        assert.equal(confirm.textContent, 'Open Basics', 'the starter title is interpolated');
        assert.equal(confirm.classList.contains('modal-dialog__btn--primary'), true);
        assert.equal(cancel.textContent, 'Not now');
        assert.equal(container.querySelector('.modal-dialog__title').textContent, 'Welcome to Micro-Otter');
        assert.ok(
            container.querySelector('.demo-welcome__intro').textContent.includes(
                'Collections are the programs you build.'
            )
        );
    });

    it('has a single action when the catalogue offers no starter', () => {
        createDialog({ starterTitle: null });

        const buttons = footerButtons();
        assert.equal(buttons.length, 1, 'no cancel button without a catalogue');
        assert.equal(buttons[0].textContent, 'Start');
    });

    it('closes the dialog before it opens the picker', () => {
        const order = [];
        const dialog = createDialog({ onBrowseDemos: () => order.push('browse') });
        dialog.on('cancel', () => order.push('cancel'));

        container.querySelector('.demo-welcome__actions button').click();

        assert.deepEqual(order, ['cancel', 'browse']);
    });

    it('renders the documentation pointer as a safe external link', () => {
        createDialog();

        const link = container.querySelector('.view-markdown a');
        assert.ok(link, 'the pointer list renders a link');
        assert.equal(link.getAttribute('href'), DOCS_URL);
        assert.equal(link.getAttribute('target'), '_blank');
        const rel = link.getAttribute('rel') || '';
        assert.ok(rel.includes('noopener'), 'rel keeps noopener');
        assert.ok(rel.includes('noreferrer'), 'rel keeps noreferrer');
    });
});
