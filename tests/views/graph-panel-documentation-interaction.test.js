// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Interaction tests for documentation areas: gesture math, clamping, snapping, keys, history.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createDomHarness } from '../helpers/dom-harness.js';
import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { HistoryManager } from '../../src/micro_otter/nodes/html/js/data/history-manager.js';
import { generateUuidV4 } from '../../src/micro_otter/nodes/html/js/data/uuid.js';
import { DOCUMENTATION_AREA_MIN_SIZE } from '../../src/micro_otter/nodes/html/js/data/documentation-area.js';
import { GraphPanelView } from '../../src/micro_otter/nodes/html/js/views/graph-panel-view.js';

globalThis.requestAnimationFrame = (callback) => setTimeout(() => callback(Date.now()), 0);
globalThis.cancelAnimationFrame = (handle) => clearTimeout(handle);

const I18N = {
    t: (key) => key,
    addEventListener: () => {},
    removeEventListener: () => {},
    getCurrentLanguage: () => 'en',
};

function createPanel({ gridEnabled = false } = {}) {
    const collection = new Collection({
        id: generateUuidV4(),
        title: 'Interaction',
        graphs: [{ id: 'graph-1', name: 'Graph 1', nodes: [], connections: [] }],
    });
    const graph = collection.getActiveGraph();
    const historyManager = new HistoryManager(collection);
    collection.getHistoryManager = () => historyManager;

    const view = new GraphPanelView({
        graph,
        collection,
        i18nService: I18N,
        logger: { log: () => {} },
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    view.attachTo(container);
    view._isVisible = true;
    view.gridEnabled = gridEnabled;
    return { view, graph, historyManager, collection };
}

function fakeEvent(clientX = 0, clientY = 0) {
    return { button: 0, clientX, clientY, preventDefault() {}, stopPropagation() {} };
}

function keyEvent(key) {
    return { key, preventDefault() {} };
}

/**
 * Continue the active gesture by a world-space delta from its recorded start point.
 * @param {object} view - Panel under test.
 * @param {number} dx - Horizontal world delta.
 * @param {number} dy - Vertical world delta.
 */
function dragBy(view, dx, dy) {
    const start = view._documentationAreaDrag.startWorld;
    return view._handleDocumentationAreaPointerMove({ x: start.x + dx, y: start.y + dy });
}

describe('GraphPanelView documentation-area gestures', () => {
    let harness;
    let view;
    let graph;

    beforeEach(() => {
        harness = createDomHarness();
    });

    afterEach(() => {
        view?.dispose();
        view = null;
        harness.cleanup();
    });

    function setup(options) {
        ({ view, graph } = createPanel(options));
    }

    it('moves an area by the pointer delta without changing its size', () => {
        setup({ gridEnabled: false });
        const area = graph.addDocumentationArea({
            bounds: { x: 100, y: 100, width: 300, height: 200 },
        });

        view._handleDocumentationAreaMouseDown({ areaId: area.id, zone: 'header' }, fakeEvent());
        dragBy(view, 60, 40);

        assert.deepEqual(area.bounds, { x: 160, y: 140, width: 300, height: 200 });
        assert.equal(view.activeDocumentationAreaId, area.id);
    });

    it('resizes from the bottom-right corner and never drops below the minimum', () => {
        setup({ gridEnabled: false });
        const area = graph.addDocumentationArea({
            bounds: { x: 100, y: 100, width: 300, height: 200 },
        });

        view._handleDocumentationAreaMouseDown({ areaId: area.id, zone: 'resize' }, fakeEvent());
        dragBy(view, -500, -500);

        assert.equal(area.bounds.x, 100);
        assert.equal(area.bounds.y, 100);
        assert.equal(area.bounds.width, DOCUMENTATION_AREA_MIN_SIZE.width);
        assert.equal(area.bounds.height, DOCUMENTATION_AREA_MIN_SIZE.height);
    });

    it('snaps to grid multiples when snapping is enabled', () => {
        setup({ gridEnabled: true });
        const area = graph.addDocumentationArea({
            bounds: { x: 96, y: 96, width: 288, height: 192 },
        });
        const step = view.constants.GRID_SPACING;

        view._handleDocumentationAreaMouseDown({ areaId: area.id, zone: 'header' }, fakeEvent());
        dragBy(view, 5, -3);

        assert.equal(area.bounds.x % step, 0);
        assert.equal(area.bounds.y % step, 0);
        assert.equal(area.bounds.width, 288);
    });

    it('follows the pointer exactly when snapping is disabled', () => {
        setup({ gridEnabled: false });
        const area = graph.addDocumentationArea({
            bounds: { x: 96, y: 96, width: 288, height: 192 },
        });

        view._handleDocumentationAreaMouseDown({ areaId: area.id, zone: 'header' }, fakeEvent());
        dragBy(view, 5, -3);

        assert.equal(area.bounds.x, 101);
        assert.equal(area.bounds.y, 93);
    });

    it('keeps the area inside the graph bounds when dragged far away', () => {
        setup({ gridEnabled: false });
        const area = graph.addDocumentationArea({
            bounds: { x: 100, y: 100, width: 300, height: 200 },
        });

        view._handleDocumentationAreaMouseDown({ areaId: area.id, zone: 'header' }, fakeEvent());
        dragBy(view, -5000, -5000);

        assert.equal(area.bounds.x, 0);
        assert.equal(area.bounds.y, 0);
    });
});

describe('GraphPanelView documentation-area history and keys', () => {
    let harness;
    let view;
    let graph;
    let historyManager;

    beforeEach(() => {
        harness = createDomHarness();
    });

    afterEach(() => {
        view?.dispose();
        view = null;
        harness.cleanup();
    });

    function setup(options = { gridEnabled: false }) {
        ({ view, graph, historyManager } = createPanel(options));
    }

    it('records exactly one history operation for a whole gesture', () => {
        setup();
        const area = graph.addDocumentationArea({ title: 'Moved' });
        const depthBefore = historyManager.getHistoryDepth();

        view._handleDocumentationAreaMouseDown({ areaId: area.id, zone: 'header' }, fakeEvent());
        dragBy(view, 150, 150);
        dragBy(view, 250, 250);
        assert.equal(historyManager.getHistoryDepth(), depthBefore);
        assert.equal(view._handleDocumentationAreaPointerUp(), true);

        assert.equal(historyManager.getHistoryDepth(), depthBefore + 1);
        historyManager.undo();
        assert.deepEqual(area.bounds, { x: 0, y: 0, width: 320, height: 200 });
    });

    it('restores the start bounds and records nothing when Escape cancels', () => {
        setup();
        const area = graph.addDocumentationArea({
            bounds: { x: 100, y: 100, width: 300, height: 200 },
        });
        const depthBefore = historyManager.getHistoryDepth();

        view._handleDocumentationAreaMouseDown({ areaId: area.id, zone: 'header' }, fakeEvent());
        dragBy(view, 100, 100);
        assert.equal(view._handleDocumentationAreaKeyDown(keyEvent('Escape')), true);

        assert.deepEqual(area.bounds, { x: 100, y: 100, width: 300, height: 200 });
        assert.equal(historyManager.getHistoryDepth(), depthBefore);
    });

    it('deletes the active area through the history pre-hook', () => {
        setup();
        const area = graph.addDocumentationArea({ title: 'Delete me' });
        const order = [];
        const originalBefore = historyManager.beforeDocumentationAreaRemove.bind(historyManager);
        historyManager.beforeDocumentationAreaRemove = (areaId) => {
            order.push('before');
            originalBefore(areaId);
        };
        const originalRemove = graph.removeDocumentationArea.bind(graph);
        graph.removeDocumentationArea = (areaId) => {
            order.push('remove');
            return originalRemove(areaId);
        };

        view.setActiveDocumentationArea(area.id);
        assert.equal(view._handleDocumentationAreaKeyDown(keyEvent('Delete')), true);

        assert.deepEqual(order, ['before', 'remove']);
        assert.equal(graph.getDocumentationAreas().length, 0);
        assert.equal(view.activeDocumentationAreaId, null);

        historyManager.undo();
        const restored = graph.getDocumentationAreas();
        assert.equal(restored.length, 1);
        assert.equal(restored[0].id, area.id);
    });

    it('keeps node deletion winning over an active area', () => {
        setup();
        const node = graph.addNode({ type: 'test-node', x: 10, y: 10 });
        const area = graph.addDocumentationArea({ title: 'Bystander' });
        view.setActiveDocumentationArea(area.id);
        view.selection.selectedNodes.add(node.id);

        assert.equal(view._handleDocumentationAreaKeyDown(keyEvent('Delete')), false);
        assert.equal(graph.getDocumentationAreas().length, 1);
    });

    it('clears the active area on Escape when idle', () => {
        setup();
        const area = graph.addDocumentationArea({ title: 'Active' });
        view.setActiveDocumentationArea(area.id);

        assert.equal(view._handleDocumentationAreaKeyDown(keyEvent('Escape')), true);
        assert.equal(view.activeDocumentationAreaId, null);
    });

    it('declines every area key when nothing is active', () => {
        setup();

        assert.equal(view._handleDocumentationAreaKeyDown(keyEvent('Delete')), false);
        assert.equal(view._handleDocumentationAreaKeyDown(keyEvent('Escape')), false);
        assert.equal(view._handleDocumentationAreaKeyDown(keyEvent('F2')), false);
        assert.equal(view._handleDocumentationAreaPointerUp(), false);
    });
});
describe('GraphPanelView documentation-area resize directions', () => {
    let harness;
    let view;
    let graph;
    let historyManager;

    beforeEach(() => {
        harness = createDomHarness();
    });

    afterEach(() => {
        view?.dispose();
        view = null;
        harness.cleanup();
    });

    const BOX = { x: 100, y: 100, width: 300, height: 200 };

    /**
     * Build a panel and add one area at `bounds`.
     * @param {object} [bounds] - Area bounds; defaults to the reference box.
     * @param {object} [options] - Panel options, e.g. `{ gridEnabled: true }`.
     * @returns {object} The added area.
     */
    function freshArea(bounds = BOX, options = { gridEnabled: false }) {
        ({ view, graph, historyManager } = createPanel(options));
        return graph.addDocumentationArea({ bounds: { ...bounds } });
    }

    /**
     * Start a resize gesture on `area`.
     * @param {object} area - Area under test.
     * @param {string} [edge] - Grabbed direction; omit to send a hit without an edge.
     */
    function startResize(area, edge) {
        const hit = { areaId: area.id, zone: 'resize' };
        if (edge !== undefined) {
            hit.edge = edge;
        }
        view._handleDocumentationAreaMouseDown(hit, fakeEvent());
    }

    it('pins the opposite edges in every direction', () => {
        const cases = [
            { edge: 'e', dx: 50, dy: 0, bounds: { x: 100, y: 100, width: 350, height: 200 } },
            { edge: 'w', dx: 60, dy: 0, bounds: { x: 160, y: 100, width: 240, height: 200 } },
            { edge: 's', dx: 0, dy: 40, bounds: { x: 100, y: 100, width: 300, height: 240 } },
            { edge: 'sw', dx: -40, dy: 30, bounds: { x: 60, y: 100, width: 340, height: 230 } },
            { edge: 'ne', dx: 50, dy: -30, bounds: { x: 100, y: 70, width: 350, height: 230 } },
            { edge: 'se', dx: 50, dy: 40, bounds: { x: 100, y: 100, width: 350, height: 240 } },
        ];

        for (const testCase of cases) {
            const area = freshArea();
            startResize(area, testCase.edge);
            dragBy(view, testCase.dx, testCase.dy);

            assert.deepEqual(area.bounds, testCase.bounds, `direction ${testCase.edge}`);
            view.dispose();
            view = null;
        }
    });

    it('stops at the minimum size instead of flipping through it', () => {
        const minWidth = DOCUMENTATION_AREA_MIN_SIZE.width;
        const minHeight = DOCUMENTATION_AREA_MIN_SIZE.height;
        const cases = [
            { edge: 'e', dx: -400, dy: 0, bounds: { x: 100, y: 100, width: minWidth, height: 200 } },
            { edge: 'w', dx: 400, dy: 0, bounds: { x: 280, y: 100, width: minWidth, height: 200 } },
            { edge: 's', dx: 0, dy: -400, bounds: { x: 100, y: 100, width: 300, height: minHeight } },
            { edge: 'ne', dx: 0, dy: 400, bounds: { x: 100, y: 220, width: 300, height: minHeight } },
            { edge: 'sw', dx: 600, dy: 0, bounds: { x: 280, y: 100, width: minWidth, height: 200 } },
        ];

        for (const testCase of cases) {
            const area = freshArea();
            startResize(area, testCase.edge);
            dragBy(view, testCase.dx, testCase.dy);

            assert.deepEqual(area.bounds, testCase.bounds, `minimum from ${testCase.edge}`);
            view.dispose();
            view = null;
        }
    });

    it('snaps the moving edge onto the grid, not the size', () => {
        const cases = [
            {
                edge: 'e',
                bounds: { x: 0, y: 0, width: 320, height: 200 },
                dx: 20,
                dy: 0,
                expect: { x: 0, y: 0, width: 352, height: 200 },
            },
            {
                edge: 'w',
                bounds: { x: 32, y: 0, width: 320, height: 200 },
                dx: -20,
                dy: 0,
                expect: { x: 0, y: 0, width: 352, height: 200 },
            },
            {
                edge: 's',
                bounds: { x: 0, y: 0, width: 320, height: 200 },
                dx: 0,
                dy: 20,
                expect: { x: 0, y: 0, width: 320, height: 224 },
            },
            {
                edge: 'ne',
                bounds: { x: 0, y: 64, width: 320, height: 200 },
                dx: 20,
                dy: -20,
                expect: { x: 0, y: 32, width: 352, height: 232 },
            },
        ];

        for (const testCase of cases) {
            const area = freshArea(testCase.bounds, { gridEnabled: true });
            const gridStep = view.constants.GRID_SPACING;
            startResize(area, testCase.edge);
            dragBy(view, testCase.dx, testCase.dy);

            assert.deepEqual(area.bounds, testCase.expect, `snapped ${testCase.edge}`);
            // The grabbed edge itself is on the grid, which a multiple-of-step size would not prove.
            if (testCase.edge === 'e' || testCase.edge === 'ne') {
                assert.equal((area.bounds.x + area.bounds.width) % gridStep, 0);
            }
            if (testCase.edge === 'w') {
                assert.equal(area.bounds.x % gridStep, 0);
            }
            if (testCase.edge === 's') {
                assert.equal((area.bounds.y + area.bounds.height) % gridStep, 0);
            }
            if (testCase.edge === 'ne') {
                assert.equal(area.bounds.y % gridStep, 0);
            }
            view.dispose();
            view = null;
        }
    });

    it('clamps the moving edge and leaves the anchor where it was', () => {
        const cases = [
            {
                edge: 'w',
                dx: -500,
                dy: 0,
                expect: { x: 0, y: 100, width: 400, height: 200 },
            },
            {
                edge: 'ne',
                dx: 0,
                dy: -500,
                expect: { x: 100, y: 0, width: 300, height: 300 },
            },
            {
                edge: 'sw',
                dx: 5000,
                dy: 0,
                expect: { x: 280, y: 100, width: 120, height: 200 },
            },
        ];

        for (const testCase of cases) {
            const area = freshArea();
            startResize(area, testCase.edge);
            dragBy(view, testCase.dx, testCase.dy);

            assert.deepEqual(area.bounds, testCase.expect, `clamped ${testCase.edge}`);
            // The anchored edge did not slide: right stays at 400, bottom stays at 300.
            if (testCase.edge === 'w' || testCase.edge === 'sw') {
                assert.equal(area.bounds.x + area.bounds.width, 400);
            }
            if (testCase.edge === 'ne') {
                assert.equal(area.bounds.y + area.bounds.height, 300);
            }
            view.dispose();
            view = null;
        }
    });

    it('caps the east growth at the world width', () => {
        const area = freshArea();
        const world = view.viewportModule.gridSizeWorld;

        startResize(area, 'e');
        dragBy(view, world.width + 1000, 0);

        assert.deepEqual(area.bounds, { x: 100, y: 100, width: world.width, height: 200 });
    });

    it('records exactly one history operation for a multi-step resize', () => {
        const area = freshArea();
        const depthBefore = historyManager.getHistoryDepth();

        startResize(area, 'ne');
        dragBy(view, 20, -20);
        dragBy(view, 50, -30);
        assert.equal(historyManager.getHistoryDepth(), depthBefore);
        assert.equal(view._handleDocumentationAreaPointerUp(), true);

        assert.equal(historyManager.getHistoryDepth(), depthBefore + 1);
        historyManager.undo();
        assert.deepEqual(area.bounds, BOX);
    });

    it('restores the start bounds and records nothing when Escape cancels a drag', () => {
        const area = freshArea();
        const depthBefore = historyManager.getHistoryDepth();

        startResize(area, 'w');
        dragBy(view, -300, 0);
        assert.equal(view._handleDocumentationAreaKeyDown(keyEvent('Escape')), true);

        assert.deepEqual(area.bounds, BOX);
        assert.equal(historyManager.getHistoryDepth(), depthBefore);
    });

    it('reports the gesture mode to the graph with the area id', () => {
        const area = freshArea();
        const modes = [];
        const originalStart = graph.startDocumentationAreaDrag.bind(graph);
        graph.startDocumentationAreaDrag = (areaId, mode) => {
            modes.push(mode);
            originalStart(areaId, mode);
        };

        startResize(area, 'e');
        view._handleDocumentationAreaPointerUp();
        view._handleDocumentationAreaMouseDown({ areaId: area.id, zone: 'header' }, fakeEvent());
        view._handleDocumentationAreaPointerUp();

        assert.deepEqual(modes, ['resize', 'move']);
    });

    it('treats a resize hit without a direction as the bottom-right corner', () => {
        const area = freshArea();

        startResize(area, undefined);
        dragBy(view, 50, 40);

        assert.deepEqual(area.bounds, { x: 100, y: 100, width: 350, height: 240 });
    });

    it('shows the grabbed direction in the cursor on press', () => {
        const area = freshArea();
        const cursors = [];
        view.setCursor = (value) => cursors.push(value);

        const cases = [
            ['ne', 'nesw-resize'],
            ['sw', 'nesw-resize'],
            ['se', 'nwse-resize'],
            ['e', 'ew-resize'],
            ['w', 'ew-resize'],
            ['s', 'ns-resize'],
        ];

        for (const [edge, cursor] of cases) {
            startResize(area, edge);
            assert.equal(cursors.at(-1), cursor, `cursor for ${edge}`);
            view._handleDocumentationAreaPointerUp();
        }
    });

    it('names the band under the pointer in the hover cursor', () => {
        freshArea();
        const cursors = [];
        view.setCursor = (value) => cursors.push(value);

        const cases = [
            [{ x: 395, y: 105 }, 'nesw-resize', 'north-east corner'],
            [{ x: 105, y: 295 }, 'nesw-resize', 'south-west corner'],
            [{ x: 395, y: 295 }, 'nwse-resize', 'south-east corner'],
            [{ x: 398, y: 200 }, 'ew-resize', 'east strip'],
            [{ x: 102, y: 200 }, 'ew-resize', 'west strip'],
            [{ x: 250, y: 297 }, 'ns-resize', 'south strip'],
            [{ x: 250, y: 110 }, 'move', 'header'],
            [{ x: 250, y: 200 }, 'grab', 'body'],
        ];

        for (const [point, cursor, label] of cases) {
            view._handleDocumentationAreaPointerMove(point);
            assert.equal(cursors.at(-1), cursor, `cursor over the ${label}`);
        }
    });

    it('reports the resize band of the selected box only', () => {
        const area = freshArea();

        assert.equal(view._hitTestActiveDocumentationAreaEdge({ x: 396, y: 296 }), null);

        view.setActiveDocumentationArea(area.id);

        assert.deepEqual(view._hitTestActiveDocumentationAreaEdge({ x: 396, y: 296 }), {
            areaId: area.id,
            zone: 'resize',
            edge: 'se',
        });
        // The body is not a band: the press there keeps its old meaning.
        assert.equal(view._hitTestActiveDocumentationAreaEdge({ x: 250, y: 200 }), null);
    });

    it('reports the selected band even when a later box covers that corner', () => {
        const first = freshArea();
        const second = graph.addDocumentationArea({ bounds: { ...BOX } });

        view.setActiveDocumentationArea(first.id);

        assert.equal(view._hitTestDocumentationArea({ x: 396, y: 296 }).areaId, second.id);
        assert.equal(view._hitTestActiveDocumentationAreaEdge({ x: 396, y: 296 }).areaId, first.id);
    });
});


