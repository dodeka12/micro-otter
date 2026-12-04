// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for the `diagram` block: the normalisation table, the idempotence rule, the
 * byte-for-byte markup rule, copies, canonical equality, and the `Collection` field with its
 * event, its serialisation, its shape upgrade and the untouched version flags.
 *
 * No DOM is set up on purpose: the block decides shape only, and the collection layer has to stay
 * importable in a plain Node test (Locked Decision 4).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { assertAppEventPayloadType } from '../../src/micro_otter/nodes/html/js/core/app-event.js';
import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import {
    DIAGRAM_MAX_CAPTION_CHARS,
    DIAGRAM_MAX_SVG_CHARS,
    DIAGRAM_SCHEMA_VERSION,
    copyCollectionDiagram,
    createCollectionDiagram,
    createEmptyCollectionDiagram,
    isCollectionDiagramEmpty,
    isSameCollectionDiagram,
    normalizeCollectionDiagram,
} from '../../src/micro_otter/nodes/html/js/data/collection-diagram.js';
import { generateUuidV4 } from '../../src/micro_otter/nodes/html/js/data/uuid.js';

/** One small drawing, exactly as it would be stored. */
const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10">' +
    '<rect x="0" y="0" width="20" height="10" fill="#333"/></svg>';

/**
 * Build the empty block for assertions.
 * @returns {object} `{ version, fileName: '', caption: '', svg: '' }`.
 */
function emptyBlock() {
    return { version: DIAGRAM_SCHEMA_VERSION, fileName: '', caption: '', svg: '' };
}

/**
 * Build a fully valid block, with optional field overrides.
 * @param {object} [overrides] Fields to replace.
 * @returns {object} A valid block.
 */
function validBlock(overrides = {}) {
    return {
        version: DIAGRAM_SCHEMA_VERSION,
        fileName: 'bench.svg',
        caption: 'Bench layout',
        svg: SVG,
        ...overrides,
    };
}

/**
 * Build a collection with one graph.
 * @param {object} [options] Extra constructor options.
 * @returns {Collection} A fresh collection.
 */
function createCollection(options = {}) {
    return new Collection({
        id: generateUuidV4(),
        title: 'Diagram Collection',
        graphs: [{ id: 'graph-1', name: 'Graph 1', nodes: [], connections: [] }],
        ...options,
    });
}

describe('diagram normalisation', () => {
    it('turns a non-object into the empty block and reports a change', () => {
        for (const value of [undefined, null, 'svg', 42, ['<svg/>'], true]) {
            const result = normalizeCollectionDiagram(value);

            assert.deepEqual(result.diagram, emptyBlock(), `input: ${String(value)}`);
            assert.equal(result.changed, true, `input: ${String(value)}`);
        }
    });

    it('resets a foreign version and keeps the fields that normalise', () => {
        const result = normalizeCollectionDiagram(validBlock({ version: 7 }));

        assert.deepEqual(result.diagram, validBlock());
        assert.equal(result.changed, true);
    });

    it('drops keys the block does not own', () => {
        const result = normalizeCollectionDiagram({ ...validBlock(), width: 640, id: 'x' });

        assert.deepEqual(Object.keys(result.diagram).sort(), [
            'caption',
            'fileName',
            'svg',
            'version',
        ]);
        assert.equal(result.changed, true);
    });

    it('keeps a fully valid block unchanged', () => {
        const result = normalizeCollectionDiagram(validBlock());

        assert.deepEqual(result.diagram, validBlock());
        assert.equal(result.changed, false);
    });
});

