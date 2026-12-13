// Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
// Read the node definitions the shipped device tree provides.
//
// Two readers need the same answer to "which node types does this build ship, and what is in
// them?": `tools/validate-collection-json.mjs` resolves a document's node types against it, and
// `tools/node-docs-oracle.mjs` records what the app makes of them for the Python documentation
// model to be compared with. Both go through the app's own `NodeType`, so a verdict — or a
// golden fixture — can never describe a type differently from the way the app reads it.
//
// The tool imports the TypeScript data layer, so it runs with the repository's `tsx` loader:
// `node --import tsx tools/node-package-definitions.mjs`.

import fs from 'node:fs';
import path from 'node:path';

import { NodeType } from '../src/micro_otter/nodes/html/js/data/node-type.js';

/** Path segments of the device tree inside the repository. */
const DEVICE_SEGMENTS = ['src', 'micro_otter', 'nodes', 'device'];

/** Fallback for the packages folder when the device manifest does not name one. */
const DEFAULT_PACKAGES_PATH = 'node_pkgs';

/** Fallback for the definitions file when a package manifest does not name one. */
const DEFAULT_DEFINITIONS_FILE = 'node_definitions.json';

/** Fallback for the runtimes folder when the device manifest does not name one. */
const DEFAULT_RUNTIMES_PATH = 'runtime';

/** Fallback for the targets folder when the device manifest does not name one. */
const DEFAULT_TARGETS_PATH = 'targets';

/** Generated index of the packages folder; it lists every package and its manifest. */
const PACKAGE_INDEX_FILE = 'index.json';

/**
 * Absolute path of the shipped device tree.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {string} Absolute path of `src/micro_otter/nodes/device`.
 */
export function deviceDirectory({ root = process.cwd() } = {}) {
    return path.join(root, ...DEVICE_SEGMENTS);
}

/**
 * Read and parse one JSON file.
 *
 * @param {string} filePath - Absolute path of the file.
 * @returns {unknown} The parsed value.
 */
