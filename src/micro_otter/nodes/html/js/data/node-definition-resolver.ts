// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Resolution of the node definition behind a node type id.
 *
 * Hydration asks one question — "what definition does this node type id stand for?" — and
 * three sources answer it, in this order:
 *
 * 1. the two structural function nodes (`graph.function.input` / `graph.function.output`),
 *    whose connectors mirror the **owning graph's** function signature;
 * 2. generated function call nodes (`function_graph.<graphId>`), built from the function
 *    graph inside the **owning collection**;
 * 3. everything else, through the runtime's `getNodeType`.
 *
 * The graph is part of the signature because a structural node has no static definition
 * (Locked Decision 7). Keeping the rules here means the collection, the workspace and the
 * manager only ever pass a `getNodeType` function around; `core/` and `views/` stay free of
 * the resolution order.
 *
 * @module data/node-definition-resolver
 */

import { isFunctionNodeTypeId, resolveFunctionNodeDefinition } from './function-node-definition.js';
import {
    buildFunctionStructuralNodePayload,
    isFunctionStructuralNodeType,
} from './graph-function-nodes.js';
import { normalizeFunctionSignature } from './graph-function-signature.js';
import type { FunctionSignature } from './graph-function-signature.js';

type LocalizedValue = string | Record<string, string>;

/** One input connector of a resolved definition. */
export interface NodeDefinitionInput {
    id: string;
    name: LocalizedValue;
    icon?: string;
    defaultControl?: unknown;
    allowedTypes?: string[];
    initialTypes?: string[];
}

/** One output connector of a resolved definition. */
export interface NodeDefinitionOutput {
    id: string;
    name: LocalizedValue;
    icon?: string;
    outputType?: string;
    outputTypeControl?: string;
    outputTypeByControlValue?: Record<string, unknown>;
    initialTypes?: string[];
}

/** One control of a resolved definition, with the metadata the node snapshot needs. */
export interface NodeDefinitionControl {
    id: string;
    type: string;
    layout?: unknown;
    label: LocalizedValue;
    /** Localized sentence saying what the control changes. */
    description?: LocalizedValue;
    defaultValue?: unknown;
    legacyDefault?: unknown;
    min?: number;
    max?: number;
    step?: number;
    options?: unknown[];
    getOptions?: () => unknown[];
    affectsControls?: unknown;
    affectsInputs?: unknown;
    affectsOutputs?: unknown;
    dynamicOptions?: unknown;
    maxVisibleItems?: number;
    valueMigration?: { fromControl?: string; entry?: unknown };
    definition?: {
        valueMigration?: { fromControl?: string; entry?: unknown };
        legacyDefault?: unknown;
    } & Record<string, unknown>;
}

/**
 * A resolved node definition, shaped exactly like the runtime node type the snapshot
 * builder reads. `function_graph.*` definitions carry no width or control metadata, which
 * the snapshot builder treats as absent.
 */
export interface NodeDefinitionRuntimeType {
    title?: LocalizedValue;
    icon?: string;
    color?: string;
    defaultWidth?: number;
    minWidth?: number;
    maxWidth?: number;
    inputs?: NodeDefinitionInput[];
    outputs?: NodeDefinitionOutput[];
    controls?: NodeDefinitionControl[];
}

/** The part of a graph a definition lookup needs: its function signature. */
export interface NodeDefinitionGraphLike {
    getFunctionSignature?: () => unknown;
}

/**
 * Resolve the definition of a node type id for one graph.
 *
 * `null` means "no definition available": the node type is not installed, its function
 * graph is gone, or a structural node sits in a graph that has no signature yet.
 */
export type NodeDefinitionResolver = (
    typeId: string,
    graph: NodeDefinitionGraphLike | null
) => NodeDefinitionRuntimeType | null;

/** Options of {@link createNodeDefinitionLookup}. */
export interface NodeDefinitionLookupOptions {
    /** Runtime `getNodeType`; a missing one simply resolves no node package type. */
    getNodeType?: ((typeId: string) => unknown) | null;
    /** Owning collection, used to resolve `function_graph.<graphId>` ids. */
    collection?: unknown;
}

function asRuntimeType(value: unknown): NodeDefinitionRuntimeType | null {
    return value && typeof value === 'object' ? (value as NodeDefinitionRuntimeType) : null;
}

/**
 * Build the runtime-type shape of a structural function node from a signature.
 *
 * Uses the payload builder the canvas uses for a freshly inserted structural node, so a
 * hydrated node can never end up with a different connector layout than a new one.
 *
 * @param typeId - Structural node type id.
 * @param signature - Raw or normalized signature of the owning graph.
 * @returns A definition-shaped object, or `null` when the signature is unusable.
 */
function buildStructuralNodeRuntimeType(
    typeId: string,
    signature: unknown
): NodeDefinitionRuntimeType | null {
    let normalized: FunctionSignature;
    try {
        normalized = normalizeFunctionSignature(signature);
    } catch {
        return null;
    }

    try {
        const payload = buildFunctionStructuralNodePayload(typeId, normalized, { x: 0, y: 0 });
        return {
            title: payload.typeName as LocalizedValue,
            icon: (payload.icon ?? undefined) as string | undefined,
            color: payload.color as string | undefined,
            // The structural node width is a fixed presentation value, so it doubles as the
            // definition default hydration falls back to.
            defaultWidth: payload.width as number,
            inputs: payload.inputs as NodeDefinitionInput[],
            outputs: payload.outputs as NodeDefinitionOutput[],
            controls: [],
        };
    } catch {
        return null;
    }
}

/**
 * Create the definition lookup for one collection.
 *
 * @param options - Runtime `getNodeType` and the owning collection.
 * @returns A resolver usable as `Collection.setNodeTypeDefinitionLookup()`.
 */
export function createNodeDefinitionLookup({
    getNodeType = null,
    collection = null,
}: NodeDefinitionLookupOptions = {}): NodeDefinitionResolver {
    const runtimeLookup = typeof getNodeType === 'function' ? getNodeType : null;

    return (typeId, graph) => {
        if (typeof typeId !== 'string' || typeId.length === 0) {
            return null;
        }

        if (isFunctionStructuralNodeType(typeId)) {
            const signature =
                typeof graph?.getFunctionSignature === 'function'
                    ? graph.getFunctionSignature()
                    : null;
            if (!signature || typeof signature !== 'object') {
                return null;
            }
            return buildStructuralNodeRuntimeType(typeId, signature);
        }

        if (isFunctionNodeTypeId(typeId)) {
            return asRuntimeType(resolveFunctionNodeDefinition(collection as never, typeId));
        }

        return runtimeLookup ? asRuntimeType(runtimeLookup(typeId)) : null;
    };
}