describe('diagram field normalisation', () => {
    it('replaces a non-string file name and caption', () => {
        const result = normalizeCollectionDiagram({ ...validBlock(), fileName: 5, caption: null });

        assert.equal(result.diagram.fileName, '');
        assert.equal(result.diagram.caption, '');
        assert.equal(result.changed, true);
    });

    it('reduces a file name to its last path segment', () => {
        assert.equal(
            normalizeCollectionDiagram(validBlock({ fileName: 'home/me/bench.svg' })).diagram
                .fileName,
            'bench.svg'
        );
        assert.equal(
            normalizeCollectionDiagram(validBlock({ fileName: 'C:\\work\\bench.svg' })).diagram
                .fileName,
            'bench.svg'
        );
        assert.equal(
            normalizeCollectionDiagram(validBlock({ fileName: ' bench.svg ' })).changed,
            true
        );
    });

    it('reports no change for a file name that already is a base name', () => {
        assert.equal(normalizeCollectionDiagram(validBlock()).changed, false);
    });

    it('drops a file name that only names a directory', () => {
        for (const fileName of ['.', '..', ' ./ ', 'a/b/']) {
            const result = normalizeCollectionDiagram(validBlock({ fileName }));

            assert.equal(result.diagram.fileName, '', `input: ${fileName}`);
            assert.equal(result.changed, true, `input: ${fileName}`);
        }
    });

    it('folds line breaks in the caption and trims it', () => {
        const result = normalizeCollectionDiagram(validBlock({ caption: '  Bench\n\nlayout  ' }));

        assert.equal(result.diagram.caption, 'Bench layout');
        assert.equal(result.changed, true);
    });

    it('truncates a caption at the cap without leaving a trailing space', () => {
        const long = `${'x'.repeat(DIAGRAM_MAX_CAPTION_CHARS - 1)} y`;
        const result = normalizeCollectionDiagram(validBlock({ caption: long }));

        assert.equal(result.diagram.caption.length, DIAGRAM_MAX_CAPTION_CHARS - 1);
        assert.equal(result.diagram.caption, 'x'.repeat(DIAGRAM_MAX_CAPTION_CHARS - 1));
        assert.equal(result.changed, true);
    });

    it('drops markup that is not a string, is blank, too large or has no <svg', () => {
        const cases = [
            5,
            null,
            '',
            '   \n  ',
            `<svg xmlns="http://www.w3.org/2000/svg">${'x'.repeat(DIAGRAM_MAX_SVG_CHARS)}</svg>`,
            '<html><body>no drawing</body></html>',
        ];

        for (const svg of cases) {
            const result = normalizeCollectionDiagram({ ...validBlock(), svg });

            assert.equal(result.diagram.svg, '', `input: ${typeof svg}`);
            assert.equal(result.changed, true, `input: ${typeof svg}`);
        }
    });

    it('clears the caption and file name when the markup is gone', () => {
        const result = normalizeCollectionDiagram({ ...validBlock(), svg: '' });

        assert.deepEqual(result.diagram, emptyBlock());
        assert.equal(result.changed, true);
    });

    it('keeps the markup byte for byte, indentation of <text> included', () => {
        const indented =
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20">\n' +
            '  <text x="2" y="12">\n' +
            '    LED\n' +
            '  </text>\n' +
            '</svg>\n';

        const result = normalizeCollectionDiagram(validBlock({ svg: indented }));

        assert.equal(result.diagram.svg, indented);
        assert.equal(result.changed, false);
    });
});


describe('diagram idempotence and helpers', () => {
    /** Every malformed shape the table names, for the idempotence loop. */
    const malformed = [
        undefined,
        null,
        'svg',
        42,
        [],
        validBlock({ version: 3 }),
        { ...validBlock(), extra: true },
        validBlock({ fileName: 5 }),
        validBlock({ fileName: 'a/b.svg' }),
        validBlock({ fileName: '..' }),
        validBlock({ caption: 9 }),
        validBlock({ caption: 'line\nbreak' }),
        validBlock({ caption: 'y'.repeat(DIAGRAM_MAX_CAPTION_CHARS + 20) }),
        validBlock({ svg: 5 }),
        validBlock({ svg: '   ' }),
        validBlock({ svg: 'no markup here' }),
        validBlock({ svg: '' }),
    ];

    it('reports no change when it normalises its own output', () => {
        for (const value of malformed) {
            const first = normalizeCollectionDiagram(value);
            const second = normalizeCollectionDiagram(first.diagram);

            assert.equal(second.changed, false, `input: ${JSON.stringify(value)?.slice(0, 40)}`);
            assert.deepEqual(second.diagram, first.diagram);
        }
    });

    it('builds the empty block with every field blank', () => {
        assert.deepEqual(createEmptyCollectionDiagram(), emptyBlock());
        assert.notEqual(createEmptyCollectionDiagram(), createEmptyCollectionDiagram());
    });

    it('reports an empty block for a blank, missing or unusable picture', () => {
        assert.equal(isCollectionDiagramEmpty(createEmptyCollectionDiagram()), true);
        assert.equal(isCollectionDiagramEmpty(null), true);
        assert.equal(isCollectionDiagramEmpty(undefined), true);
        assert.equal(isCollectionDiagramEmpty({ ...emptyBlock(), svg: '  \n ' }), true);
        assert.equal(isCollectionDiagramEmpty(validBlock()), false);
    });

    it('builds a block from the three user fields at the current version', () => {
        assert.deepEqual(
            createCollectionDiagram({
                fileName: 'dir/bench.svg',
                caption: ' Bench layout ',
                svg: SVG,
            }),
            validBlock()
        );
        assert.deepEqual(createCollectionDiagram({ svg: '   ' }), emptyBlock());
        assert.deepEqual(createCollectionDiagram(), emptyBlock());
    });

    it('copies every field into a fresh object', () => {
        const source = validBlock();
        const copy = copyCollectionDiagram(source);

        assert.deepEqual(copy, source);
        assert.notEqual(copy, source);

        copy.caption = 'edited';
        assert.equal(source.caption, 'Bench layout');
        assert.deepEqual(copyCollectionDiagram(null), emptyBlock());
        assert.deepEqual(copyCollectionDiagram(undefined), emptyBlock());
    });

    it('compares blocks field by field', () => {
        assert.equal(isSameCollectionDiagram(validBlock(), validBlock()), true);
        assert.equal(isSameCollectionDiagram(null, null), true);
        assert.equal(isSameCollectionDiagram(null, emptyBlock()), true);
        assert.equal(isSameCollectionDiagram(validBlock(), validBlock({ caption: 'Other' })), false);
        assert.equal(isSameCollectionDiagram(validBlock(), validBlock({ fileName: 'x.svg' })), false);
        assert.equal(isSameCollectionDiagram(validBlock(), validBlock({ svg: `${SVG} ` })), false);
        assert.equal(isSameCollectionDiagram(validBlock(), validBlock({ version: 2 })), false);
    });
});

