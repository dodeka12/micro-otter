// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
//
// Source-level contract for the first-run demo welcome: `App.initialize()` asks the workspace to
// show it without waiting for it, after the startup repair dialog, and the workspace method owns
// the version write and never rethrows. Assertions use stable substrings, never line numbers.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mainPath = path.join(repoRoot, 'src', 'micro_otter', 'nodes', 'html', 'js', 'app', 'main.ts');
const workspacePath = path.join(
    repoRoot,
    'src',
    'micro_otter',
    'nodes',
    'html',
    'js',
    'core',
    'workspace.ts'
);

const mainSource = readFileSync(mainPath, 'utf8');
const workspaceSource = readFileSync(workspacePath, 'utf8');

describe('main.ts — first-run demo welcome wiring', () => {
    it('asks for the welcome dialog without awaiting it', () => {
        const callSite = mainSource.indexOf('showFirstRunWelcome()');

        assert.ok(callSite >= 0, 'initialize() calls showFirstRunWelcome()');
        assert.match(
            mainSource,
            /void this\.state\.workspace\.showFirstRunWelcome\(\)\.catch\(/,
            'the call is fire-and-forget with a catch, so startup never waits'
        );
    });

    it('starts it after the startup repair dialog', () => {
        const repair = mainSource.indexOf('this.state.workspace.showPendingCollectionRepairDialog()');
        const welcome = mainSource.indexOf('showFirstRunWelcome()');

        assert.ok(repair >= 0, 'the repair dialog call is still there');
        assert.ok(welcome > repair, 'the welcome must not replace the repair dialog');
    });
});

describe('workspace.ts — showFirstRunWelcome', () => {
    it('defines the method and stores the version it was shown for', () => {
        assert.match(workspaceSource, /async showFirstRunWelcome\(\): Promise<void> \{/);
        assert.match(workspaceSource, /demoWelcomeVersionKey\(/);
        assert.match(workspaceSource, /this\.config\.demoWelcomeVersion = appVersion;/);
    });

    it('logs a failure instead of rethrowing it', () => {
        const start = workspaceSource.indexOf('async showFirstRunWelcome()');
        const body = workspaceSource.slice(start, start + 3200);

        assert.ok(start >= 0, 'the method exists');
        assert.match(body, /catch \(error\) \{[\s\S]*demo-welcome-failed/, 'the failure is logged');
        assert.doesNotMatch(body, /\bthrow\b/, 'the welcome never throws at the app');
    });

    it('offers the starter demo and reuses the picker flow for the browse button', () => {
        const start = workspaceSource.indexOf('async showFirstRunWelcome()');
        const body = workspaceSource.slice(start, start + 3200);

        assert.match(body, /item\.starter === true/);
        assert.match(body, /insertDemoCollection\(starter\.file\)/);
        assert.match(body, /openDemoPicker\(\)/, 'Browse demos opens the same picker as the menu');
    });
});
