// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Pure zoom/pan arithmetic for the wiring-diagram pane
 * @module views/diagram-viewport
 *
 * The diagram pane shows one picture and lets the user zoom and pan it. That is arithmetic, not a
 * viewport: no grid, no world bounds, no serialised state — which is why `GraphPanelViewport` is
 * deliberately not reused. Every function here is pure and unit-testable, and the view keeps the
 * pointer handling.
 *
 * A transform is applied as `translate(<x>px, <y>px) scale(<scale>)` with `transform-origin: 0 0`,
 * so `x`/`y` are in canvas pixels and `scale` multiplies the picture's own size.
 */

/** Scale and translation applied to the picture inside its canvas. */
export interface DiagramTransform {
    /** Uniform scale factor; `1` shows the picture at its own size. */
    scale: number;
    /** Horizontal offset, in canvas pixels. */
    x: number;
    /** Vertical offset, in canvas pixels. */
    y: number;
}

/** A width/height pair, in CSS pixels. */
export interface DiagramSize {
    /** Width in pixels. */
    width: number;
    /** Height in pixels. */
    height: number;
}

/** Inputs for {@link computeDiagramFit}. */
export interface DiagramFitInput {
    /** The drawing's own size, or `null` when it states none. */
    box: DiagramSize | null;
    /** Size of the pane the picture is fitted into, in CSS pixels. */
    container: DiagramSize;
    /** Free space kept between the picture and the pane edge; defaults to 8px. */
    padding?: number;
    /** Smallest scale the fit may produce. */
    min?: number;
    /** Largest scale the fit may produce. */
    max?: number;
}

/** Scale limits of one zoom step. */
export interface DiagramZoomLimits {
    /** Smallest scale the wheel may reach. */
    min?: number;
    /** Largest scale the wheel may reach. */
    max?: number;
}

/** Smallest scale the wheel may reach. */
export const DIAGRAM_MIN_SCALE = 0.1;

/** Largest scale the wheel may reach. */
export const DIAGRAM_MAX_SCALE = 8;

/** Free space between the fitted picture and the pane edge, in CSS pixels. */
export const DIAGRAM_FIT_PADDING = 8;

/** Factor every printed transform value is rounded by. */
const TRANSFORM_PRECISION = 1000;


/**
 * Round a value for a printed transform.
 *
 * A stable string is what lets a test assert one `style.transform` value, and `-0` is normalised to
 * `0` so a translation that lands on zero always prints the same way.
 *
 * @param value Value to round.
 * @returns The value rounded to three decimals, without a negative zero.
 */
