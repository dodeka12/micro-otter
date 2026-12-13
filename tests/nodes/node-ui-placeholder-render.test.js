// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file The placeholder variant of the node box.
 *
 * A node whose type no installed definition provides draws as a plain box that names the type it
 * asked for and explains which package would supply it — no connector rows, no control rows. The
 * same node with a resolved definition draws all of them, so the branch cannot leak into the
 * ordinary rendering path.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { hitTestNode } from '../../src/micro_otter/nodes/html/js/nodes/node-ui-hit-testing.js';
import { drawNode } from '../../src/micro_otter/nodes/html/js/nodes/node-ui-rendering.js';

/**
 * Canvas mock that records what the node box paints.
 * @returns {object} Context stub plus the recorded texts, stroke colours and rounded rectangles.
 */
function createMockContext() {
    const texts = [];
    const strokeStyles = [];
    const roundRects = [];

    return {
        texts,
        strokeStyles,
        roundRects,
        save() {},
        restore() {},
        beginPath() {},
        closePath() {},
        roundRect(x, y, width, height) {
            roundRects.push({ x, y, width, height });
        },
        fill() {},
        clip() {},
        fillRect() {},
        strokeRect() {},
        drawImage() {},
        moveTo() {},
        lineTo() {},
        quadraticCurveTo() {},
        bezierCurveTo() {},
        translate() {},
        rotate() {},
        scale() {},
        arc() {},
        fillText(text) {
            texts.push(String(text));
        },
        stroke() {
            strokeStyles.push(this._strokeStyle);
        },
        measureText(text) {
            return { width: String(text).length * 7 };
        },
        set fillStyle(value) {
            this._fillStyle = value;
        },
        get fillStyle() {
            return this._fillStyle;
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
        set globalAlpha(value) {
            this._globalAlpha = value;
        },
        get globalAlpha() {
            return this._globalAlpha;
        },
        set textAlign(value) {
            this._textAlign = value;
        },
        get textAlign() {
            return this._textAlign;
        },
        set textBaseline(value) {
            this._textBaseline = value;
        },
        get textBaseline() {
            return this._textBaseline;
        },
        set font(value) {
            this._font = value;
        },
        get font() {
            return this._font;
        },
        lineCap: 'round',
        lineJoin: 'round',
    };
}

const style = {
    bodyColor: '#111',
    selectedBorderColor: '#fff',
    borderColor: '#999',
    headerColor: '#222',
    textColor: '#eee',
};

/** Capability-error border colour the node box paints for an unusable node. */
const CAPABILITY_ISSUE_BORDER_COLOR = '#f87171';

/**
 * Build the node data of a placeholder, with the ports and controls an installed definition would
 * have provided. They stay on the object so the test proves the renderer ignores them.
 * @param {object} [overrides] Fields to override.
 * @returns {object} Structural node state.
 */
function placeholderNode(overrides = {}) {
    return {
        id: 'node-1',
        type: 'hello.greet',
        x: 10,
        y: 20,
        width: 260,
        height: 200,
        collapsed: false,
        controls: [{ id: 'volume', type: 'number', label: 'Volume' }],
        inputs: [{ id: 'volume', name: 'Volume', allowedTypes: ['float'] }],
        outputs: [{ id: 'done', name: 'Done', outputType: 'bool' }],
        definitionMissing: true,
        capabilityIssues: [],
        ...overrides,
    };
}

/**
 * Render one node with the spies the assertions read.
 * @param {object} data Node state.
 * @param {{ collapsed?: boolean }} [options] Overrides applied before drawing.
 * @returns {object} Context mock plus the recorded lookups.
 */
function renderNode(data, { collapsed = null } = {}) {
    const ctx = createMockContext();
    const connectorLookups = [];
    const controlLookups = [];
    const renderedControls = [];

    if (collapsed !== null) {
        data.collapsed = collapsed;
    }

    drawNode(
        ctx,
        data,
        style,
        false,
        {},
        null,
        (node) => {
            controlLookups.push(node.id);
            return node.controls;
        },
        (kind) => {
            connectorLookups.push(kind);
            if (kind === 'input') {
                return [
                    {
                        type: 'input',
                        index: 0,
                        x: data.x + 40,
                        y: data.y + 60,
                        id: 'volume',
                        label: 'Volume',
                    },
                ];
            }
            return [
                {
                    type: 'output',
                    index: 0,
                    x: data.x + data.width - 40,
                    y: data.y + 60,
                    id: 'done',
                    label: 'Done',
                },
            ];
        },
        {
            getCurrentLocale: () => 'en',
            controlInstances: new Map([
                [
                    'volume',
                    {
                        getLayout: () => ({ height: 18 }),
                        renderCanvas() {
                            renderedControls.push('volume');
                        },
                    },
                ],
            ]),
            inputDefaultControlInstances: new Map(),
        }
    );

    return { ctx, connectorLookups, controlLookups, renderedControls };
}

describe('node-ui placeholder rendering', () => {
    it('draws no connector rows and no control rows for a placeholder', () => {
        const { ctx, connectorLookups, controlLookups, renderedControls } =
            renderNode(placeholderNode());

        assert.deepEqual(connectorLookups, []);
        assert.deepEqual(controlLookups, []);
        assert.deepEqual(renderedControls, []);
        assert.ok(ctx.texts.length > 0);
    });

    it('names the missing type in the header and explains it in the body', () => {
        const { ctx } = renderNode(placeholderNode());

        assert.ok(ctx.texts.includes('hello.greet'));
        const body = ctx.texts.filter((text) => text !== 'hello.greet').join(' ');
        assert.ok(
            body.startsWith('Unknown node type "hello.greet".'),
            `body should carry the missing-type message, drew: ${JSON.stringify(ctx.texts)}`
        );
        assert.ok(
            body.includes('Node package "hello" is not installed'),
            'body should name the package that would supply the type'
        );
    });

    it('paints the capability-error border and keeps the stored geometry', () => {
        const { ctx } = renderNode(placeholderNode());

        assert.ok(ctx.strokeStyles.includes(CAPABILITY_ISSUE_BORDER_COLOR));
        assert.deepEqual(ctx.roundRects[0], { x: 10, y: 20, width: 260, height: 200 });
    });

    it('reads the flag through the node model accessor', () => {
        const modelNode = {
            ...placeholderNode(),
            definitionMissing: undefined,
            isDefinitionMissing: () => true,
        };

        const { ctx, connectorLookups } = renderNode(modelNode);

        assert.deepEqual(connectorLookups, []);
        assert.ok(ctx.texts.includes('hello.greet'));
    });

    it('keeps the body empty when a placeholder is collapsed', () => {
        const { ctx } = renderNode(placeholderNode(), { collapsed: true });

        assert.ok(ctx.texts.includes('hello.greet'));
        assert.ok(!ctx.texts.some((text) => text.startsWith('Unknown node type')));
    });

    it('hit-tests like any other node, so it can still be selected and moved', () => {
        const data = placeholderNode();

        assert.equal(hitTestNode({ x: data.x + 5, y: data.y + 5 }, data), true);
        assert.equal(hitTestNode({ x: data.x + data.width + 40, y: data.y + 5 }, data), false);
    });

    it('draws ports and controls for the same node once its type resolves', () => {
        const { ctx, connectorLookups, controlLookups, renderedControls } = renderNode(
            placeholderNode({
                definitionMissing: false,
                typeName: { en: 'Greet' },
                title: { en: 'Greet' },
            })
        );

        assert.ok(connectorLookups.includes('input'));
        assert.ok(connectorLookups.includes('output'));
        assert.ok(controlLookups.includes('node-1'));
        assert.deepEqual(renderedControls, ['volume']);
        assert.ok(!ctx.texts.some((text) => text.startsWith('Unknown node type')));
        assert.ok(ctx.texts.includes('Greet'), 'the resolved type name is the header title');
        assert.ok(!ctx.strokeStyles.includes(CAPABILITY_ISSUE_BORDER_COLOR));
    });
});
