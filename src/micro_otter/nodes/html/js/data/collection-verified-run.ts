// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * The `verifiedRun` record: the versions of a run the *user* confirmed on the device.
 *
 * Nothing in this module measures anything — the app knows that bytes arrived and nothing about
 * whether the program worked — so the record is the user's attestation, written only when they say
 * so, and {@link normalizeCollectionVerifiedRun} is the single place its shape is decided.
 */

import { collectUsedPackageIds } from './node-package-usage.js';

/**
 * One package the collection uses, with the version the editor loaded for it.
 */
export interface VerifiedPackage {
    /** Package id such as `core` or `led`. */
    id: string;
    /**
     * Version the editor loaded for that package, or `null` when this build cannot say which
     * version it is (for example a stale node type whose package is gone).
     */
    version: string | null;
}

/**
 * The versions of a run the user confirmed on the device.
 */
export interface CollectionVerifiedRun {
    /** ISO 8601 UTC instant the user pressed *Record successful run*. */
    verifiedAt: string;
    /**
     * Application version at record time, stored verbatim — including a development stamp such as
     * `1.44.3.dev1+gbb05ead28.d20261128`.
     */
    appVersion: string;
    /**
     * Device runtime of the collection at record time. `null` only describes hand-written or older
     * data: the writer always supplies the runtime the collection selected.
     */
    deviceRuntimeId: string | null;
    /**
     * Target of the collection at record time. A collection always names one — the constructor
     * falls back to `generic_micropython`, the *Generic* board map — so a record made on the generic
     * target is a normal, supported case.
     */
    targetId: string | null;
    /**
     * The collection's own version string at record time, so the panel can say that the collection
     * has moved on since the run. `''` when the record does not carry one.
     */
    collectionVersion: string;
    /** The used-package closure, sorted by `id` so an exported file is diff-stable. */
    packages: VerifiedPackage[];
}

/** The keys a stored record may carry; anything else is dropped on load. */
const VERIFIED_RUN_KEYS: ReadonlySet<string> = new Set([
    'verifiedAt',
    'appVersion',
    'deviceRuntimeId',
    'targetId',
    'collectionVersion',
    'packages',
]);

/** The keys one stored package entry may carry; anything else is dropped on load. */
const VERIFIED_PACKAGE_KEYS: ReadonlySet<string> = new Set(['id', 'version']);

/**
 * Normalize one optional id such as `deviceRuntimeId` or `targetId`.
 *
 * Absent and explicit `null` stay `null` without counting as a change — that is how a record
 * written by an older app reads. A blank, padded or non-string value folds to `null` and counts as
 * a change, because losing this context is harmless but has to be written back once.
 *
 * @param value Raw id value.
 * @returns The normalized id and whether anything had to change.
 */
function normalizeOptionalId(value: unknown): { id: string | null; changed: boolean } {
    if (value === undefined || value === null) {
        return { id: null, changed: false };
    }
    if (typeof value !== 'string') {
        return { id: null, changed: true };
    }

    const trimmed = value.trim();
    if (!trimmed) {
        return { id: null, changed: true };
    }

    return { id: trimmed, changed: trimmed !== value };
}

/**
 * Normalize one optional text field such as `collectionVersion`, whose empty form is `''`.
 *
 * @param value Raw text value.
 * @returns The normalized text and whether anything had to change.
 */
function normalizeOptionalText(value: unknown): { text: string; changed: boolean } {
    if (value === undefined || value === null) {
        return { text: '', changed: false };
    }
    if (typeof value !== 'string') {
        return { text: '', changed: true };
    }

    const trimmed = value.trim();
    return { text: trimmed, changed: trimmed !== value };
}

/**
 * Normalize one package version, which is either a trimmed non-blank string or `null`.
 *
 * @param value Raw `version` value of a stored package entry.
 * @returns The normalized version and whether anything had to change.
 */
function normalizePackageVersion(value: unknown): { version: string | null; changed: boolean } {
    if (value === undefined || value === null) {
        return { version: null, changed: false };
    }
    if (typeof value !== 'string') {
        return { version: null, changed: true };
    }

    const trimmed = value.trim();
    if (!trimmed) {
        return { version: null, changed: true };
    }

    return { version: trimmed, changed: trimmed !== value };
}

/**
 * Normalize the package list: keep one entry per id, drop members without a usable id, and sort by
 * id so two exports of the same run are byte-identical.
 *
 * @param value Raw `packages` value.
 * @returns The normalized list and whether anything had to change.
 */
