// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { privacyNoticeUrl } from '../../src/micro_otter/nodes/html/js/core/privacy-notice-url.js';

describe('privacyNoticeUrl', () => {
    it('selects the notice language with a URL fragment', () => {
        assert.equal(privacyNoticeUrl('en'), '/privacy.html#en');
        assert.equal(privacyNoticeUrl('de'), '/privacy.html#de');
    });

    it('encodes regional or unusual locale codes without losing them', () => {
        assert.equal(privacyNoticeUrl('de-DE'), '/privacy.html#de-DE');
        assert.equal(privacyNoticeUrl(' pt BR '), '/privacy.html#pt%20BR');
    });

    it('falls back to the language-neutral page when no locale is known', () => {
        assert.equal(privacyNoticeUrl(undefined), '/privacy.html');
        assert.equal(privacyNoticeUrl(null), '/privacy.html');
        assert.equal(privacyNoticeUrl('   '), '/privacy.html');
    });
});
