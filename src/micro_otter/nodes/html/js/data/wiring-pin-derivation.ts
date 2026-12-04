// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * Pin-slot derivation: the one place that decides which controls are wiring slots and what the
 * pin columns contain.
 *
 * The wiring table renders the output of {@link deriveWiringPins} verbatim, so a rule added here
 * reaches the table without touching the view. Everything except the note is derived from the live
 * collection on every call: the pin comes from the node's stored control value, its label and its
 * availability from the device target, the names from the graph and the node. Only the note is read
 * from the document's `wiring` block, keyed by graph id, node id and pin control id — so
 * reassigning a pin leaves the text in place and the next derivation simply reads the new pin.
 *
 * The slot set is the pin-picker controls (`dynamicOptions.source === 'targetPinsForCapability'`),
 * not the node type's `resourceUsage` entries: `resourceUsage` omits optional pins, and a wiring
 * table has to show a pin the user may have wired. A `number` control that merely looks like a pin
 * is not a slot, so a package that has not migrated to the picker is not silently treated as one.
 *
 * Plain objects in, plain objects out: no DOM, no view state and no mutation of the collection, so
 * two calls with the same inputs return equal results.
 */

import { type CollectionWiring, readCollectionWiringNote } from './collection-wiring.js';
import { resolveLocalizedName } from './node-name-resolver.js';

/** Dynamic-control source that lists the pins of one capability on the current target. */
export const TARGET_PINS_DYNAMIC_SOURCE = 'targetPinsForCapability';

/**
 * One rendered row: a pin slot of a node, with its derived columns and its stored note.
 *
 * The view prints these fields as they are, so a column the view needs must be computed here.
 */
export interface WiringPinRow {
    /** Id of the graph that owns the node. */
    graphId: string;
    /** Display name of that graph; may be empty. */
    graphName: string;
    /** Id of the node that owns the pin control. */
    nodeId: string;
    /** Display name of the node for the active locale; may be empty. */
    nodeName: string;
    /** Type id of the node, as the graph stores it (package prefixed). */
    nodeTypeId: string;
    /** Id of the pin control; the inner note key of this row. */
    controlId: string;
    /** Localised label of the pin control, e.g. `PWM Pin`. */
    slotLabel: string;
    /** Localised description of the pin control; may be empty. */
    slotDescription: string;
    /** Capability the pin is chosen for, e.g. `pwm`. */
    capability: string;
    /** True when the picker offers `None`, so the slot may deliberately stay unwired. */
    optional: boolean;
    /** Pin stored on the node, or `null` when nothing usable is stored. */
    pin: number | null;
    /** Label the target gives that pin, e.g. `GPIO4`; empty when there is nothing to label. */
    pinLabel: string;
    /** False only when a target is loaded and does not offer the stored pin for the capability. */
    pinAvailable: boolean;
    /** The user's note for this slot, or `''`. */
    note: string;
}

/**
 * Inputs of the derivation: the live collection, the live lookups and the current locale.
 *
 * The lookups are passed in rather than reached from a global so the derivation stays testable
 * with plain objects and stays a pure function of its arguments.
 */
export interface DeriveWiringPinsArgs {
    /** Collection to describe; `null` yields no rows. */
    collection: WiringCollectionLike | null | undefined;
    /** Node-type lookup, normally `runtime.getNodeType`; `null` past the null-safety barrier. */
    getNodeType?: (typeId: string) => unknown;
    /** Device-target lookup, normally `runtime.getDeviceTarget`; `null` when no target loads. */
    getDeviceTarget?: (targetId: unknown) => unknown;
    /** Locale used for control labels and node names; `'en'` when absent. */
    locale?: string;
}

/** The derived rows plus the count of nodes the runtime could not describe. */
export interface DeriveWiringPinsResult {
    /** Rows in graph order, then node order, then control order. */
    rows: WiringPinRow[];
    /** Number of nodes skipped because their type is unknown; counts nodes, not rows. */
    skippedNodes: number;
}

/** A collection as far as derivation is concerned. */
export interface WiringCollectionLike {
    /** Graphs in graph order (`Collection.getGraphArray()`). */
    getGraphArray?: () => unknown[] | null;
    /** Target id, or `null` when the collection has no target yet (`Collection.getTargetId()`). */
    getTargetId?: () => unknown;
    /** The normalized note block, copied on read (`Collection.getWiring()`). */
    getWiring?: () => CollectionWiring | null | undefined;
}

/** A graph as far as derivation is concerned. */
export interface WiringGraphLike {
    /** Graph id; part of the note key (`NodeGraph.getId()`). */
    getId?: () => unknown;
    /** Graph name as the user sees it (`NodeGraph.getName()`). */
    getName?: () => unknown;
    /** Nodes in draw order (`NodeGraph.getNodes()`). */
    getNodes?: () => unknown[] | null;
}