function normalizeVerifiedPackages(value: unknown): {
    packages: VerifiedPackage[];
    changed: boolean;
} {
    if (!Array.isArray(value)) {
        return { packages: [], changed: true };
    }

    const packages: VerifiedPackage[] = [];
    const seen = new Set<string>();
    let changed = false;

    for (const entry of value) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
            changed = true;
            continue;
        }

        const raw = entry as Record<string, unknown>;
        for (const key of Object.keys(raw)) {
            if (!VERIFIED_PACKAGE_KEYS.has(key)) {
                changed = true;
            }
        }

        const normalizedId = normalizeOptionalId(raw.id);
        if (!normalizedId.id) {
            changed = true;
            continue;
        }
        if (normalizedId.changed) {
            changed = true;
        }

        const normalizedVersion = normalizePackageVersion(raw.version);
        if (normalizedVersion.changed) {
            changed = true;
        }

        if (seen.has(normalizedId.id)) {
            changed = true;
            continue;
        }

        seen.add(normalizedId.id);
        packages.push({ id: normalizedId.id, version: normalizedVersion.version });
    }

    const sorted = [...packages].sort((left, right) => left.id.localeCompare(right.id));
    if (sorted.some((entry, index) => entry.id !== packages[index].id)) {
        changed = true;
    }

    return { packages: sorted, changed };
}

/**
 * Decide the shape of the `verifiedRun` record.
 *
 * Absence is legal here, unlike the `metadata` block: "never recorded" is the normal state of a
 * collection, so an absent key reads as `null` and reports no change — otherwise every collection
 * in an existing database would be re-written on its first load. A record that is present but
 * cannot say *when* and *with which app* is dropped instead of displayed, because it would be a
 * claim the user cannot check.
 *
 * @param value Raw value from a stored record, an import or a caller.
 * @returns The normalized record (or `null`) and whether anything had to change.
 */
export function normalizeCollectionVerifiedRun(value: unknown): {
    verifiedRun: CollectionVerifiedRun | null;
    changed: boolean;
} {
    if (value === undefined || value === null) {
        return { verifiedRun: null, changed: false };
    }
    if (typeof value !== 'object' || Array.isArray(value)) {
        return { verifiedRun: null, changed: true };
    }

    const raw = value as Record<string, unknown>;
    let changed = false;

    for (const key of Object.keys(raw)) {
        if (!VERIFIED_RUN_KEYS.has(key)) {
            changed = true;
        }
    }

    const rawVerifiedAt = typeof raw.verifiedAt === 'string' ? raw.verifiedAt.trim() : '';
    const parsedVerifiedAt = rawVerifiedAt ? Date.parse(rawVerifiedAt) : Number.NaN;
    const appVersion = typeof raw.appVersion === 'string' ? raw.appVersion.trim() : '';
    if (!Number.isFinite(parsedVerifiedAt) || !appVersion) {
        return { verifiedRun: null, changed: true };
    }

    const verifiedAt = new Date(parsedVerifiedAt).toISOString();
    if (verifiedAt !== raw.verifiedAt) {
        changed = true;
    }

    const deviceRuntimeId = normalizeOptionalId(raw.deviceRuntimeId);
    const targetId = normalizeOptionalId(raw.targetId);
    const collectionVersion = normalizeOptionalText(raw.collectionVersion);
    const normalizedPackages = normalizeVerifiedPackages(raw.packages);
    if (
        deviceRuntimeId.changed ||
        targetId.changed ||
        collectionVersion.changed ||
        normalizedPackages.changed
    ) {
        changed = true;
    }

    return {
        verifiedRun: {
            verifiedAt,
            appVersion,
            deviceRuntimeId: deviceRuntimeId.id,
            targetId: targetId.id,
            collectionVersion: collectionVersion.text,
            packages: normalizedPackages.packages,
        },
        changed,
    };
}

/**
 * Copy a record so a caller cannot mutate the stored claim through the returned object.
 *
 * @param record The record to copy, or `null`.
 * @returns A fresh record with a copied `packages` array, or `null`.
 */
export function copyCollectionVerifiedRun(
    record: CollectionVerifiedRun | null
): CollectionVerifiedRun | null {
    if (!record) {
        return null;
    }

    return {
        ...record,
        packages: record.packages.map((entry) => ({ id: entry.id, version: entry.version })),
    };
}



