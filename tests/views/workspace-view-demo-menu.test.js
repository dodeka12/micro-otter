// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

// The demo menu leaf: `Collection → Browse demos` sits after `upload-json` and routes into
// `Workspace.openDemoPicker()`, the one flow shared with the welcome dialog. The dialog itself,
// the insert and its refusal are covered by `tests/core/workspace-demo-picker.test.js`.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import { WorkspaceView } from '../../src/micro_otter/nodes/html/js/views/workspace-view.js';
import { IconProvider } from '../../src/micro_otter/nodes/html/js/views/icon-provider.js';

const i18nService = {
    currentLocale: 'en',
    availableLocales: [{ code: 'en', label: 'English' }],
    t: (key) => key,
    addEventListener: () => {},
    removeEventListener: () => {},
};

/** Minimal active-collection stub the workspace view reads while it renders. */
function collectionStub() {
    return {
        getId: () => 'col-1',
        getTitle: () => 'Collection One',
        getDeviceRuntimeId: () => 'general',
        getTargetId: () => 'esp32',
        getGraphArray: () => [],
        getActiveGraph: () => null,
        getHistoryManager: () => ({
            canUndo: () => false,
            canRedo: () => false,
            undo: () => false,
            redo: () => false,
        }),
        onChange: () => () => {},
        on: () => () => {},
    };
}

describe('WorkspaceView demo menu leaf', () => {
    let dom;
    let container;
    let pickerCalls;
    let workspace;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
        global.window = dom.window;
        global.document = dom.window.document;
        global.HTMLElement = dom.window.HTMLElement;
        global.CustomEvent = dom.window.CustomEvent;
        global.EventTarget = dom.window.EventTarget;
        global.ResizeObserver = class ResizeObserver {
            observe() {}
            unobserve() {}
            disconnect() {}
        };

        container = dom.window.document.createElement('div');
        dom.window.document.body.appendChild(container);

        pickerCalls = [];
        workspace = {
            collections: new Map([['col-1', collectionStub()]]),
            activeCollectionId: 'col-1',
            collectionManager: { removeGraph: () => true },
            on: () => () => {},
            getCollectionIds: () => ['col-1'],
            getActiveCollectionId: () => 'col-1',
            getActiveCollection: () => workspace.collections.get('col-1'),
            listAvailableRuntimes: () => [{ id: 'general', name: 'General' }],
            listTargetsForRuntime: () => [{ id: 'esp32', name: 'ESP32' }],
            openDemoPicker: async () => {
                pickerCalls.push('open');
                return null;
            },
        };
    });

    afterEach(() => {
        container?.remove();
        delete global.window;
        delete global.document;
        delete global.HTMLElement;
        delete global.CustomEvent;
        delete global.EventTarget;
        delete global.ResizeObserver;
        dom?.window?.close();
    });

    /**
     * Build an attached workspace view.
     * @returns {WorkspaceView} The attached view.
     */
    function createView() {
        const view = new WorkspaceView({
            workspace,
            viewManager: { addOverlay: () => {}, showConfirmation: async () => true, showModal: () => {} },
            i18nService,
            logger: () => {},
        });
        view.attachTo(container);
        return view;
    }

    it('offers Browse demos inside the collection group, after upload-json', () => {
        const items = createView()._buildMenuItems({ canUpload: true });
        const group = items.find((item) => item.id === 'group-collection');

        assert.deepEqual(
            group.menu.items.map((child) => child.id),
            ['download-json', 'upload-json', 'browse-demos']
        );

        const leaf = group.menu.items.find((child) => child.id === 'browse-demos');
        assert.equal(leaf.label, 'menu.item.browseDemos');
        assert.equal(leaf.icon, IconProvider.fileOpen);
    });

    it('routes the leaf into the shared workspace picker flow exactly once', async () => {
        const view = createView();

        view._handleMenuItemSelect({ id: 'browse-demos', label: 'Browse demos' });
        await new Promise((resolve) => setTimeout(resolve, 0));

        assert.deepEqual(pickerCalls, ['open']);
    });
});