/**
 * Collect the `diagram` events a collection emits from now on.
 * @param {Collection} collection Subject.
 * @returns {Array<object>} The events, filled as they arrive.
 */
function collectDiagramEvents(collection) {
    const received = [];
    collection.on('*', (event) => {
        if (event.name === 'diagram') {
            received.push(event);
        }
    });
    return received;
}

describe('Collection diagram block', () => {
    it('starts empty and copies the block out', () => {
        const collection = createCollection();

        assert.deepEqual(collection.getDiagram(), emptyBlock());

        const copy = collection.getDiagram();
        copy.caption = 'edited';
        assert.deepEqual(collection.getDiagram(), emptyBlock());
    });

    it('writes the block once and emits one typed event with a copy', () => {
        const collection = createCollection();
        const received = collectDiagramEvents(collection);

        collection.setDiagram(validBlock());
        collection.setDiagram(validBlock());

        assert.equal(received.length, 1);
        const validated = assertAppEventPayloadType(
            received[0],
            'Collection.DiagramChanged.v1',
            'Collection listener'
        );
        assert.equal(validated.detail.collectionId, collection.getId());
        assert.deepEqual(validated.detail.diagram, validBlock());

        validated.detail.diagram.caption = 'mutated';
        assert.equal(collection.getDiagram().caption, 'Bench layout');
    });

    it('clears the block when an empty value is written', () => {
        const collection = createCollection({ diagram: validBlock() });
        const received = collectDiagramEvents(collection);

        collection.setDiagram(createEmptyCollectionDiagram());

        assert.equal(received.length, 1);
        assert.deepEqual(collection.getDiagram(), emptyBlock());
    });

    it('leaves the version flags alone', () => {
        const collection = createCollection({ version: '1.2.3' });
        const before = collection.getVersionString();

        collection.setDiagram(validBlock());

        assert.equal(collection.getVersionString(), before);
        assert.equal(collection.getVersion().isDirty(), false);
    });

    it('carries the block through toData() and fromData()', () => {
        const collection = createCollection({ diagram: validBlock(), version: '2.0.0' });

        const data = collection.toData();
        assert.deepEqual(data.diagram, validBlock());

        const restored = Collection.fromData(data);
        assert.deepEqual(restored.getDiagram(), validBlock());
        assert.equal(restored.getVersionString(), '2.0.0');
    });

    it('reports an absent block as a shape upgrade, never a repair', () => {
        const stored = createCollection().toData();
        delete stored.diagram;

        const { repairs, normalizations, repairedData, collection } =
            Collection.fromDataWithRepair(stored);

        assert.deepEqual(repairs, []);
        assert.equal(normalizations.length, 1);
        assert.equal(normalizations[0].code, 'collection-diagram-shape-upgrade');
        assert.equal(normalizations[0].field, 'diagram');
        assert.equal(normalizations[0].previousValue, undefined);
        assert.deepEqual(normalizations[0].nextValue, emptyBlock());
        assert.deepEqual(repairedData.diagram, emptyBlock());
        assert.deepEqual(collection.getDiagram(), emptyBlock());
    });

    it('reads back a block a stored record carries without normalising it', () => {
        const stored = createCollection().toData();
        stored.diagram = validBlock();

        const { repairs, normalizations } = Collection.fromDataWithRepair(stored);

        assert.deepEqual(repairs, []);
        assert.deepEqual(normalizations, []);
        assert.deepEqual(Collection.fromData(stored).getDiagram(), validBlock());
    });
});

