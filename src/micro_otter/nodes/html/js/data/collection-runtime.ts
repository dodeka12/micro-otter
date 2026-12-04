// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * The one definition of "which device runtime describes this collection".
 *
 * The order is the collection's own `deviceRuntimeId` first, then the workspace's active
 * runtime. It lives here rather than in a view because two independent consumers need it — the
 * graph panel, which resolves node types and targets for a graph, and the wiring table, which
 * resolves node types for every graph of the collection — and a second copy would drift the day
 * one of them learned a fallback.
 *
 * The two inputs are structural: the helper asks for `getDeviceRuntimeId()` on the collection and
 * for a runtime collection with `getRuntime()` / `getActiveRuntime()` on the workspace, and it
 * tolerates `null`, a missing runtime collection and a runtime id the workspace does not know.
 */

/** A collection as far as runtime selection is concerned (`Collection.getDeviceRuntimeId()`). */
export interface CollectionRuntimeSourceLike {
    getDeviceRuntimeId?: () => string | null;
}

/** A runtime collection as far as runtime selection is concerned. */
export interface RuntimeCollectionSourceLike<TRuntime> {
    getRuntime?: (runtimeId: string) => TRuntime | null;
    getActiveRuntime?: () => TRuntime | null;
}

/** A workspace as far as runtime selection is concerned (`Workspace.runtimeCollection`). */
export interface WorkspaceRuntimeSourceLike<TRuntime> {
    runtimeCollection?: RuntimeCollectionSourceLike<TRuntime> | null;
}

/**
 * Resolve the runtime that describes a collection.
 *
 * A collection's own runtime id wins, because a collection may pin a device family that differs
 * from the one currently selected in the palette. When that id is blank, unknown to the runtime
 * collection, or the runtime collection is absent, the workspace's active runtime is used
 * instead, so a freshly created collection still resolves something. Never throws: an input of
 * `null` or a structural object without the optional methods simply yields `null`.
 *
 * @param workspace Workspace that owns the runtime collection, or `null`.
 * @param collection Collection whose runtime is wanted, or `null`.
 * @returns The resolved runtime object, or `null` when neither source has one.
 */
export function resolveCollectionRuntime<TRuntime>(
    workspace: WorkspaceRuntimeSourceLike<TRuntime> | null | undefined,
    collection: CollectionRuntimeSourceLike | null | undefined
): TRuntime | null {
    const runtimeCollection = workspace?.runtimeCollection || null;
    if (!runtimeCollection) {
        return null;
    }

    const runtimeId = collection?.getDeviceRuntimeId?.();
    if (runtimeId && typeof runtimeCollection.getRuntime === 'function') {
        const runtime = runtimeCollection.getRuntime(runtimeId);
        if (runtime) {
            return runtime;
        }
    }

    return runtimeCollection.getActiveRuntime?.() || null;
}
