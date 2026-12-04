// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

// The welcome dialog's comparison key and the workspace-config field that stores it.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    WorkspaceConfig,
    demoWelcomeVersionKey,
} from '../../src/micro_otter/nodes/html/js/data/workspace-config.js';

describe('demoWelcomeVersionKey', () => {
    it('reduces a release version to its major.minor', () => {
        assert.equal(demoWelcomeVersionKey('1.44.3.dev1+gbb05ead28.d20261128'), '1.44');
        assert.equal(demoWelcomeVersionKey('1.44'), '1.44');
        assert.equal(demoWelcomeVersionKey('0.0.0-dev'), '0.0');
    });

    it('keeps the key when only the patch changes', () => {
        assert.equal(
            demoWelcomeVersionKey('1.44.3'),
            demoWelcomeVersionKey('1.44.9'),
            'a patch release does not re-show the dialog'
        );
    });

    it('falls back to the trimmed raw string', () => {
        assert.equal(demoWelcomeVersionKey('  '), '');
        assert.equal(demoWelcomeVersionKey(''), '');
        assert.equal(demoWelcomeVersionKey('garbage'), 'garbage');
        assert.equal(demoWelcomeVersionKey('v1.44.3'), 'v1.44.3');
        assert.equal(demoWelcomeVersionKey(undefined), '');
    });
});

describe('WorkspaceConfig.demoWelcomeVersion', () => {
    it('round-trips through toData/fromData', () => {
        const config = new WorkspaceConfig({ demoWelcomeVersion: ' 1.44.3 ' });

        assert.equal(config.demoWelcomeVersion, '1.44.3', 'the value is normalised');

        const restored = WorkspaceConfig.fromData(config.toData());
        assert.equal(restored.demoWelcomeVersion, '1.44.3');
    });

    it('defaults to null for a record written before the field existed', () => {
        const restored = WorkspaceConfig.fromData({ activeCollectionId: 'col-1' });

        assert.equal(restored.demoWelcomeVersion, null);
        assert.equal(restored.toData().demoWelcomeVersion, null);
    });

    it('drops an empty stored value instead of keeping a blank string', () => {
        const restored = WorkspaceConfig.fromData({ demoWelcomeVersion: '   ' });

        assert.equal(restored.demoWelcomeVersion, null);
    });
});