/** A node as far as derivation is concerned. */
export interface WiringNodeLike {
    /** Node id; part of the note key (`NodeData.getId()`). */
    getId?: () => unknown;
    /** Node type id, package prefixed (`NodeData.type`). */
    type?: unknown;
    /** Stored control values keyed by control id (`NodeData.controlValues`). */
    controlValues?: unknown;
    /** Localised display name (`NodeData.getDisplayName(locale)`). */
    getDisplayName?: (locale?: string) => unknown;
}

/** A node type as far as derivation is concerned (`NodeType.controls`). */
export interface WiringNodeTypeLike {
    /** Controls in declaration order, including non-pin controls. */
    controls?: unknown[] | null;
}

/** A control as far as derivation is concerned; `dynamicOptions` is declared on the dropdown. */
export interface WiringControlLike {
    /** Control id; the inner note key of a row. */
    id?: unknown;
    /** Localised label, string or locale map. */
    label?: unknown;
    /** Localised description, string or locale map. */
    description?: unknown;
    /** Dynamic option descriptor; only a pin picker carries `targetPinsForCapability`. */
    dynamicOptions?: unknown;
}

/** A device target as far as derivation is concerned (`DeviceTargetInfo`). */
export interface WiringTargetLike {
    /** Pin capability entry of one pin, carrying the label (`DeviceTargetInfo.getPinCapability`). */
    getPinCapability?: (pinId: unknown) => unknown;
    /** Whether the target offers a pin for a capability (`DeviceTargetInfo.hasPinCapability`). */
    hasPinCapability?: (pinId: unknown, capabilityKey: string) => unknown;
}

/**
 * Tell a plain object apart from `null`, an array and a primitive.
 *
 * @param value Candidate value.
 * @returns The value as a record, or `null` when it is not a non-array object.
 */
function asRecord(value: unknown): Record<string, unknown> | null {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}

/**
 * Read a list input, treating a missing or non-array value as empty.
 *
 * @param value Candidate list.
 * @returns The list, or an empty array.
 */
