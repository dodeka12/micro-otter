// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * Build-mode switch for the hosted bundle.
 *
 * The hosted bundle is the same editor with the local Micro-Otter server taken out of the
 * picture: it runs on a static host, so it must not probe `/api/server-capabilities` or
 * `/api/version`, must never render the server badge, and must explain in the Firmware tab why
 * the local-server features are missing.
 *
 * The flag is a build-time constant injected by `define` in `vite.config.js`:
 * `MICRO_OTTER_HOSTED=1`, set by `mo webapp build`. There is deliberately no Vite environment
 * variable here — the bundle has exactly one build path, and `define` is the seam the app version
 * already uses, so the minifier can collapse the branch in a local build. Project URLs are not
 * build inputs at all; they are literals in `js/core/project-links.ts`.
 */

declare global {
    interface GlobalThis {
        /** `true` only in a hosted bundle; injected by `define` in `vite.config.js`. */
        __MICRO_OTTER_HOSTED__?: boolean;
    }
}

/**
 * Whether this bundle is the hosted (static-host) build.
 *
 * The comparison is strict on purpose: only the boolean `true` switches modes, so a stray
 * string from a hand-edited `define` can never turn a local build into a hosted one.
 *
 * Default in a local build: `false`.
 *
 * @returns {boolean} `true` only when the injected flag is the boolean `true`.
 */
export function isHostedBuild(): boolean {
    return globalThis.__MICRO_OTTER_HOSTED__ === true;
}