function readJson(filePath) {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

/**
 * Read one JSON file, treating a missing or unreadable file as absent.
 *
 * Both tools describe a build tree rather than police it, so a broken manifest has to be
 * reported by the caller's own checks instead of crashing the reader halfway through a
 * package list.
 *
 * @param {string} filePath - Absolute path of the file.
 * @returns {unknown} The parsed value, or `null` when the file is missing or not JSON.
 */
function readJsonIfPresent(filePath) {
    try {
        return readJson(filePath);
    } catch {
        return null;
    }
}

/**
 * Resolve a manifest-declared relative path against the folder that declared it.
 *
 * @param {string} baseDir - Folder that declared the path.
 * @param {unknown} declared - Declared path, possibly with forward slashes.
 * @param {string} fallback - Value to use when the declaration is missing or blank.
 * @returns {string} Absolute path.
 */
function resolveDeclaredPath(baseDir, declared, fallback) {
    const value = typeof declared === 'string' && declared.trim() ? declared.trim() : fallback;
    return path.join(baseDir, ...value.split('/').filter(Boolean));
}

/**
 * Read the device manifest, which names the folder of every other device resource.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {Record<string, unknown>} The manifest, or `{}` when it is missing.
 */
export function readDeviceManifest({ root = process.cwd() } = {}) {
    const manifest = readJsonIfPresent(path.join(deviceDirectory({ root }), 'manifest.json'));
    return manifest && typeof manifest === 'object' && !Array.isArray(manifest) ? manifest : {};
}

/**
 * Read one node package: its manifest and its definitions.
 *
 * @param {string} packagesDir - Folder the package index lives in.
 * @param {unknown} entry - One entry of the package index (`{ id, manifest }`).
 * @returns {{id: string, name: string, version: string, manifestPath: string, definitionsPath: string, nodeTypes: Record<string, unknown>}|null}
 *   The package, or `null` when the entry or its manifest is unusable.
 */
function readNodePackage(packagesDir, entry) {
    const record = entry && typeof entry === 'object' ? entry : {};
    const id = typeof record.id === 'string' ? record.id.trim() : '';
    const manifestRel = typeof record.manifest === 'string' ? record.manifest.trim() : '';
    if (!id || !manifestRel) {
        return null;
    }

    const manifestPath = resolveDeclaredPath(packagesDir, manifestRel, manifestRel);
    const manifest = readJsonIfPresent(manifestPath);
    if (!manifest || typeof manifest !== 'object') {
        return null;
    }

    const definitionsPath = resolveDeclaredPath(
        path.dirname(manifestPath),
        manifest.nodeDefs,
        DEFAULT_DEFINITIONS_FILE
    );
    const definitions = readJsonIfPresent(definitionsPath);
    const nodeTypes =
        definitions && typeof definitions.nodeTypes === 'object' && definitions.nodeTypes !== null
            ? definitions.nodeTypes
            : {};

    return {
        id,
        name: typeof manifest.name === 'string' && manifest.name.trim() ? manifest.name.trim() : id,
        version: typeof manifest.version === 'string' ? manifest.version.trim() : '',
        manifestPath,
        definitionsPath,
        nodeTypes,
    };
}

/**
 * Read every node package the device tree ships, in the order the package index lists them.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {Array<{id: string, name: string, version: string, manifestPath: string, definitionsPath: string, nodeTypes: Record<string, unknown>}>}
 *   One entry per package; a package whose manifest is unusable is skipped.
 */
export function readNodePackages({ root = process.cwd() } = {}) {
    const manifest = readDeviceManifest({ root });
    const packagesDir = resolveDeclaredPath(
        deviceDirectory({ root }),
        manifest.nodePackagesPath,
        DEFAULT_PACKAGES_PATH
    );
    const index = readJsonIfPresent(path.join(packagesDir, PACKAGE_INDEX_FILE));
    const entries = index && Array.isArray(index.packages) ? index.packages : [];

    return entries.map((entry) => readNodePackage(packagesDir, entry)).filter(Boolean);
}

/**
 * Build the app's `NodeType` instance for every type of one package.
 *
 * The definition is merged with the fully qualified type id, exactly as the runtime does when
 * it registers a package, so a definition that carries no `type` key of its own still reads as
 * `core.const` and not as `unknown`.
 *
 * @param {{id: string, nodeTypes: Record<string, unknown>}} nodePackage - One package as
 *   {@link readNodePackages} returns it.
 * @returns {Array<{typeId: string, localTypeId: string, definition: Record<string, unknown>, nodeType: import('../src/micro_otter/nodes/html/js/data/node-type.js').NodeType}>}
 *   One entry per declared type, in declaration order; `definition` is the raw definition as the
 *   package file writes it, for facts the runtime snapshot does not carry (category, info).
 */
export function buildPackageNodeTypes({ id, nodeTypes }) {
    if (!nodeTypes || typeof nodeTypes !== 'object') {
        return [];
    }

    return Object.entries(nodeTypes).map(([localTypeId, definition]) => {
        const typeId = `${id}.${localTypeId}`;
        const raw = definition && typeof definition === 'object' ? definition : {};
        return {
            typeId,
            localTypeId,
            definition: raw,
            nodeType: NodeType.fromDefinition({ ...raw, type: typeId }),
        };
    });
}

/**
 * Read the ids of the runtimes the device tree ships.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {Set<string>|null} Runtime ids, or `null` when the runtime tree cannot be read, so a
 *   caller can skip the check instead of reporting every collection.
 */
export function readShippedRuntimeIds({ root = process.cwd() } = {}) {
    const manifest = readDeviceManifest({ root });
    const runtimesDir = resolveDeclaredPath(
        deviceDirectory({ root }),
        manifest.runtimesPath,
        DEFAULT_RUNTIMES_PATH
    );
    const runtimeManifest = readJsonIfPresent(path.join(runtimesDir, 'manifest.json'));
    if (!runtimeManifest || typeof runtimeManifest !== 'object') {
        return null;
    }

    const ids = new Set();
    const runtimes = runtimeManifest.runtimes;
    if (runtimes && typeof runtimes === 'object' && !Array.isArray(runtimes)) {
        Object.keys(runtimes).forEach((id) => ids.add(id));
    }
    if (
        typeof runtimeManifest.defaultRuntime === 'string' &&
        runtimeManifest.defaultRuntime.trim()
    ) {
        ids.add(runtimeManifest.defaultRuntime.trim());
    }

    return ids.size > 0 ? ids : null;
}

/**
 * Read the ids of the device targets the device tree ships.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {Set<string>|null} Target ids, or `null` when the target index cannot be read.
 */
export function readShippedTargetIds({ root = process.cwd() } = {}) {
    const manifest = readDeviceManifest({ root });
    const targetsDir = resolveDeclaredPath(
        deviceDirectory({ root }),
        manifest.deviceTargetsPath,
        DEFAULT_TARGETS_PATH
    );
    const index = readJsonIfPresent(path.join(targetsDir, PACKAGE_INDEX_FILE));
    const entries = index && Array.isArray(index.targets) ? index.targets : [];

    const ids = new Set();
    entries.forEach((entry) => {
        const id =
            entry && typeof entry === 'object' && typeof entry.id === 'string'
                ? entry.id.trim()
                : '';
        if (id) {
            ids.add(id);
        }
    });

    return ids.size > 0 ? ids : null;
}

/**
 * Build a `typeId → NodeType` map over every package, for resolving a document's node types.
 *
 * @param {{root?: string}} [options] - Repository root; defaults to the working directory.
 * @returns {Map<string, import('../src/micro_otter/nodes/html/js/data/node-type.js').NodeType>}
 *   One entry per shipped type.
 */
export function buildShippedNodeTypeMap({ root = process.cwd() } = {}) {
    const types = new Map();
    readNodePackages({ root }).forEach((nodePackage) => {
        buildPackageNodeTypes(nodePackage).forEach(({ typeId, nodeType }) => {
            types.set(typeId, nodeType);
        });
    });
    return types;
}