function asList(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

/**
 * Read a trimmed string input, treating anything else as empty.
 *
 * @param value Candidate text.
 * @returns The trimmed text, or `''`.
 */
function asText(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

/**
 * Call one optional method of a structural input, keeping that input as the receiver.
 *
 * The `*Like` inputs are class instances in the app and plain objects in tests, so the receiver
 * has to stay the object the method was read from; a missing method yields `undefined` instead of
 * throwing.
 *
 * @param receiver Object that may carry the method.
 * @param methodName Name of the method to call.
 * @param args Arguments to pass.
 * @returns Whatever the method returned, or `undefined` when it is absent.
 */
function callMethod(receiver: unknown, methodName: string, ...args: unknown[]): unknown {
    const record = asRecord(receiver);
    const method = record?.[methodName];
    if (!record || typeof method !== 'function') {
        return undefined;
    }
    return (method as (...params: unknown[]) => unknown).apply(record, args);
}

/**
 * Read the pin-slot descriptor of a control.
 *
 * A slot is a dropdown whose options come from the current target's pin list, and it needs an id
 * because the id is the inner note key: a control without one could be rendered but never
 * written to. A pin picker without a capability key names no pin set, so it is not a slot either.
 *
 * @param control Candidate control.
 * @returns The slot id, capability and optional flag, or `null` when the control is not a slot.
 */
function readPinSlotDescriptor(
    control: unknown
): { id: string; capability: string; allowNone: boolean } | null {
    const record = asRecord(control);
    if (!record) {
        return null;
    }

    const id = asText(record.id);
    const descriptor = asRecord(record.dynamicOptions);
    if (!id || !descriptor || descriptor.source !== TARGET_PINS_DYNAMIC_SOURCE) {
        return null;
    }

    const capability = asText(descriptor.capabilityKey);
    if (!capability) {
        return null;
    }

    return { id, capability, allowNone: descriptor.allowNone === true };
}

/**
 * Whether a control is a wiring slot: a pin picker over a named capability.
 *
 * @param control Candidate control.
 * @returns True when the control contributes a row to the wiring table.
 */
export function isPinPickerControl(control: unknown): boolean {
    return readPinSlotDescriptor(control) !== null;
}

/**
 * Read the pin stored on a node.
 *
 * A pin is a finite number or a numeric string; anything else — missing, `''`, `null` and the
 * `false` that `allowNone` writes — means "no pin chosen". The picker's own resolution is
 * deliberately not consulted: `targetPinsForCapability` substitutes the first available option
 * when the stored value is not on offer, and the table has to show what is stored, not what the
 * picker would display.
 *
 * @param value Stored control value.
 * @returns The pin number, or `null` when nothing usable is stored.
 */
function readStoredPin(value: unknown): number | null {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : null;
    }

    if (typeof value === 'string') {
        const text = value.trim();
        if (!text) {
            return null;
        }
        const parsed = Number(text);
        return Number.isFinite(parsed) ? parsed : null;
    }

    return null;
}

/**
 * Read the target's label for a pin.
 *
 * @param target Device target, or `null` when none is loaded.
 * @param pin Pin number, or `null` when the slot has no pin.
 * @returns The label (`GPIO4`), or `''` when there is nothing to label.
 */
function readPinLabel(target: unknown, pin: number | null): string {
    if (!target || pin === null) {
        return '';
    }
    return asText(asRecord(callMethod(target, 'getPinCapability', pin))?.label);
}

/**
 * Decide whether the target offers the stored pin for the slot's capability.
 *
 * Only a target that is loaded and answers negatively makes a row unavailable. Without a target
 * there is nothing to disagree with, an empty slot has no pin to disagree about, and a target that
 * cannot answer is not evidence of a problem — rendering any of those as an error would put a
 * warning on every row of a collection that has not picked a target yet.
 *
 * @param target Device target, or `null` when none is loaded.
 * @param pin Pin number, or `null` when the slot has no pin.
 * @param capabilityKey Capability the pin was chosen for.
 * @returns False only when a loaded target does not offer the pin for that capability.
 */
function isPinAvailable(target: unknown, pin: number | null, capabilityKey: string): boolean {
    if (!target || pin === null || !capabilityKey) {
        return true;
    }

    const available = callMethod(target, 'hasPinCapability', pin, capabilityKey);
    return typeof available === 'boolean' ? available : true;
}

/**
 * Derive every pin slot of a collection, in the order the table shows them.
 *
 * Graphs keep their collection order, nodes their draw order and controls their declaration
 * order — nothing is sorted, because the user who reorders nodes expects the table to follow. A
 * node whose type the runtime does not know contributes no rows and is counted once in
 * `skippedNodes`, since a row with an invented slot label would describe a pin that may not exist.
 *
 * The collection is only read: the notes come from a copy returned by `getWiring()`, so a caller
 * may derive as often as it likes without changing the document.
 *
 * @param args Collection, lookups and locale.
 * @returns The rows plus the number of nodes that could not be described.
 */
export function deriveWiringPins(args: DeriveWiringPinsArgs): DeriveWiringPinsResult {
    const collection = asRecord(args?.collection);
    const getNodeType = typeof args?.getNodeType === 'function' ? args.getNodeType : null;
    const getDeviceTarget =
        typeof args?.getDeviceTarget === 'function' ? args.getDeviceTarget : null;
    const locale = asText(args?.locale) || 'en';

    const wiring = callMethod(collection, 'getWiring');
    const notes = wiring && typeof wiring === 'object' ? (wiring as CollectionWiring) : null;
    const targetId = callMethod(collection, 'getTargetId');
    const target = getDeviceTarget ? getDeviceTarget(targetId) : null;

    const rows: WiringPinRow[] = [];
    let skippedNodes = 0;

    asList(callMethod(collection, 'getGraphArray')).forEach((graph) => {
        const graphId = asText(callMethod(graph, 'getId'));
        const graphName = asText(callMethod(graph, 'getName'));

        asList(callMethod(graph, 'getNodes')).forEach((node) => {
            const nodeTypeId = asText(asRecord(node)?.type);
            const nodeType = nodeTypeId && getNodeType ? getNodeType(nodeTypeId) : null;
            if (!nodeType) {
                skippedNodes += 1;
                return;
            }

            // A node without an id could carry a note but never find it again, so it is described
            // by no row at all; it is not counted as skipped, because its type is known.
            const nodeId = asText(callMethod(node, 'getId'));
            if (!nodeId) {
                return;
            }

            const nodeName = asText(callMethod(node, 'getDisplayName', locale));
            const controlValues = asRecord(asRecord(node)?.controlValues) || {};

            asList(asRecord(nodeType)?.controls).forEach((control) => {
                const slot = readPinSlotDescriptor(control);
                if (!slot) {
                    return;
                }

                const controlRecord = asRecord(control) || {};
                const pin = readStoredPin(controlValues[slot.id]);
                rows.push({
                    graphId,
                    graphName,
                    nodeId,
                    nodeName,
                    nodeTypeId,
                    controlId: slot.id,
                    slotLabel: resolveLocalizedName(controlRecord.label, locale, ''),
                    slotDescription: resolveLocalizedName(controlRecord.description, locale, ''),
                    capability: slot.capability,
                    optional: slot.allowNone,
                    pin,
                    pinLabel: readPinLabel(target, pin),
                    pinAvailable: isPinAvailable(target, pin, slot.capability),
                    note: readCollectionWiringNote(notes, graphId, nodeId, slot.id),
                });
            });
        });
    });

    return { rows, skippedNodes };
}