/**
 * Collect the distinct node-type ids of every supplied graph.
 *
 * The graphs are read defensively — `getNodes()` on the graph, `getType()` on the node — so a raw
 * stored document or an unexpected object is skipped rather than throwing. This duplicates the
 * private helper in `firmware-build-view.ts` on purpose: that view keeps its own copy, and this
 * module has to stay importable without the view layer.
 *
 * @param graphs The graphs to read.
 * @returns The distinct, non-blank node-type ids in first-seen order.
 */
export function collectVerifiedNodeTypeIds(graphs: unknown[]): string[] {
    const typeIds = new Set<string>();

    for (const graph of Array.isArray(graphs) ? graphs : []) {
        const getNodes = (graph as { getNodes?: unknown } | null)?.getNodes;
        if (typeof getNodes !== 'function') {
            continue;
        }

        const nodes = getNodes.call(graph);
        if (!Array.isArray(nodes)) {
            continue;
        }

        for (const node of nodes) {
            const getType = (node as { getType?: unknown } | null)?.getType;
            if (typeof getType !== 'function') {
                continue;
            }

            const typeId = getType.call(node);
            if (typeof typeId !== 'string') {
                continue;
            }

            const trimmed = typeId.trim();
            if (trimmed) {
                typeIds.add(trimmed);
            }
        }
    }

    return Array.from(typeIds);
}

/**
 * Build the record a *Record successful run* click writes.
 *
 * The package set is the closure `collectUsedPackageIds()` derives — the same one the firmware
 * *Minimal* button uses, so the record names every package the image needed, including
 * transitively required ones — and each id is paired with the version the supplied package objects
 * carry. The result is returned through {@link normalizeCollectionVerifiedRun} so the writer and
 * the reader cannot disagree about the stored shape.
 *
 * @param options The run's context.
 * @param options.nodeTypeIds Full node-type ids of the collection's graphs.
 * @param options.packages Package descriptors of the device runtime (`id`, `version`,
 *     `requiredPackages`).
 * @param options.appVersion The version `resolveAppVersion()` returned, stored verbatim.
 * @param options.deviceRuntimeId The collection's runtime, or `null` when it has none.
 * @param options.targetId The collection's target, or `null` when it has none.
 * @param options.collectionVersion The collection's version string at record time.
 * @param options.verifiedAt The ISO 8601 instant of the click.
 * @returns The normalized record.
 * @throws {Error} When `appVersion` is blank or the assembled record is unusable.
 */
export function buildCollectionVerifiedRun({
    nodeTypeIds,
    packages,
    appVersion,
    deviceRuntimeId,
    targetId,
    collectionVersion,
    verifiedAt,
}: {
    nodeTypeIds: string[];
    packages: unknown[];
    appVersion: string;
    deviceRuntimeId: string | null;
    targetId: string | null;
    collectionVersion: string;
    verifiedAt: string;
}): CollectionVerifiedRun {
    const normalizedAppVersion = typeof appVersion === 'string' ? appVersion.trim() : '';
    if (!normalizedAppVersion) {
        throw new Error('buildCollectionVerifiedRun requires a non-blank appVersion');
    }

    const packageDescriptors = Array.isArray(packages) ? packages : [];
    const usedPackageIds = collectUsedPackageIds(
        Array.isArray(nodeTypeIds) ? nodeTypeIds : [],
        packageDescriptors as Array<{ id: string | null; requiredPackages?: string[] | null }>
    );

    const versionsById = new Map<string, string | null>();
    for (const descriptor of packageDescriptors) {
        const raw = descriptor as { id?: unknown; version?: unknown } | null;
        const normalizedId = normalizeOptionalId(raw?.id);
        if (!normalizedId.id || versionsById.has(normalizedId.id)) {
            continue;
        }
        versionsById.set(normalizedId.id, normalizePackageVersion(raw?.version).version);
    }

    const record: CollectionVerifiedRun = {
        verifiedAt,
        appVersion: normalizedAppVersion,
        deviceRuntimeId,
        targetId,
        collectionVersion,
        packages: Array.from(usedPackageIds, (id) => ({
            id,
            version: versionsById.get(id) ?? null,
        })),
    };

    const { verifiedRun } = normalizeCollectionVerifiedRun(record);
    if (!verifiedRun) {
        throw new Error('buildCollectionVerifiedRun produced an unusable record');
    }

    return verifiedRun;
}
