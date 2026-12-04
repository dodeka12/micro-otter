// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

// Workspace.openDemoPicker(): the one picker flow. It reads the shelf through the inserter, shows
// the picker once, inserts through `insertDemoCollection()` and reports a refusal in the error
// dialog. A cancel and a refusal both resolve to `null` and write nothing.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { indexedDB } from 'fake-indexeddb';

import { Workspace } from '../../src/micro_otter/nodes/html/js/core/workspace.js';
import { DemoInsertError } from '../../src/micro_otter/nodes/html/js/core/demo-collection-inserter.js';
import { WorkspaceConfig } from '../../src/micro_otter/nodes/html/js/data/workspace-config.js';

globalThis.indexedDB = indexedDB;

const TRANSLATIONS = {
    'demo.picker.title': 'Demo Collections',
    'demo.picker.confirm': 'Insert Demo',
    'demo.picker.cancel': 'Cancel',
    'demo.picker.empty': 'This build ships no demo collections.',
    'demo.insert.errorTitle': 'Demo could not be added',
    'demo.issue.node-type-missing': 'Unknown node types: {{types}}',
};

/**
 * Translator double over the keys the picker flow renders.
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

/**
 * One shelf row.
 * @param {string} file - Demo file name.
 * @param {string} title - The demo's own title.
 * @param {boolean} [starter] - Whether the catalogue names it the starter.
 * @returns {object} A `DemoCollectionListItem`-shaped row.
 */
function shelfItem(file, title, starter = false) {
    return {
        file,
        title,
        tags: ['basics'],
        attribution: {
            author: 'Micro-Otter project',
            licence: 'GPL-3.0-only',
            licenceUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
        },
        starter,
        issues: [],
    };
}

describe('Workspace.openDemoPicker', () => {
    let dom;
    let modals;
    let errors;
    let inserted;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
        global.window = dom.window;
        global.document = dom.window.document;
        global.HTMLElement = dom.window.HTMLElement;
        global.CustomEvent = dom.window.CustomEvent;
        global.EventTarget = dom.window.EventTarget;

        modals = [];
        errors = [];
        inserted = [];
    });

    afterEach(() => {
        delete global.window;
        delete global.document;
        delete global.HTMLElement;
        delete global.CustomEvent;
        delete global.EventTarget;
        dom?.window?.close();
    });

    /**
     * Build a workspace whose shelf and insert are stubbed.
     * @param {object} [options] - Stub behaviour.
     * @param {() => Promise<object[]>} [options.listDemos] - Shelf read.
     * @param {(demoFile: string) => Promise<object>} [options.insert] - Insert behaviour.
     * @returns {Workspace} The workspace.
     */
    function createWorkspace({ listDemos, insert } = {}) {
        const viewManager = {
            theme: 'standard',
            updateViewContext() {},
            getAvailableThemes() {
                return [];
            },
            setTheme(themeId) {
                return themeId;
            },
            showModal(dialog) {
                modals.push(dialog);
                const host = dom.window.document.createElement('div');
                dom.window.document.body.appendChild(host);
                dialog.attachTo(host);
                return dialog;
            },
            showError: async (options) => {
                errors.push(options);
            },
        };

        const workspace = new Workspace({
            viewManager,
            i18nService: {
                currentLocale: 'en',
                t: translate,
                addEventListener: () => {},
                removeEventListener: () => {},
            },
            splashScreen: {
                isVisible: false,
                updateProgress() {},
                show: async () => {},
                hide: async () => {},
                destroy() {},
            },
            configStore: { saveConfig: async () => {} },
        });

        workspace.config = WorkspaceConfig.fromData({});
        workspace.demoCollections = {
            listDemos: listDemos ?? (async () => [shelfItem('basics.json', 'Basics', true)]),
            insert: async (demoFile) => {
                inserted.push(demoFile);
                if (insert) {
                    return insert(demoFile);
                }
                return { getId: () => 'new-collection' };
            },
        };
        return workspace;
    }

    /** Let the awaited shelf read and the dialog open. */
    function flush() {
        return new Promise((resolve) => setTimeout(resolve, 0));
    }

    /**
     * Choose a demo in the open picker and confirm it.
     * @param {string} demoFile - Demo file name to select.
     */
    function chooseAndConfirm(demoFile) {
        const dialog = modals[0];
        const radio = dialog.container.querySelector(`input[data-demo-file="${demoFile}"]`);
        radio.checked = true;
        radio.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
        dialog.container.querySelector('.modal-dialog__btn--primary').click();
    }

    it('opens the picker once and inserts the chosen demo', async () => {
        const workspace = createWorkspace();

        const pending = workspace.openDemoPicker();
        await flush();

        assert.equal(modals.length, 1, 'exactly one picker');
        chooseAndConfirm('basics.json');
        const collection = await pending;

        assert.deepEqual(inserted, ['basics.json']);
        assert.equal(collection.getId(), 'new-collection');
        assert.deepEqual(errors, []);
    });

    it('reports a refused insert and resolves to null', async () => {
        const workspace = createWorkspace({
            insert: async () => {
                throw new DemoInsertError('Demo does not fit', [
                    {
                        code: 'node-type-missing',
                        detail: 'hass.hass-bridge',
                        nodeTypes: ['hass.hass-bridge'],
                    },
                ]);
            },
        });

        const pending = workspace.openDemoPicker();
        await flush();
        chooseAndConfirm('basics.json');
        const collection = await pending;

        assert.equal(collection, null);
        assert.equal(errors.length, 1, 'one error dialog');
        assert.equal(errors[0].title, 'Demo could not be added');
        assert.equal(errors[0].message, 'Unknown node types: hass.hass-bridge');
    });

    it('inserts nothing when the picker is cancelled', async () => {
        const workspace = createWorkspace();

        const pending = workspace.openDemoPicker();
        await flush();

        const cancel = Array.from(
            modals[0].container.querySelectorAll('.modal-dialog__footer button')
        ).find((button) => button.textContent === 'Cancel');
        cancel.click();

        assert.equal(await pending, null);
        assert.deepEqual(inserted, []);
        assert.deepEqual(errors, []);
    });

    it('still opens the picker when the shelf cannot be read', async () => {
        const workspace = createWorkspace({
            listDemos: async () => {
                throw new Error('catalogue unreachable');
            },
        });

        const pending = workspace.openDemoPicker();
        await flush();

        assert.equal(modals.length, 1, 'the user sees the empty state, not nothing');
        const message = modals[0].container.querySelector('.demo-picker .message-view');
        assert.equal(message.hidden, false);
        assert.equal(message.textContent, 'This build ships no demo collections.');

        modals[0].cancel();
        assert.equal(await pending, null);
    });
});

