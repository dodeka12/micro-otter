// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
//
// Contract for the frozen project links: every destination is an absolute HTTPS URL, the
// object cannot be retargeted at runtime, and the derived URLs stay derived.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { PROJECT_LINKS } from '../../src/micro_otter/nodes/html/js/core/project-links.js';

describe('PROJECT_LINKS', () => {
    it('holds five absolute HTTPS URLs without whitespace', () => {
        for (const [key, value] of Object.entries(PROJECT_LINKS)) {
            assert.equal(typeof value, 'string', `${key} is a string`);
            assert.match(value, /^https:\/\//, `${key} is absolute HTTPS`);
            assert.doesNotMatch(value, /\s/, `${key} carries no whitespace`);
        }
    });

    it('is frozen and refuses assignment in strict mode', () => {
        assert.equal(Object.isFrozen(PROJECT_LINKS), true);
        assert.throws(() => {
            PROJECT_LINKS.docs = 'https://example.invalid/';
        }, TypeError);
    });

    it('derives the issue tracker and releases from the repository', () => {
        assert.equal(PROJECT_LINKS.issues, `${PROJECT_LINKS.repository}/issues`);
        assert.equal(PROJECT_LINKS.releases, `${PROJECT_LINKS.repository}/releases`);
    });

    it('keeps the install docs below the documentation root', () => {
        assert.ok(PROJECT_LINKS.docsInstall.startsWith(PROJECT_LINKS.docs));
        assert.ok(PROJECT_LINKS.docsInstall.endsWith('/setup/'));
    });

    it('treats the documentation root as a directory URL', () => {
        assert.ok(PROJECT_LINKS.docs.endsWith('/'));
    });

    it('has five distinct destinations', () => {
        const values = Object.values(PROJECT_LINKS);
        assert.equal(new Set(values).size, values.length);
    });

    it('exports exactly the documented keys', () => {
        assert.deepEqual(Object.keys(PROJECT_LINKS).sort(), [
            'docs',
            'docsInstall',
            'issues',
            'releases',
            'repository',
        ]);
    });
});
