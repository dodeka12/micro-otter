// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
//
// Source contract for the privacy notice: the page ships verbatim, so it must carry its own style
// and load nothing a Content Security Policy would have to restrict, and the build config must copy
// it into every bundle. Assertions use stable substrings, never line numbers.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { JSDOM } from 'jsdom';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Read one repository file.
 * @param {...string} segments Path segments below the repository root.
 * @returns {string} File contents.
 */
function readSource(...segments) {
    return readFileSync(path.join(repoRoot, ...segments), 'utf8');
}

const privacySource = readSource('src', 'micro_otter', 'nodes', 'privacy.html');
const viteSource = readSource('vite.config.js');

describe('privacy.html — shipped verbatim', () => {
    it('is the privacy notice', () => {
        assert.match(privacySource, /<title>Micro-Otter Privacy Notice<\/title>/);
    });

    it('carries its own style block', () => {
        assert.match(privacySource, /<style>/);
    });

    it('offers English and German language sections', () => {
        assert.match(privacySource, /<article id="en" class="privacy-notice privacy-notice--default" lang="en">/);
        assert.match(privacySource, /<article id="de" class="privacy-notice" lang="de">/);
        assert.match(privacySource, /<h1>Micro-Otter Datenschutzhinweis<\/h1>/);
        assert.match(privacySource, /<nav class="language-picker"[^>]*>[\s\S]*href="#en"[\s\S]*href="#de"/);
    });

    it('shows each language with the same flag icon as the app', () => {
        const { document } = new JSDOM(privacySource).window;
        const shapeAttributes = ['d', 'fill', 'stroke', 'stroke-width', 'x', 'y', 'width', 'height'];

        for (const locale of ['en', 'de']) {
            const link = document.querySelector(`.language-picker a[href="#${locale}"]`);
            assert.ok(link, `Expected a language link for ${locale}`);

            const flag = link.querySelector('.language-picker__flag');
            assert.ok(flag, `Expected a flag for ${locale}`);
            assert.equal(flag.getAttribute('aria-hidden'), 'true');

            const inlineSvg = flag.querySelector('svg');
            assert.ok(inlineSvg, `Expected an inline flag SVG for ${locale}`);
            const appSvg = new JSDOM(
                readSource('src', 'micro_otter', 'nodes', 'html', 'locales', `icon-${locale}.svg`)
            ).window.document.querySelector('svg');
            assert.ok(appSvg, `Expected the app flag icon for ${locale}`);

            assert.equal(inlineSvg.getAttribute('viewBox'), appSvg.getAttribute('viewBox'));
            assert.equal(inlineSvg.children.length, appSvg.children.length);

            for (let index = 0; index < appSvg.children.length; index += 1) {
                const inlineShape = inlineSvg.children[index];
                const appShape = appSvg.children[index];
                assert.equal(inlineShape.tagName, appShape.tagName);

                for (const attribute of shapeAttributes) {
                    assert.equal(
                        inlineShape.getAttribute(attribute),
                        appShape.getAttribute(attribute),
                        `${locale} flag shape ${index} must match ${attribute}`
                    );
                }
            }
        }
    });

    it('selects a section from the URL fragment and falls back to English', () => {
        assert.match(privacySource, /\.privacy-notice\s*{\s*display:\s*none;/);
        assert.match(privacySource, /\.privacy-notice:target,[\s\S]*?\.privacy-notice--default\s*{\s*display:\s*block;/);
        assert.match(
            privacySource,
            /body:has\(\.privacy-notice:target\) \.privacy-notice--default:not\(:target\)\s*{\s*display:\s*none;/
        );
    });

    it('shows exactly one language for a fragment and English for an unknown fragment', () => {
        const cases = [
            ['', 'en'],
            ['#en', 'en'],
            ['#de', 'de'],
            ['#fr', 'en'],
        ];

        for (const [hash, visibleLanguage] of cases) {
            const dom = new JSDOM(privacySource, {
                url: `https://example.test/privacy.html${hash}`,
            });
            const { document } = dom.window;

            for (const language of ['en', 'de']) {
                assert.equal(
                    dom.window.getComputedStyle(document.querySelector(`#${language}`)).display,
                    language === visibleLanguage ? 'block' : 'none',
                    `privacy.html${hash} must show only ${visibleLanguage}`
                );
            }
        }
    });

    it('loads no script, stylesheet, image or external URL', () => {
        for (const needle of ['<script', '<link ', '<img', 'href="http']) {
            assert.equal(
                privacySource.includes(needle),
                false,
                `privacy.html must not contain ${needle}`
            );
        }
    });
});

describe('vite.config.js — privacy copy target', () => {
    it('copies the page to the bundle root', () => {
        assert.match(
            viteSource,
            /viteStaticCopy\(\{\s*targets:\s*\[[\s\S]*?src: 'privacy\.html',\s*dest: '\.',/
        );
    });
});
