// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * Geometric hit testing for documentation areas.
 *
 * Pure functions only: no DOM, no canvas, no graph. The DOM layer's header/handle accessors exist
 * for cursor feedback and menu anchoring, never for hit testing, so this stays unit-testable in
 * plain `node:test`.
 */

import type { DocumentationAreaData } from '../data/documentation-area.js';

export type DocumentationAreaHitZone = 'header' | 'resize' | 'body';

/**
 * The corner or edge a resize gesture grabbed. `ne`/`sw` drag a diagonal, `e`/`w` and `s` drag a
 * single edge. There is no `nw` and no `n`: the burger button occupies the top-left corner and the
 * header band stays the move handle.
 */
export type DocumentationAreaResizeEdge = 'ne' | 'sw' | 'se' | 'e' | 'w' | 's';

export type DocumentationAreaHit = {
    areaId: string;
    zone: DocumentationAreaHitZone;
    /** Present exactly when `zone === 'resize'`; absent on `header` and `body` hits. */
    edge?: DocumentationAreaResizeEdge;
};

/** Header height in world units at zoom 1 (must match the header row in the stylesheet). */
export const DOCUMENTATION_AREA_HEADER_HEIGHT_WORLD = 32;

/**
 * Edge length of a corner resize square in world units at zoom 1.
 *
 * The NE, SW and SE corners share it, so all three grab zones keep the same on-screen size.
 */
export const DOCUMENTATION_AREA_RESIZE_HANDLE_WORLD = 14;

/** Edge-strip thickness in world units, so the grab zone keeps its screen size while zooming. */
export const DOCUMENTATION_AREA_RESIZE_EDGE_WORLD = 6;

type Point = { x: number; y: number };

/**
 * Classify a world-space point against the documentation areas.
 *
 * The array is walked in reverse so the topmost (last painted) area wins, matching both the
 * canvas paint order and the DOM stacking order. Zone sizes are divided by the viewport scale, so
 * the header, the corner squares and the edge strips keep their on-screen size at every zoom level.
 *
 * Corners are tested before edges, so a corner always wins over the strip that meets it, and both
 * bands are capped at a third of the box's smaller dimension so a minimum-size box keeps a usable
 * `body` zone instead of being all resize handle. The NE square is tested before the header band,
 * which is what lets the top-right corner resize while the rest of the header row still moves the
 * box. There is no NW corner and no N strip: the burger button occupies the top-left corner and the
 * header band is the move handle, so the E and W strips start below the header row.
 * @param {Point} posWorld - Pointer position in world coordinates.
 * @param {DocumentationAreaData[]} areas - Areas in paint order.
 * @param {number} [scale=1] - Viewport scale.
 * @returns {DocumentationAreaHit|null} Hit result, or null when the point hits no area.
 */
export function hitTestDocumentationAreas(
    posWorld: Point,
    areas: DocumentationAreaData[],
    scale = 1
): DocumentationAreaHit | null {
    if (!posWorld || !Array.isArray(areas) || areas.length === 0) {
        return null;
    }

    const zoom = Number.isFinite(scale) && scale > 0 ? scale : 1;
    const headerHeight = DOCUMENTATION_AREA_HEADER_HEIGHT_WORLD / zoom;

    for (let index = areas.length - 1; index >= 0; index -= 1) {
        const area = areas[index];
        const bounds = area?.bounds;
        if (!bounds || !area.id) {
            continue;
        }

        const insideX = posWorld.x >= bounds.x && posWorld.x <= bounds.x + bounds.width;
        const insideY = posWorld.y >= bounds.y && posWorld.y <= bounds.y + bounds.height;
        if (!insideX || !insideY) {
            continue;
        }

        const cap = Math.min(bounds.width, bounds.height) / 3;
        const corner = Math.min(DOCUMENTATION_AREA_RESIZE_HANDLE_WORLD / zoom, cap);
        const strip = Math.min(DOCUMENTATION_AREA_RESIZE_EDGE_WORLD / zoom, cap);
        const left = bounds.x;
        const top = bounds.y;
        const right = bounds.x + bounds.width;
        const bottom = bounds.y + bounds.height;

        if (posWorld.x >= right - corner && posWorld.y <= top + corner) {
            return { areaId: area.id, zone: 'resize', edge: 'ne' };
        }
        if (posWorld.x <= left + corner && posWorld.y >= bottom - corner) {
            return { areaId: area.id, zone: 'resize', edge: 'sw' };
        }
        if (posWorld.x >= right - corner && posWorld.y >= bottom - corner) {
            return { areaId: area.id, zone: 'resize', edge: 'se' };
        }
        if (posWorld.y > top + headerHeight && posWorld.x >= right - strip) {
            return { areaId: area.id, zone: 'resize', edge: 'e' };
        }
        if (posWorld.y > top + headerHeight && posWorld.x <= left + strip) {
            return { areaId: area.id, zone: 'resize', edge: 'w' };
        }
        if (
            posWorld.y >= bottom - strip &&
            posWorld.x > left + corner &&
            posWorld.x < right - corner
        ) {
            return { areaId: area.id, zone: 'resize', edge: 's' };
        }
        if (posWorld.y <= top + headerHeight) {
            return { areaId: area.id, zone: 'header' };
        }

        return { areaId: area.id, zone: 'body' };
    }

    return null;
}
