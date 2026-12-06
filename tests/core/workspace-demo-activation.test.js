// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

// Workspace.insertDemoCollection(): the insert is activated through the workspace.
//
// The inserter writes through the `CollectionManager` and publishes there, while the graph canvas
// and the title bar listen on the workspace's `activeCollectionChanged`. This file drives the real
// inserter (its fetches read the shipped demo off disk) against a real store, manager and builder,
// so the assertion is about the routing the app depends on, not about a stubbed insert.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { IDBFactory } from 'fake-indexeddb';

import { Workspace } from '../../src/micro_otter/nodes/html/js/core/workspace.js';
import {
    DemoCollectionInserter,
    DemoInsertError,
} from '../../src/micro_otter/nodes/html/js/core/demo-collection-inserter.js';
import { WorkspaceConfig } from '../../src/micro_otter/nodes/html/js/data/workspace-config.js';

/** The shipped device tree the inserter's URLs point at. */
const DEVICE_ROOT = fileURLToPath(new URL('../../src/micro_otter/nodes/device/', import.meta.url));

/** The collection id the inserter's generator returns; a collection validates it as a UUID v4. */
const DEMO_COLLECTION_ID = '6f1d0f1a-0000-4000-8000-000000000001';

/** The demo the shipped catalogue names as its starter. */
const DEMO_FILE = 'welcome.json';

/**
 * Map one URL the inserter asks for onto the shipped file behind it.
 *
 * The manifest declares `graphsPath: "graphs"`, so the inserter asks for
 * `/device/manifest.json`, `/device/graphs/demo/catalog.json` and
 * `/device/graphs/demo/welcome.json`.
 * @param {string} url - Root-relative device URL.
 * @returns {string} Absolute path of the shipped file.
 */
function demoAsset(url) {
    return path.resolve(DEVICE_ROOT, url.replace(/^\/device\/?/, ''));
}

/**
 * Read one shipped device asset as parsed JSON.
 * @param {string} url - Root-relative device URL.
 * @returns {object} The parsed document.
 */
function readDemoAsset(url) {
    return JSON.parse(readFileSync(demoAsset(url), 'utf8'));
}

describe('Workspace.insertDemoCollection', () => {
    let dom;
    let saved;
    let logEntries;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
        global.window = dom.window;
        global.document = dom.window.document;
        global.HTMLElement = dom.window.HTMLElement;
        global.CustomEvent = dom.window.CustomEvent;
        global.EventTarget = dom.window.EventTarget;

        // A fresh IndexedDB per test keeps the real collection store from carrying records over.
        globalThis.indexedDB = new IDBFactory();

        saved = [];
        logEntries = [];
        globalThis.__microOtterLog = {
            log: (className, reason, level, ...data) =>
                logEntries.push({ className, reason, level, data }),
        };
    });

    afterEach(() => {
        delete globalThis.__microOtterLog;
        delete global.window;
        delete global.document;
        delete global.HTMLElement;
        delete global.CustomEvent;
        delete global.EventTarget;
        dom?.window?.close();
    });

    /**
     * Build a workspace whose config store records every save and whose demo inserter is real.
     *
     * The probe is stubbed `true` because the workspace's runtime catalogue is not loaded here; the
     * store, the manager, the builder and the inserter are the shipped ones.
     * @returns {Workspace} The workspace.
     */
    function createWorkspace() {
        const viewManager = {
            theme: 'standard',
            updateViewContext() {},
            getAvailableThemes() {
                return [];
            },
            setTheme(themeId) {
                return themeId;
            },
        };

        const workspace = new Workspace({
            viewManager,
            i18nService: {
                currentLocale: 'en',
                t: (key) => key,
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
                    saved.push(config);
                },
            },
        });

        workspace.config = WorkspaceConfig.fromData({});
        workspace.demoCollections = new DemoCollectionInserter({
            collectionManager: workspace.collectionManager,
            probe: {
                runtimeAvailable: () => true,
                targetAvailable: () => true,
                nodeTypeAvailable: () => true,
            },
            defaultSource: (title) => `Added from the demo shelf: ${title}`,
            generateCollectionId: () => DEMO_COLLECTION_ID,
            fetchJson: async (url) => readDemoAsset(url),
        });
        return workspace;
    }

    /**
     * Record every event the workspace publishes.
     * @param {Workspace} workspace - The workspace under test.
     * @returns {object[]} The events, in publication order.
     */
    function recordEvents(workspace) {
        const events = [];
        workspace.on('*', (event) => events.push(event));
        return events;
    }

    it('activates the inserted demo through the workspace', async () => {
        const workspace = createWorkspace();
        const events = recordEvents(workspace);

        const collection = await workspace.insertDemoCollection(DEMO_FILE);

        assert.equal(collection.getId(), DEMO_COLLECTION_ID);
        assert.deepEqual(
            events.map((event) => event.name),
            ['activeCollectionChanged'],
            'the canvas and the title bar hear about the demo'
        );
        assert.equal(events[0].detail.collectionId, DEMO_COLLECTION_ID);
        assert.equal(workspace.config.activeCollectionId, DEMO_COLLECTION_ID);
        assert.equal(saved.at(-1).activeCollectionId, DEMO_COLLECTION_ID);
        assert.equal(workspace.getActiveCollection().getId(), DEMO_COLLECTION_ID);
    });

    it("keeps the demo's own target and runtime settings", async () => {
        const workspace = createWorkspace();

        const collection = await workspace.insertDemoCollection(DEMO_FILE);

        assert.equal(collection.getTitle(), 'Blink');
        assert.equal(collection.getTargetId(), 'generic_micropython');
        assert.equal(collection.getDeviceRuntimeId(), 'general');
    });

    it('writes nothing when the demo is refused', async () => {
        const workspace = createWorkspace();
        const existing = await workspace.collectionManager.createCollection({
            title: 'Existing',
            deviceRuntimeId: 'general',
            setActive: true,
        });
        await workspace.setActiveCollectionId(existing.getId());
        const savedAfterSetup = saved.length;
        const events = recordEvents(workspace);

        await assert.rejects(
            () => workspace.insertDemoCollection('missing.json'),
            (error) => error instanceof DemoInsertError
        );

        assert.deepEqual(events, [], 'a refusal publishes no activation');
        assert.equal(saved.length, savedAfterSetup, 'a refusal writes no config');
        assert.equal(workspace.getActiveCollectionId(), existing.getId());
        assert.equal(workspace.config.activeCollectionId, existing.getId());
    });

    it('still returns the collection when activation fails', async () => {
        const workspace = createWorkspace();
        workspace.setActiveCollectionId = async () => {
            throw new Error('config write failed');
        };
        const events = recordEvents(workspace);

        const collection = await workspace.insertDemoCollection(DEMO_FILE);

        assert.equal(collection.getId(), DEMO_COLLECTION_ID);
        assert.equal(
            workspace.collectionManager.getActiveCollectionId(),
            DEMO_COLLECTION_ID,
            'the inserter already made it the manager active collection'
        );
        assert.deepEqual(events, []);
        const logged = logEntries.filter((entry) => entry.reason === 'demo-activation-failed');
        assert.equal(logged.length, 1);
        assert.equal(logged[0].className, 'Workspace');
        assert.equal(logged[0].level, 'warn');
        assert.deepEqual(logged[0].data, [{ error: 'config write failed' }]);
    });
});

