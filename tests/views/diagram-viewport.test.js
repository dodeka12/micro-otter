// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for the diagram pane's zoom/pan arithmetic: the fit, the clamp, cursor-anchored zoom,
 * drag translation and the printed CSS value.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    DIAGRAM_MAX_SCALE,
    DIAGRAM_MIN_SCALE,
    clampDiagramScale,
    computeDiagramFit,
    diagramTransformStyle,
    translateDiagram,
    zoomDiagramAt,
} from '../../src/micro_otter/nodes/html/js/views/diagram-viewport.js';

/** Padding the fit uses unless a case overrides it. */
const PADDING = 8;

describe('diagram viewport fit', () => {
    it('fits a landscape picture by width in a portrait pane', () => {
        const fit = computeDiagramFit({
            box: { width: 200, height: 100 },
            container: { width: 300, height: 500 },
        });

        assert.equal(fit.scale, (300 - 2 * PADDING) / 200);
    });

    it('fits a portrait picture by height in a landscape pane', () => {
        const fit = computeDiagramFit({
            box: { width: 100, height: 200 },
            container: { width: 500, height: 300 },
        });

        assert.equal(fit.scale, (300 - 2 * PADDING) / 200);
    });

    it('centres the fitted picture and keeps every edge inside the padding', () => {
        const box = { width: 200, height: 100 };
        const container = { width: 300, height: 500 };
        const fit = computeDiagramFit({ box, container });

        assert.equal(fit.x, (container.width - box.width * fit.scale) / 2);
        assert.equal(fit.y, (container.height - box.height * fit.scale) / 2);
        assert.ok(fit.x >= PADDING - 1e-9);
        assert.ok(fit.y >= PADDING - 1e-9);
        assert.ok(container.width - (fit.x + box.width * fit.scale) >= PADDING - 1e-9);
        assert.ok(container.height - (fit.y + box.height * fit.scale) >= PADDING - 1e-9);
    });

    it('returns the identity instead of NaN when a size is unusable', () => {
        const identity = { scale: 1, x: 0, y: 0 };

        assert.deepEqual(
            computeDiagramFit({ box: null, container: { width: 300, height: 300 } }),
            identity
        );
        assert.deepEqual(
            computeDiagramFit({ box: { width: 0, height: 0 }, container: { width: 3, height: 3 } }),
            identity
        );
        assert.deepEqual(
            computeDiagramFit({ box: { width: 10, height: 10 }, container: { width: 0, height: 0 } }),
            identity
        );
        assert.deepEqual(
            computeDiagramFit({ box: { width: 10, height: 10 }, container: { width: 4, height: 4 } }),
            identity
        );
    });

    it('respects the scale limits', () => {
        const fit = computeDiagramFit({
            box: { width: 1, height: 1 },
            container: { width: 400, height: 400 },
            max: 2,
        });

        assert.equal(fit.scale, 2);
    });
});

describe('diagram scale clamp', () => {
    it('clamps into the range and defaults to the pane limits', () => {
        assert.equal(clampDiagramScale(0.01), DIAGRAM_MIN_SCALE);
        assert.equal(clampDiagramScale(100), DIAGRAM_MAX_SCALE);
        assert.equal(clampDiagramScale(2), 2);
        assert.equal(clampDiagramScale(5, 0.5, 3), 3);
    });

    it('returns the lower bound for a non-finite input', () => {
        assert.equal(clampDiagramScale(Number.NaN), DIAGRAM_MIN_SCALE);
        assert.equal(clampDiagramScale(Number.POSITIVE_INFINITY, 0.5, 3), 0.5);
        assert.equal(clampDiagramScale(Number.NaN, 0.5, 3), 0.5);
    });

describe('diagram zoom and pan', () => {
    it('zooms about the canvas centre without moving it', () => {
        const point = { x: 150, y: 150 };
        const zoomed = zoomDiagramAt({ scale: 1, x: 0, y: 0 }, 2, point);

        assert.equal(zoomed.scale, 2);
        assert.equal(point.x - (zoomed.x + (point.x - 0) * zoomed.scale), 0);
        assert.equal(zoomed.x, point.x - point.x * 2);
        assert.equal(zoomed.y, point.y - point.y * 2);
    });

    it('keeps the corner under the pointer', () => {
        const anchor = { x: 40, y: 25 };
        const before = { scale: 1.5, x: -10, y: 4 };
        const after = zoomDiagramAt(before, 1.25, anchor);

        /** Picture coordinate that sits under `anchor` before and after the zoom. */
        const documentPoint = (transform) => ({
            x: (anchor.x - transform.x) / transform.scale,
            y: (anchor.y - transform.y) / transform.scale,
        });

        const a = documentPoint(before);
        const b = documentPoint(after);
        assert.ok(Math.abs(a.x - b.x) < 1e-9);
        assert.ok(Math.abs(a.y - b.y) < 1e-9);
        assert.equal(after.scale, before.scale * 1.25);
    });

    it('clamps at the limits and keeps the anchor under the pointer', () => {
        const anchor = { x: 10, y: 10 };
        const zoomedIn = zoomDiagramAt({ scale: 1, x: 0, y: 0 }, 100, anchor);
        assert.equal(zoomedIn.scale, DIAGRAM_MAX_SCALE);

        const zoomedOut = zoomDiagramAt({ scale: 1, x: 0, y: 0 }, 0.0001, anchor);
        assert.equal(zoomedOut.scale, DIAGRAM_MIN_SCALE);

        const point = (transform) => (anchor.x - transform.x) / transform.scale;
        assert.ok(Math.abs(point(zoomedIn) - point({ scale: 1, x: 0, y: 0 })) < 1e-9);
    });

    it('ignores an unusable zoom factor', () => {
        const before = { scale: 2, x: 5, y: 6 };

        assert.deepEqual(zoomDiagramAt(before, Number.NaN, { x: 0, y: 0 }), before);
        assert.deepEqual(zoomDiagramAt(before, 0, { x: 0, y: 0 }), before);
        assert.deepEqual(zoomDiagramAt(before, -1, { x: 0, y: 0 }), before);
    });

    it('translates additively without mutating the input', () => {
        const before = { scale: 2, x: 5, y: 6 };
        const after = translateDiagram(before, 3, -4);

        assert.deepEqual(after, { scale: 2, x: 8, y: 2 });
        assert.deepEqual(before, { scale: 2, x: 5, y: 6 });
        assert.deepEqual(translateDiagram(before, Number.NaN, 1), { scale: 2, x: 5, y: 7 });
    });
});

describe('diagram transform style', () => {
    it('prints the exact CSS value', () => {
        assert.equal(diagramTransformStyle({ scale: 1, x: 0, y: 0 }), 'translate(0px, 0px) scale(1)');
        assert.equal(
            diagramTransformStyle({ scale: 0.5, x: 12.3456, y: -7.0001 }),
            'translate(12.346px, -7px) scale(0.5)'
        );
    });

    it('normalises a negative zero and a missing transform', () => {
        assert.equal(
            diagramTransformStyle({ scale: 1, x: -0, y: 0 }),
            'translate(0px, 0px) scale(1)'
        );
        assert.equal(
            diagramTransformStyle(undefined),
            'translate(0px, 0px) scale(1)'
        );
    });
});

});
