// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * The project's public URLs, as compile-time literals.
 *
 * A hosted bundle has no server to ask for these values, and the build flag that was once meant
 * to carry the documentation URL never reached the UI: the About dialog derived three links from
 * a placeholder organisation instead, so all three led nowhere. A wrong link is worse than no
 * link, so the values here are deliberately **not** overridable at build time — no `define`, no
 * environment variable, no query parameter. A fork that publishes elsewhere edits this file
 * rather than passing a flag.
 */

/** Destinations of the links the app shows. */
export type ProjectLinks = {
    /** Public repository; the About dialog's repository link. */
    readonly repository: string;
    /** Issue tracker; the About dialog's issue link. */
    readonly issues: string;
    /** GitHub releases; the hosted Firmware notice's image link. */
    readonly releases: string;
    /** Documentation site root; the About dialog's documentation link. */
    readonly docs: string;
    /** Install instructions; the hosted Firmware notice's desktop-app link. */
    readonly docsInstall: string;
};

/**
 * The one place the project's public URLs are defined.
 *
 * Frozen so no caller can retarget a link at runtime. `docs` and `docsInstall` are directory
 * URLs and keep their trailing slash; the other three carry none.
 */
export const PROJECT_LINKS: ProjectLinks = Object.freeze({
    repository: 'https://github.com/dodeka12/micro-otter',
    issues: 'https://github.com/dodeka12/micro-otter/issues',
    releases: 'https://github.com/dodeka12/micro-otter/releases',
    docs: 'https://dodeka12.github.io/micro-otter/latest/',
    docsInstall: 'https://dodeka12.github.io/micro-otter/latest/setup/',
});
