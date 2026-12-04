// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for the import path of a wiring diagram, written as a rule list: one case for every
 * construct the sanitiser strips, one for everything it keeps, then the box, the idempotence rule,
 * the `data:` URL and the download file name.
 *
 * The sanitiser needs a parser, so this suite installs `DOMParser`/`XMLSerializer` from jsdom and
 * removes them again, exactly like the existing view suites do.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import {
    formatDiagramDataUrl,
    formatDiagramDownloadName,
    sanitizeDiagramSvg,
} from '../../src/micro_otter/nodes/html/js/data/diagram-svg.js';

/** A small but realistic drawing: groups, a gradient, a style block, a path and indented text. */
const REALISTIC = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">
  <defs>
    <linearGradient id="grad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff"/>
      <stop offset="1" stop-color="#000"/>
    </linearGradient>
  </defs>
  <style>.wire { stroke: #333; stroke-width: 2 }</style>
  <g class="part">
    <rect x="10" y="10" width="40" height="20" fill="url(#grad)"/>
    <path class="wire" d="M10 30 L60 30"/>
    <text class="label" x="12" y="26">
      ESP32
    </text>
  </g>
</svg>`;

/**
 * Wrap markup in a minimal drawing root.
 * @param {string} inner Markup to place inside the root.
 * @param {string} [attributes] Extra root attributes.
 * @returns {string} A complete SVG document.
 */
function svgWith(inner, attributes = 'viewBox="0 0 10 10"') {
    return `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}>${inner}</svg>`;
}

describe('diagram SVG import', () => {
    let dom;

    before(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        globalThis.DOMParser = dom.window.DOMParser;
        globalThis.XMLSerializer = dom.window.XMLSerializer;
    });

    after(() => {
        delete globalThis.DOMParser;
        delete globalThis.XMLSerializer;
        dom?.window?.close();
    });

    it('keeps a realistic self-contained drawing', () => {
        const result = sanitizeDiagramSvg(REALISTIC);

        assert.equal(result.ok, true);
        assert.deepEqual(result.stripped, []);
        assert.deepEqual(result.box, { x: 0, y: 0, width: 120, height: 80 });
        assert.match(result.svg, /^<svg /);
        assert.match(result.svg, /<linearGradient id="grad"/);
        assert.match(result.svg, /fill="url\(#grad\)"/);
        assert.match(result.svg, /<style>\.wire \{ stroke: #333; stroke-width: 2 \}<\/style>/);
        assert.match(result.svg, /<text class="label" x="12" y="26">\n {6}ESP32\n {4}<\/text>/);
    });

    it('strips a <script> element', () => {
        const result = sanitizeDiagramSvg(svgWith('<script>alert(1)</script><rect width="1"/>'));

        assert.equal(result.ok, true);
        assert.equal(result.svg.includes('<script'), false);
        assert.deepEqual(result.stripped, ['script']);
    });

    it('strips an event-handler attribute', () => {
        const result = sanitizeDiagramSvg(
            svgWith('<rect width="1" height="1" onclick="alert(1)"/>')
        );

        assert.equal(result.svg.includes('onclick'), false);
        assert.deepEqual(result.stripped, ['onclick']);
    });

    it('strips a javascript: link', () => {
        const result = sanitizeDiagramSvg(
            svgWith('<a href="javascript:alert(1)"><rect width="1"/></a>')
        );

        assert.equal(result.svg.includes('javascript'), false);
        assert.equal(result.svg.includes('href'), false);
        assert.deepEqual(result.stripped, ['href']);
    });

    it('strips an absolute href and the <image> that loses it', () => {
        const result = sanitizeDiagramSvg(
            svgWith('<image href="https://example.com/x.svg" width="4" height="4"/>')
        );

        assert.equal(result.svg.includes('example.com'), false);
        assert.equal(result.svg.includes('<image'), false);
        assert.deepEqual(result.stripped, ['href', 'image']);
    });

    it('strips a namespaced xlink:href with an absolute URL and the <use> that loses it', () => {
        const result = sanitizeDiagramSvg(
            svgWith(
                '<use xlink:href="https://example.com/s.svg#icon"/>',
                'viewBox="0 0 10 10" xmlns:xlink="http://www.w3.org/1999/xlink"'
            )
        );

        assert.equal(result.svg.includes('example.com'), false);
        assert.equal(result.svg.includes('<use'), false);
        assert.ok(result.stripped.includes('xlink:href'));
        assert.ok(result.stripped.includes('use'));
    });

    it('keeps a fragment reference', () => {
        const result = sanitizeDiagramSvg(
            svgWith('<use xlink:href="#icon"/>', 'viewBox="0 0 10 10" xmlns:xlink="http://www.w3.org/1999/xlink"')
        );

        assert.equal(result.ok, true);
        assert.deepEqual(result.stripped, []);
        assert.ok(result.svg.includes('<use'));
        assert.ok(result.svg.includes('#icon'));
    });

    it('strips a url() that does not point inside the file', () => {
        const result = sanitizeDiagramSvg(
            svgWith('<rect width="1" fill="url(https://example.com/p.svg#g)"/>')
        );

        assert.equal(result.svg.includes('url('), false);
        assert.deepEqual(result.stripped, ['fill']);
    });

    it('strips a style attribute with expression()', () => {
        const result = sanitizeDiagramSvg(
            svgWith('<rect width="1" style="width: expression(alert(1))"/>')
        );

        assert.equal(result.svg.includes('expression'), false);
        assert.deepEqual(result.stripped, ['style']);
    });

    it('strips a <style> block that imports', () => {
        const result = sanitizeDiagramSvg(
            svgWith('<style>@import url("https://example.com/a.css");</style><rect width="1"/>')
        );

        assert.equal(result.svg.includes('<style'), false);
        assert.equal(result.svg.includes('example.com'), false);
        assert.deepEqual(result.stripped, ['style']);
    });

    it('strips a <style> block that fetches a remote resource', () => {
        const result = sanitizeDiagramSvg(
            svgWith('<style>@font-face { src: url(http://example.com/f.woff) }</style>')
        );

        assert.equal(result.svg.includes('<style'), false);
        assert.deepEqual(result.stripped, ['style']);
    });

    it('strips <foreignObject>', () => {
        const result = sanitizeDiagramSvg(
            svgWith('<foreignObject><body xmlns="http://www.w3.org/1999/xhtml">x</body></foreignObject>')
        );

        assert.equal(result.svg.includes('foreignObject'), false);
        assert.deepEqual(result.stripped, ['foreignobject']);
    });

    it('strips every other element that can load or host a document', () => {
        const result = sanitizeDiagramSvg(
            svgWith(
                '<iframe src="https://example.com"/>' +
                    '<object data="https://example.com"/>' +
                    '<embed src="https://example.com"/>' +
                    '<audio src="https://example.com"/>' +
                    '<video src="https://example.com"/>' +
                    '<canvas width="4" height="4"/>'
            )
        );

        for (const name of ['iframe', 'object', 'embed', 'audio', 'video', 'canvas']) {
            assert.equal(result.svg.toLowerCase().includes(`<${name}`), false, name);
        }
        assert.deepEqual(
            [...result.stripped].sort(),
            ['audio', 'canvas', 'embed', 'iframe', 'object', 'video']
        );
    });


    it('refuses input that is empty, not text, or larger than the cap', () => {
        assert.deepEqual(sanitizeDiagramSvg(''), { ok: false, reason: 'empty' });
        assert.deepEqual(sanitizeDiagramSvg('   \n  '), { ok: false, reason: 'empty' });
        assert.deepEqual(sanitizeDiagramSvg(null), { ok: false, reason: 'empty' });
        assert.deepEqual(sanitizeDiagramSvg(42), { ok: false, reason: 'empty' });
        assert.deepEqual(sanitizeDiagramSvg(svgWith('<rect/>'), { maxChars: 10 }), {
            ok: false,
            reason: 'too-large',
        });
    });

    it('refuses a document whose root is not an <svg>', () => {
        assert.deepEqual(sanitizeDiagramSvg('<html><body>x</body></html>'), {
            ok: false,
            reason: 'not-svg',
        });
        assert.deepEqual(
            sanitizeDiagramSvg('<svg><rect width="1"/></svg>'),
            { ok: false, reason: 'not-svg' },
            'a root without the SVG namespace cannot be shown as a picture'
        );
    });

    it('refuses malformed XML', () => {
        assert.deepEqual(sanitizeDiagramSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect>'), {
            ok: false,
            reason: 'parse-error',
        });
    });

    it('reads the box from the viewBox', () => {
        assert.deepEqual(sanitizeDiagramSvg(svgWith('', 'viewBox="5 6 120 80"')).box, {
            x: 5,
            y: 6,
            width: 120,
            height: 80,
        });
    });

    it('prefers the viewBox over width and height', () => {
        assert.deepEqual(
            sanitizeDiagramSvg(svgWith('', 'viewBox="0 0 30 20" width="120" height="80"')).box,
            { x: 0, y: 0, width: 30, height: 20 }
        );
    });

    it('falls back to width and height when there is no viewBox', () => {
        assert.deepEqual(sanitizeDiagramSvg(svgWith('', 'width="120" height="80"')).box, {
            x: 0,
            y: 0,
            width: 120,
            height: 80,
        });
        assert.deepEqual(sanitizeDiagramSvg(svgWith('', 'width="120px" height="80mm"')).box, {
            x: 0,
            y: 0,
            width: 120,
            height: 80,
        });
    });

    it('reports no box for an unsized or degenerate drawing', () => {
        assert.equal(sanitizeDiagramSvg(svgWith('', 'width="100%" height="100%"')).box, null);
        assert.equal(sanitizeDiagramSvg(svgWith('', '')).box, null);
        assert.equal(sanitizeDiagramSvg(svgWith('', 'viewBox="0 0 0 80"')).box, null);
        assert.equal(sanitizeDiagramSvg(svgWith('', 'viewBox="0 0 -120 80"')).box, null);
        assert.equal(sanitizeDiagramSvg(svgWith('', 'viewBox="0 0 120"')).box, null);
    });

    it('sanitises its own output to the same string with nothing left to strip', () => {
        const samples = [
            REALISTIC,
            svgWith('<script>alert(1)</script>'),
            svgWith('<rect width="1" onclick="alert(1)" style="fill: expression(1)"/>'),
            svgWith('<image href="https://example.com/x.svg"/>'),
            svgWith('<foreignObject><body xmlns="http://www.w3.org/1999/xhtml">x</body></foreignObject>'),
        ];

        for (const sample of samples) {
            const first = sanitizeDiagramSvg(sample);
            assert.equal(first.ok, true);

            const second = sanitizeDiagramSvg(first.svg);
            assert.equal(second.ok, true);
            assert.equal(second.svg, first.svg);
            assert.deepEqual(second.stripped, []);
        }
    });
});

describe('diagram data URL and download name', () => {
    it('builds the data URL an <img> needs', () => {
        const url = formatDiagramDataUrl('<svg xmlns="x"/>');

        assert.ok(url.startsWith('data:image/svg+xml;charset=utf-8,'));
        assert.ok(url.includes('%3C'));
        assert.equal(decodeURIComponent(url.split(',')[1]), '<svg xmlns="x"/>');
    });

    it('returns an empty URL when there is no markup', () => {
        assert.equal(formatDiagramDataUrl(''), '');
        assert.equal(formatDiagramDataUrl(null), '');
        assert.equal(formatDiagramDataUrl(5), '');
    });

    it('reuses a stored .svg base name', () => {
        assert.equal(formatDiagramDownloadName('Bench', 'bench.svg'), 'bench.svg');
        assert.equal(formatDiagramDownloadName('Bench', 'My Board 2.SVG'), 'My Board 2.SVG');
    });

    it('falls back to the title slug for anything that is not a plain .svg name', () => {
        assert.equal(formatDiagramDownloadName('Lamp', 'home/me/bench.svg'), 'lamp.svg');
        assert.equal(formatDiagramDownloadName('Lamp', 'bench.png'), 'lamp.svg');
        assert.equal(formatDiagramDownloadName('Lamp', '.svg'), 'lamp.svg');
        assert.equal(formatDiagramDownloadName('Lamp', `${'a'.repeat(120)}.svg`), 'lamp.svg');
        assert.equal(formatDiagramDownloadName('Lamp', null), 'lamp.svg');
    });

    it('slugs the collection title', () => {
        assert.equal(formatDiagramDownloadName('Lamp & Sensor / v2', ''), 'lamp-sensor-v2.svg');
        assert.equal(formatDiagramDownloadName('  Bench  ', ''), 'bench.svg');
    });

    it('falls back to the last-resort name when the title slugs to nothing', () => {
        assert.equal(formatDiagramDownloadName('', ''), 'wiring-diagram.svg');
        assert.equal(formatDiagramDownloadName('///', ''), 'wiring-diagram.svg');
        assert.equal(formatDiagramDownloadName(undefined, undefined), 'wiring-diagram.svg');
    });
});