function roundForStyle(value: number): number {
    const rounded = Math.round(value * TRANSFORM_PRECISION) / TRANSFORM_PRECISION;
    return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Replace a missing or unusable transform with the identity.
 *
 * @param transform Candidate transform.
 * @returns The transform, or `{ scale: 1, x: 0, y: 0 }`.
 */
function normalizeTransform(transform: DiagramTransform | null | undefined): DiagramTransform {
    const scale = Number.isFinite(transform?.scale) ? Number(transform?.scale) : 1;
    const x = Number.isFinite(transform?.x) ? Number(transform?.x) : 0;
    const y = Number.isFinite(transform?.y) ? Number(transform?.y) : 0;

    return { scale: scale > 0 ? scale : 1, x, y };
}

/**
 * Clamp a scale into the allowed range.
 *
 * A non-finite input is a broken calculation rather than a huge zoom, so it lands on the lower bound
 * instead of producing `NaN` in a `style` attribute.
 *
 * @param scale Requested scale.
 * @param min Lower bound; defaults to {@link DIAGRAM_MIN_SCALE}.
 * @param max Upper bound; defaults to {@link DIAGRAM_MAX_SCALE}.
 * @returns The clamped scale.
 */
export function clampDiagramScale(
    scale: number,
    min: number = DIAGRAM_MIN_SCALE,
    max: number = DIAGRAM_MAX_SCALE
): number {
    const lower = Number.isFinite(min) ? min : DIAGRAM_MIN_SCALE;
    const upper = Number.isFinite(max) ? max : DIAGRAM_MAX_SCALE;
    if (upper < lower) {
        return lower;
    }
    if (!Number.isFinite(scale)) {
        return lower;
    }
    return Math.min(Math.max(scale, lower), upper);
}

/**
 * Compute the transform that shows the whole picture, centred, inside the pane.
 *
 * The scale is the smaller of the two axis ratios, so neither edge is cut off; the translation then
 * centres the scaled picture in the pane. The origin of the drawing's own coordinate system is not
 * subtracted here — the view does that when it applies the transform, so a picture with a non-zero
 * `viewBox` origin needs no second code path.
 *
 * @param input Picture size, pane size, padding and scale limits.
 * @returns The fitting transform, or the identity when either size is unusable.
 */
export function computeDiagramFit({
    box,
    container,
    padding = DIAGRAM_FIT_PADDING,
    min = DIAGRAM_MIN_SCALE,
    max = DIAGRAM_MAX_SCALE,
}: DiagramFitInput): DiagramTransform {
    const identity: DiagramTransform = { scale: 1, x: 0, y: 0 };

    const boxWidth = Number.isFinite(box?.width) ? Number(box?.width) : 0;
    const boxHeight = Number.isFinite(box?.height) ? Number(box?.height) : 0;
    const containerWidth = Number.isFinite(container?.width) ? Number(container.width) : 0;
    const containerHeight = Number.isFinite(container?.height) ? Number(container.height) : 0;

    if (boxWidth <= 0 || boxHeight <= 0 || containerWidth <= 0 || containerHeight <= 0) {
        return identity;
    }

    const usableWidth = containerWidth - 2 * padding;
    const usableHeight = containerHeight - 2 * padding;
    if (usableWidth <= 0 || usableHeight <= 0) {
        return identity;
    }

    const scale = clampDiagramScale(
        Math.min(usableWidth / boxWidth, usableHeight / boxHeight),
        min,
        max
    );

    return {
        scale,
        x: (containerWidth - boxWidth * scale) / 2,
        y: (containerHeight - boxHeight * scale) / 2,
    };
}

/**
 * Zoom about a point of the pane.
 *
 * The picture point under `point` stays under `point`, so the wheel zooms where the user is looking
 * rather than towards the pane's centre: the offset grows by the same ratio the scale does.
 *
 * @param transform Current transform.
 * @param factor Scale multiplier; `> 1` zooms in.
 * @param point Anchor in canvas coordinates.
 * @param limits Optional scale limits.
 * @returns The new transform, clamped at the limits.
 */
export function zoomDiagramAt(
    transform: DiagramTransform,
    factor: number,
    point: { x: number; y: number },
    { min = DIAGRAM_MIN_SCALE, max = DIAGRAM_MAX_SCALE }: DiagramZoomLimits = {}
): DiagramTransform {
    const current = normalizeTransform(transform);
    if (!Number.isFinite(factor) || factor <= 0) {
        return current;
    }

    const nextScale = clampDiagramScale(current.scale * factor, min, max);
    const ratio = nextScale / current.scale;
    const anchorX = Number.isFinite(point?.x) ? point.x : 0;
    const anchorY = Number.isFinite(point?.y) ? point.y : 0;

    return {
        scale: nextScale,
        x: anchorX - (anchorX - current.x) * ratio,
        y: anchorY - (anchorY - current.y) * ratio,
    };
}

/**
 * Offset a transform by a drag delta.
 *
 * @param transform Current transform.
 * @param dx Horizontal movement in canvas pixels.
 * @param dy Vertical movement in canvas pixels.
 * @returns A new transform; the input is never mutated.
 */
export function translateDiagram(
    transform: DiagramTransform,
    dx: number,
    dy: number
): DiagramTransform {
    const current = normalizeTransform(transform);
    return {
        scale: current.scale,
        x: current.x + (Number.isFinite(dx) ? dx : 0),
        y: current.y + (Number.isFinite(dy) ? dy : 0),
    };
}

/**
 * Print a transform as the CSS value the picture is positioned with.
 *
 * Values are rounded to three decimals so the string is stable enough to assert, and a scale of `1`
 * prints as `scale(1)` rather than `scale(1.000)`.
 *
 * @param transform Transform to print.
 * @returns `translate(<x>px, <y>px) scale(<scale>)`.
 */
export function diagramTransformStyle(transform: DiagramTransform): string {
    const current = normalizeTransform(transform);
    const x = roundForStyle(current.x);
    const y = roundForStyle(current.y);
    const scale = roundForStyle(current.scale);
    return `translate(${x}px, ${y}px) scale(${scale})`;
}

