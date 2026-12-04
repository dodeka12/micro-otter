// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

// Workspace.showFirstRunWelcome(): shown once per major.minor, offers the starter demo, persists
// the version it was shown for on every outcome, and never turns a failure into a startup error.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { indexedDB } from 'fake-indexeddb';

import { Workspace } from '../../src/micro_otter/nodes/html/js/core/workspace.js';
import { DemoInsertError } from '../../src/micro_otter/nodes/html/js/core/demo-collection-inserter.js';
import { WorkspaceConfig } from '../../src/micro_otter/nodes/html/js/data/workspace-config.js';

globalThis.indexedDB = indexedDB;

const APP_VERSION = '1.44.3.dev1+gbb05ead28.d20261128';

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
    'demo.picker.title': 'Demo Collections',
    'demo.picker.confirm': 'Insert Demo',
    'demo.picker.cancel': 'Cancel',
    'demo.insert.errorTitle': 'Demo could not be added',
    'demo.issue.node-type-missing': 'Unknown node types: {{types}}',
};

/**
 * Translator double over the keys both demo dialogs render.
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

describe('Workspace.showFirstRunWelcome', () => {
    let dom;
    let modals;
    let errors;
    let inserted;
    let savedConfigs;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
        global.window = dom.window;
        global.document = dom.window.document;
        global.HTMLElement = dom.window.HTMLElement;
        global.CustomEvent = dom.window.CustomEvent;
        global.EventTarget = dom.window.EventTarget;
        dom.window.marked = null;
        globalThis.__MICRO_OTTER_APP_VERSION__ = APP_VERSION;

        modals = [];
        errors = [];
        inserted = [];
        savedConfigs = [];
    });

    afterEach(() => {
        delete globalThis.__MICRO_OTTER_APP_VERSION__;
        delete global.window;
        delete global.document;
        delete global.HTMLElement;
        delete global.CustomEvent;
        delete global.EventTarget;
        dom?.window?.close();
    });

    /**
     * Build a workspace with a fake view manager and a stubbed shelf.
     * @param {object} [options] - Stub behaviour.
     * @param {string|null} [options.storedVersion] - Value already in the config record.
     * @param {() => Promise<object[]>} [options.listDemos] - Shelf read.
     * @param {(demoFile: string) => Promise<object>} [options.insert] - Insert behaviour.
     * @returns {Workspace} The workspace.
     */
    function createWorkspace({ storedVersion = null, listDemos, insert } = {}) {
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
            configStore: {
                saveConfig: async (config) => {
                    savedConfigs.push(config.toData ? config.toData() : config);
                },
            },
        });

        workspace.config = WorkspaceConfig.fromData({ demoWelcomeVersion: storedVersion });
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

    /** Let the awaited version/shelf reads and the dialog open. */
    function flush() {
        return new Promise((resolve) => setTimeout(resolve, 0));
    }

    it('shows nothing when the stored version has the same major.minor', async () => {
        const workspace = createWorkspace({ storedVersion: '1.44.1' });

        await workspace.showFirstRunWelcome();

        assert.deepEqual(modals, [], 'a patch release does not re-show the dialog');
        assert.deepEqual(savedConfigs, [], 'and nothing needs to be written');
    });

    it('shows the dialog once for a stale version and remembers it on cancel', async () => {
        const workspace = createWorkspace({ storedVersion: '1.43.0' });

        const pending = workspace.showFirstRunWelcome();
        await flush();

        assert.equal(modals.length, 1);
        modals[0].cancel();
        await pending;

        assert.equal(workspace.config.demoWelcomeVersion, APP_VERSION);
        assert.equal(savedConfigs.length, 1, 'the version is persisted');
        assert.equal(savedConfigs[0].demoWelcomeVersion, APP_VERSION);
        assert.deepEqual(inserted, [], 'a cancel opens nothing');
    });

    it('offers the starter demo and inserts it on confirm', async () => {
        const workspace = createWorkspace({ storedVersion: null });

        const pending = workspace.showFirstRunWelcome();
        await flush();

        const buttons = Array.from(
            modals[0].container.querySelectorAll('.modal-dialog__footer button')
        );
        const confirm = buttons.find((button) =>
            button.classList.contains('modal-dialog__btn--primary')
        );
        assert.equal(confirm.textContent, 'Open Basics', 'the starter title is offered');
        confirm.click();
        await pending;

        assert.deepEqual(inserted, ['basics.json']);
        assert.equal(workspace.config.demoWelcomeVersion, APP_VERSION);
        assert.equal(savedConfigs.length, 1);
    });

    it('reports a refused starter insert and still remembers the version', async () => {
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

        const pending = workspace.showFirstRunWelcome();
        await flush();
        modals[0].confirm();
        await pending;

        assert.equal(errors.length, 1);
        assert.equal(errors[0].message, 'Unknown node types: hass.hass-bridge');
        assert.equal(workspace.config.demoWelcomeVersion, APP_VERSION);
    });

    it('shows nothing and never throws when the shelf cannot be read', async () => {
        const workspace = createWorkspace({
            listDemos: async () => {
                throw new Error('catalogue unreachable');
            },
        });

        await workspace.showFirstRunWelcome();

        assert.deepEqual(modals, [], 'a broken catalogue must not open an empty dialog');
        assert.deepEqual(inserted, []);
    });
});

