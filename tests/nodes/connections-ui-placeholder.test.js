// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Connections that touch a placeholder.
 *
 * A placeholder has no socket to attach a curve to, so the connection line is skipped instead of
 * falling back to an invented anchor. The connection itself is never deleted: once the type
 * resolves, the very same link is drawn again.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import ConnectionsUi from '../../src/micro_otter/nodes/html/js/nodes/connections-ui.js';

/**
 * Canvas mock that counts the curves drawn.
 * @returns {object} Context stub with a `strokeCount`.
 */
function createConnectionContext() {
    return {
        strokeCount: 0,
        save() {},
        restore() {},
        beginPath() {},
        moveTo() {},
        bezierCurveTo() {},
        stroke() {
            this.strokeCount += 1;
        },
        createLinearGradient() {
            return { addColorStop() {} };
        },
        set strokeStyle(value) {
            this._strokeStyle = value;
        },
        get strokeStyle() {
            return this._strokeStyle;
        },
        set lineWidth(value) {
            this._lineWidth = value;
        },
        get lineWidth() {
            return this._lineWidth;
        },
        set shadowColor(value) {
            this._shadowColor = value;
        },
        get shadowColor() {
            return this._shadowColor;
        },
        set shadowBlur(value) {
            this._shadowBlur = value;
        },
        get shadowBlur() {
            return this._shadowBlur;
        },
    };
}

/**
 * Node UI stub that reports a fixed connector position per kind.
 * @param {{x: number, y: number}} input Input connector position.
 * @param {{x: number, y: number}} output Output connector position.
 * @returns {object} Node UI stub.
 */
function createNodeUi(input, output) {
    return {
        getConnectorPosition(kind) {
            return kind === 'output' ? output : input;
        },
    };
}

/**
 * Build a graph whose nodes carry the placeholder flag.
 * @param {object} nodesById Node states keyed by id.
 * @returns {object} Graph stub.
 */
function createGraph(nodesById) {
    return {
        getConnections: () => [{ fromNode: 'a', fromIndex: 0, toNode: 'b', toIndex: 0 }],
        getNode(nodeId) {
            return nodesById[nodeId] || null;
        },
        on: () => () => {},
    };
}

const nodeUiMap = () =>
    new Map([
        ['a', createNodeUi({ x: 0, y: 0 }, { x: 10, y: 20 })],
        ['b', createNodeUi({ x: 80, y: 30 }, { x: 0, y: 0 })],
    ]);

describe('ConnectionsUi placeholder connections', () => {
    it('skips a connection whose target type has no definition', () => {
        const graph = createGraph({
            a: { id: 'a', outputs: [{ outputType: 'int' }], definitionMissing: false },
            b: { id: 'b', inputs: [{ allowedTypes: ['int'] }], definitionMissing: true },
        });
        const ui = new ConnectionsUi({ graph });
        const ctx = createConnectionContext();

        ui.drawConnections(ctx, { nodeUiMap: nodeUiMap() });

        assert.equal(ctx.strokeCount, 0);
    });

    it('skips a connection whose source type has no definition', () => {
        const graph = createGraph({
            a: { id: 'a', outputs: [{ outputType: 'int' }], isDefinitionMissing: () => true },
            b: { id: 'b', inputs: [{ allowedTypes: ['int'] }] },
        });
        const ui = new ConnectionsUi({ graph });
        const ctx = createConnectionContext();

        ui.drawConnections(ctx, { nodeUiMap: nodeUiMap() });

        assert.equal(ctx.strokeCount, 0);
    });

    it('draws the same connection again once the type resolves', () => {
        const graph = createGraph({
            a: { id: 'a', outputs: [{ outputType: 'int' }], definitionMissing: false },
            b: { id: 'b', inputs: [{ allowedTypes: ['int'] }], definitionMissing: false },
        });
        const ui = new ConnectionsUi({ graph });
        const ctx = createConnectionContext();

        ui.drawConnections(ctx, { nodeUiMap: nodeUiMap() });

        assert.equal(ctx.strokeCount, 1);
    });

    it('keeps drawing when the graph cannot answer whether a node is a placeholder', () => {
        const graph = {
            getConnections: () => [{ fromNode: 'a', fromIndex: 0, toNode: 'b', toIndex: 0 }],
            on: () => () => {},
        };
        const ui = new ConnectionsUi({ graph });
        const ctx = createConnectionContext();

        assert.doesNotThrow(() => {
            ui.drawConnections(ctx, { nodeUiMap: nodeUiMap() });
        });
        assert.equal(ctx.strokeCount, 1);
    });
});
