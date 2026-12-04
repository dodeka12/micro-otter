// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for the pinned wiring tab of `CollectionView`: it is created once, last in the strip,
 * cannot be closed, dragged or renamed, is not persisted, and never stands in for the active graph.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import { AppEvent, AppPayload } from '../../src/micro_otter/nodes/html/js/core/app-event.js';
import { CollectionView } from '../../src/micro_otter/nodes/html/js/views/collection-view.js';
import { TARGET_PINS_DYNAMIC_SOURCE } from '../../src/micro_otter/nodes/html/js/data/wiring-pin-derivation.js';

const WIRING_VIEW_ID = 'collection-wiring';

/** Payload stub carrying arbitrary detail fields. */
class MockPayload extends AppPayload {
    /**
     * @param {string} payloadTypeId Payload id.
     * @param {object} [detail] Fields to copy onto the payload.
     */
    constructor(payloadTypeId, detail = {}) {
        super(payloadTypeId);
        Object.assign(this, detail);
    }
}

/**
 * Build a graph stub.
 * @param {string} id Graph id.
 * @param {string} name Graph name.
 * @param {object[]} [nodes] Nodes the graph holds.
 * @returns {object} Structural graph.
 */
function createGraphStub(id, name, nodes = []) {
    const listeners = new Set();
    const state = { id, name };

    return {
        getId: () => state.id,
        getName: () => state.name,
        setName: (next) => {
            state.name = next;
        },
        getNodeIds: () => nodes.map((node) => node.getId()),
        getNodes: () => nodes.slice(),
        getNode: (nodeId) => nodes.find((node) => node.getId() === nodeId) || null,
        getConnections: () => [],
        getExecutionType: () => 'continuous',
        getTriggerInterval: () => 500,
        getEnabled: () => true,
        setEnabled: () => {},
        on: (_eventName, listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

/**
 * Build a node stub carrying one pin picker value.
 * @param {string} id Node id.
 * @param {number} pin Stored pin.
 * @returns {object} Structural node.
 */
function createNodeStub(id, pin) {
    return {
        getId: () => id,
        type: 'stdmo.led',
        controlValues: { pinId: pin },
        getDisplayName: () => 'Status LED',
    };
}

/**
 * Build a collection stub with a wiring block and listener counters.
 * @param {{ id?: string, title?: string, graphs?: object[],
 *     notes?: Record<string, Record<string, string>> }} [options] Stub fields.
 * @returns {object} The collection stub plus `state` counters and `emit`.
 */
function createCollectionStub({
    id = 'collection-1',
    title = 'Wiring Collection',
    graphs = [],
    notes = {},
} = {}) {
    const listeners = new Set();
    const graphListeners = new Set();
    const state = { setId: id, setActiveGraphIdxCalls: [], writes: [], unsubscribes: 0 };
    let activeGraphIdx = 0;

    const collection = {
        getId: () => state.setId,
        getTitle: () => title,
        getTargetId: () => 'esp32-devkit',
        getDeviceRuntimeId: () => 'general',
        getHistoryManager: () => null,
        getGraphArray: () => graphs.slice(),
        getGraphById: (graphId) => graphs.find((graph) => graph.getId() === graphId) || null,
        getActiveGraph: () => graphs[activeGraphIdx] || null,
        getActiveGraphIdx: () => activeGraphIdx,
        setActiveGraphIdx: (index) => {
            state.setActiveGraphIdxCalls.push(index);
            activeGraphIdx = index;
        },
        addGraph: (graph) => {
            graphs.push(graph);
        },
        removeGraph: (graphId) => {
            const index = graphs.findIndex((graph) => graph.getId() === graphId);
            if (index < 0 || graphs.length <= 1) {
                return false;
            }
            graphs.splice(index, 1);
            activeGraphIdx = Math.min(activeGraphIdx, graphs.length - 1);
            return true;
        },
        getUniqueGraphName: () => 'Graph 1',
        getUniqueGraphId: () => 'graph-new',
        getWiring: () => ({ version: 1, notes }),
        setWiringNote: (graphId, nodeId, controlId, text) => {
            state.writes.push({ graphId, nodeId, controlId, text });
        },
        on: (_eventName, listener) => {
            listeners.add(listener);
            return () => {
                if (listeners.delete(listener)) {
                    state.unsubscribes += 1;
                }
            };
        },
        onGraphChange: (listener) => {
            graphListeners.add(listener);
            return () => {
                if (graphListeners.delete(listener)) {
                    state.unsubscribes += 1;
                }
            };
        },
        emit: (event) => listeners.forEach((listener) => listener(event)),
        listenerCount: () => listeners.size + graphListeners.size,
        graphListenerCount: () => graphListeners.size,
    };

    state.collection = collection;
    return state;
}

describe('CollectionView pinned wiring tab', () => {
    let dom;
    let container;
    let logs;
    let overlays;
    let workspace;
    let activeCollection;
    let workspaceListeners;

    const i18nStub = {
        t: (key) => key,
        addEventListener: () => {},
        removeEventListener: () => {},
    };

    const runtime = {
        getNodeType: () => ({
            controls: [
                {
                    id: 'pinId',
                    type: 'dropdown',
                    label: 'LED Pin',
                    dynamicOptions: {
                        source: TARGET_PINS_DYNAMIC_SOURCE,
                        capabilityKey: 'digitalOutput',
                    },
                },
            ],
        }),
        getDeviceTarget: () => ({
            getPinCapability: () => ({ label: 'GPIO4' }),
            hasPinCapability: () => true,
        }),
    };

    /**
     * Build an attached CollectionView over one collection stub.
     * @param {{ graphs?: object[], notes?: Record<string, Record<string, string>> }} [options] Stub.
     * @returns {object} The view and the stub state.
     */
    function createView({ graphs = [createGraphStub('graph-1', 'Graph 1')], notes = {} } = {}) {
        const state = createCollectionStub({ graphs, notes });
        activeCollection = state.collection;

        const view = new CollectionView({
            collection: state.collection,
            workspace,
            viewManager: { addOverlay: (overlay) => overlays.push(overlay) },
            i18nService: i18nStub,
            logger: { log: (...args) => logs.push(args) },
        });

        view.attachTo(container);
        return { view, state };
    }

    /**
     * Look up a rendered tab by view id.
     * @param {string} viewId Tab id.
     * @returns {HTMLElement} Tab element.
     */
    function tabFor(viewId) {
        const tab = container.querySelector(`.tabbed-view__tab[data-view-id="${viewId}"]`);
        assert.ok(tab, `tab ${viewId} must be rendered`);
        return tab;
    }

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
        global.window = dom.window;
        global.document = dom.window.document;
        global.HTMLElement = dom.window.HTMLElement;
        global.EventTarget = dom.window.EventTarget;
        global.CustomEvent = dom.window.CustomEvent;
        global.HTMLInputElement = dom.window.HTMLInputElement;
        global.requestAnimationFrame = () => 0;
        global.cancelAnimationFrame = () => {};
        global.ResizeObserver = class ResizeObserver {
            observe() {}
            unobserve() {}
            disconnect() {}
        };

        container = document.createElement('div');
        document.body.appendChild(container);

        logs = [];
        overlays = [];
        activeCollection = null;
        workspaceListeners = new Set();

        workspace = {
            config: {},
            getActiveCollection: () => activeCollection,
            runtimeCollection: {
                getRuntime: () => runtime,
                getActiveRuntime: () => runtime,
            },
            on: (_eventName, listener) => {
                workspaceListeners.add(listener);
                return () => workspaceListeners.delete(listener);
            },
        };
    });

    /**
     * Emit a workspace event to every registered listener.
     * @param {AppEvent} event Event to deliver.
     */
    function emitWorkspace(event) {
        workspaceListeners.forEach((listener) => listener(event));
    }

    afterEach(() => {
        container.remove();
        dom.window.close();
        global.window = undefined;
        global.document = undefined;
        global.HTMLElement = undefined;
        global.EventTarget = undefined;
        global.CustomEvent = undefined;
        global.HTMLInputElement = undefined;
        global.ResizeObserver = undefined;
    });

    it('appends one wiring tab after the graph tabs', () => {
        const { view } = createView({
            graphs: [createGraphStub('graph-1', 'Graph 1'), createGraphStub('graph-2', 'Graph 2')],
        });

        const tabIds = view.views.map((entry) => entry.id);
        assert.deepEqual(tabIds.slice(-1), [WIRING_VIEW_ID]);
        assert.deepEqual(tabIds.slice(0, -1), ['graph-1', 'graph-2']);

        view.detach();
    });

    it('marks the wiring tab as pinned and plain', () => {
        const { view } = createView();
        const tab = tabFor(WIRING_VIEW_ID);

        assert.equal(tab.getAttribute('data-tab-variant'), null);
        assert.equal(tab.classList.contains('tabbed-view__tab--draggable'), false);
        assert.equal(tab.querySelector('.tabbed-view__tab-close'), null);
        // Pinned *and* plain: graph tabs carry no icon either, so the tab must render its title
        // alone. `TabbedView` prints a non-image icon value as a text glyph, so an icon name here
        // would show up as a word beside the label.
        assert.equal(tab.querySelector('.tabbed-view__tab-icon'), null);
        assert.equal(tab.querySelector('.tabbed-view__tab-icon-image'), null);
        assert.equal(
            tab.querySelector('.tabbed-view__tab-label').textContent,
            'collection.wiring.tabTitle'
        );
        assert.ok(view.views.some((entry) => entry.id === WIRING_VIEW_ID));

        view.detach();
    });

    it('creates the tab only once', () => {
        const { view } = createView();

        view._ensureWiringTab();
        view._ensureWiringTab();

        const wiringTabs = view.views.filter((entry) => entry.id === WIRING_VIEW_ID);
        assert.equal(wiringTabs.length, 1);

        view.detach();
    });

    it('refuses to rename the wiring tab and still renames a graph tab', () => {
        const { view } = createView();

        assert.equal(view.beginTabRename(WIRING_VIEW_ID), false);
        const label = tabFor(WIRING_VIEW_ID).querySelector('.tabbed-view__tab-label');
        label.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true }));
        assert.equal(container.querySelector('.tabbed-view__tab-rename-input'), null);

        assert.equal(view.beginTabRename('graph-1'), true);
        assert.ok(container.querySelector('.tabbed-view__tab-rename-input'));

        view.detach();
    });

    it('ignores a context menu on the wiring tab', () => {
        const { view } = createView();

        tabFor(WIRING_VIEW_ID).dispatchEvent(
            new dom.window.MouseEvent('contextmenu', { bubbles: true, clientX: 10, clientY: 10 })
        );

        assert.deepEqual(overlays, []);
        assert.equal(
            logs.some((entry) => entry[0] === 'graph-tab-context-menu-missing-graph'),
            false,
            'the wiring tab must not report a missing graph'
        );

        view.detach();
    });

    it('keeps the pinned tab out of the saved layout and saves a graph id', () => {
        const { view } = createView({
            graphs: [createGraphStub('graph-1', 'Graph 1'), createGraphStub('graph-2', 'Graph 2')],
        });

        view.selectView(WIRING_VIEW_ID);
        const withWiringTabActive = view.serialize();
        assert.equal(
            withWiringTabActive.views.some((entry) => entry.id === WIRING_VIEW_ID),
            false,
            'the pinned tab is rebuilt from code, never restored'
        );
        assert.equal(withWiringTabActive.activeGraphId, 'graph-1');

        view.selectView('graph-2');
        assert.equal(view.serialize().activeGraphId, 'graph-2');

        view.detach();
    });

    it('never publishes a wiring index as the active graph', () => {
        const { view, state } = createView({
            graphs: [createGraphStub('graph-1', 'Graph 1'), createGraphStub('graph-2', 'Graph 2')],
        });
        const callsBefore = state.setActiveGraphIdxCalls.length;

        view.selectView(WIRING_VIEW_ID);

        assert.equal(state.setActiveGraphIdxCalls.length, callsBefore);
        assert.equal(state.collection.getActiveGraphIdx(), 0);

        view.detach();
    });

    it('falls back to a graph tab when the active graph goes while the wiring tab shows', () => {
        const { view, state } = createView({
            graphs: [createGraphStub('graph-1', 'Graph 1'), createGraphStub('graph-2', 'Graph 2')],
        });
        view.selectView(WIRING_VIEW_ID);

        assert.equal(state.collection.removeGraph('graph-1'), true);
        state.collection.emit(
            new AppEvent(
                'graphRemoved',
                new MockPayload('Collection.GraphRemoved.v1', {
                    collectionId: 'collection-1',
                    graphId: 'graph-1',
                })
            )
        );

        assert.equal(view.activeId, 'graph-2');
        assert.notEqual(view.activeId, WIRING_VIEW_ID);

        view.detach();
    });

    it('refuses to move the pinned tab', () => {
        const { view } = createView({
            graphs: [createGraphStub('graph-1', 'Graph 1'), createGraphStub('graph-2', 'Graph 2')],
        });
        const before = view.views.map((entry) => entry.id);

        assert.equal(view.moveView(WIRING_VIEW_ID, 0), false);
        assert.deepEqual(
            view.views.map((entry) => entry.id),
            before
        );
        assert.deepEqual(before.slice(0, -1), ['graph-1', 'graph-2']);

        view.detach();
    });

    it('releases the previous collection on a switch and renders the new notes', () => {
        const { view, state: firstState } = createView();
        view.selectView(WIRING_VIEW_ID);
        assert.equal(
            firstState.collection.graphListenerCount(),
            1,
            'the visited wiring tab subscribes to the graph feed'
        );

        const switched = createCollectionStub({
            id: 'collection-2',
            graphs: [createGraphStub('graph-1', 'Graph 1', [createNodeStub('led-1', 4)])],
            notes: { 'graph-1/led-1': { pinId: 'second bench' } },
        });

        activeCollection = switched.collection;
        emitWorkspace(
            new AppEvent(
                'activeCollectionChanged',
                new MockPayload('Workspace.ActiveCollectionChanged.v1', {
                    collectionId: 'collection-2',
                })
            )
        );

        assert.equal(
            firstState.collection.graphListenerCount(),
            0,
            'the previous wiring tab must release its graph subscription'
        );
        assert.equal(view.views.filter((entry) => entry.id === WIRING_VIEW_ID).length, 1);

        view.selectView(WIRING_VIEW_ID);
        const input = container.querySelector('.collection-wiring-view__note-input');
        assert.ok(input, 'the new wiring tab must render a note field');
        assert.equal(input.value, 'second bench');

        view.detach();
    });
});

