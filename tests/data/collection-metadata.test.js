// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for the `metadata` block on `Collection`: the value type, the normaliser,
 * the accessors and the stored shape.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { assertAppEventPayloadType } from '../../src/micro_otter/nodes/html/js/core/app-event.js';
import {
    Collection,
    DEFAULT_COLLECTION_METADATA,
    normalizeCollectionMetadata,
} from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { generateUuidV4 } from '../../src/micro_otter/nodes/html/js/data/uuid.js';

/**
 * Build a minimal collection with one graph.
 * @returns {Collection} A fresh collection.
 */
function createCollection() {
    return new Collection({
        id: generateUuidV4(),
        title: 'Metadata Collection',
        graphs: [{ id: 'graph-1', name: 'Graph 1', nodes: [], connections: [] }],
    });
}

/**
 * Collect the `metadata` events a collection emits.
 * @param {Collection} collection Collection to observe.
 * @returns {Array<object>} Live list of received events.
 */
function captureMetadataEvents(collection) {
    const received = [];
    collection.on('*', (event) => {
        if (event.name === 'metadata') {
            received.push(event);
        }
    });
    return received;
}

describe('Collection metadata block', () => {
    it('starts empty and writes all six keys to the stored record', () => {
        const collection = createCollection();

        assert.deepEqual(collection.getMetadata(), {
            description: '',
            tags: [],
            author: '',
            licence: '',
            licenceUrl: '',
            source: '',
        });

        const stored = collection.toData();
        assert.deepEqual(stored.metadata, {
            description: '',
            tags: [],
            author: '',
            licence: '',
            licenceUrl: '',
            source: '',
        });
    });

    it('exposes the frozen default block', () => {
        assert.equal(Object.isFrozen(DEFAULT_COLLECTION_METADATA), true);
        assert.deepEqual(DEFAULT_COLLECTION_METADATA.tags, []);
    });

    it('returns an independent copy from getMetadata()', () => {
        const collection = createCollection();
        collection.setMetadata({ description: 'Blink an LED', tags: ['basics'] });

        const first = collection.getMetadata();
        first.description = 'changed by the caller';
        first.tags.push('leaked');

        const second = collection.getMetadata();
        assert.equal(second.description, 'Blink an LED');
        assert.deepEqual(second.tags, ['basics']);
    });

    it('does not share the stored tag array with toData()', () => {
        const collection = createCollection();
        collection.setMetadata({ tags: ['basics'] });

        const stored = collection.toData();
        stored.metadata.tags.push('leaked');

        assert.deepEqual(collection.getMetadata().tags, ['basics']);
    });
});

describe('normalizeCollectionMetadata', () => {
    it('replaces a non-object value with the defaults', () => {
        for (const value of [undefined, null, 42, 'text', []]) {
            const result = normalizeCollectionMetadata(value);
            assert.deepEqual(result.metadata, {
                description: '',
                tags: [],
                author: '',
                licence: '',
                licenceUrl: '',
                source: '',
            });
            assert.equal(result.changed, true);
        }
    });

    it('fills the missing keys of a partial block', () => {
        const result = normalizeCollectionMetadata({ description: 'Blink' });

        assert.equal(result.changed, true);
        assert.deepEqual(result.metadata, {
            description: 'Blink',
            tags: [],
            author: '',
            licence: '',
            licenceUrl: '',
            source: '',
        });
    });

    it('reports a complete valid block as unchanged', () => {
        const result = normalizeCollectionMetadata({
            description: 'Blink an LED',
            tags: ['basics', 'gpio'],
            author: 'Christian',
            licence: 'MIT',
            licenceUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
            source: 'Based on the Basics demo',
        });

        assert.equal(result.changed, false);
        assert.deepEqual(result.metadata.tags, ['basics', 'gpio']);
        assert.equal(result.metadata.licenceUrl, 'https://www.gnu.org/licenses/gpl-3.0.html');
    });

    it('treats a non-string text field as empty', () => {
        const result = normalizeCollectionMetadata({ author: 42 });

        assert.equal(result.metadata.author, '');
        assert.equal(result.changed, true);
    });

    it('dedupes tags case-insensitively and keeps the authored order', () => {
        const result = normalizeCollectionMetadata({ tags: ['Basics', 'gpio', 'basics'] });

        assert.deepEqual(result.metadata.tags, ['Basics', 'gpio']);
        assert.equal(result.changed, true);
    });

    it('drops non-string and empty tags', () => {
        const result = normalizeCollectionMetadata({ tags: ['gpio', '', '   ', 7, null] });

        assert.deepEqual(result.metadata.tags, ['gpio']);
        assert.equal(result.changed, true);
    });

    it('replaces a non-array tags value with an empty list', () => {
        const result = normalizeCollectionMetadata({ tags: 'gpio,basics' });

        assert.deepEqual(result.metadata.tags, []);
        assert.equal(result.changed, true);
    });

    it('keeps only absolute http(s) licence URLs', () => {
        const dropped = ['javascript:alert(1)', '/relative', 'not a url', 'ftp://example.org/x'];
        for (const licenceUrl of dropped) {
            assert.equal(normalizeCollectionMetadata({ licenceUrl }).metadata.licenceUrl, '');
        }

        const kept = normalizeCollectionMetadata({
            licenceUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
        });
        assert.equal(kept.metadata.licenceUrl, 'https://www.gnu.org/licenses/gpl-3.0.html');
    });

    it('drops an unknown key and reports the change', () => {
        const result = normalizeCollectionMetadata({
            description: 'Blink',
            tags: [],
            author: '',
            licence: '',
            licenceUrl: '',
            source: '',
            bogus: 'dropped',
        });

        assert.equal(result.changed, true);
        assert.equal(Object.hasOwn(result.metadata, 'bogus'), false);
    });

    it('folds CRLF and lone CR to LF and trims', () => {
        const crlf = ['  a', 'b  '].join('\r\n');
        const result = normalizeCollectionMetadata({ description: crlf });

        assert.equal(result.metadata.description, 'a\nb');

        describe('Collection.setMetadata', () => {
            it('merges a partial patch and keeps the other fields', () => {
                const collection = createCollection();
                collection.setMetadata({ author: 'Christian', licence: 'MIT', tags: ['basics'] });
                const received = captureMetadataEvents(collection);

                collection.setMetadata({ description: 'Blink an LED' });

                assert.equal(received.length, 1);
                const validated = assertAppEventPayloadType(
                    received[0],
                    'Collection.MetadataChanged.v1',
                    'Collection metadata listener'
                );
                assert.equal(validated.detail.collectionId, collection.getId());
                assert.deepEqual(validated.detail.metadata, {
                    description: 'Blink an LED',
                    tags: ['basics'],
                    author: 'Christian',
                    licence: 'MIT',
                    licenceUrl: '',
                    source: '',
                });
                assert.equal(collection.getMetadata().author, 'Christian');
                assert.deepEqual(collection.getMetadata().tags, ['basics']);
            });

            it('emits nothing for an identical patch', () => {
                const collection = createCollection();
                collection.setMetadata({ author: 'Christian' });
                const received = captureMetadataEvents(collection);

                collection.setMetadata({ author: 'Christian' });
                collection.setMetadata({ author: '  Christian  ' });

                assert.equal(received.length, 0);
            });

            it('leaves the version flags untouched', () => {
                const collection = createCollection();
                const versionBefore = collection.getVersion().toData();

                collection.setMetadata({ description: 'Blink an LED' });

                assert.equal(collection.getVersion().isDirty(), false);
                assert.deepEqual(collection.getVersion().toData(), versionBefore);
            });
        });

        describe('Collection metadata round trip', () => {
            it('restores every field through fromData()', () => {
                const collection = createCollection();
                collection.setMetadata({
                    description: 'Blink an LED',
                    tags: ['basics', 'gpio'],
                    author: 'Christian',
                    licence: 'GPL-3.0-only',
                    licenceUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
                    source: 'Based on the Basics demo',
                });

                const restored = Collection.fromData(collection.toData());

                assert.deepEqual(restored.getMetadata(), collection.getMetadata());
            });

            it('restores every field through clone()', () => {
                const collection = createCollection();
                collection.setMetadata({ description: 'Blink', tags: ['basics'] });

                assert.deepEqual(collection.clone().getMetadata(), {
                    description: 'Blink',
                    tags: ['basics'],
                    author: '',
                    licence: '',
                    licenceUrl: '',
                    source: '',
                });
            });

            it('takes the block through the constructor option', () => {
                const collection = new Collection({
                    id: generateUuidV4(),
                    graphs: [{ id: 'graph-1', name: 'Graph 1', nodes: [], connections: [] }],
                    metadata: {
                        description: '  Blink  ',
                        tags: [' basics ', 'basics'],
                        author: null,
                    },
                });

                assert.equal(collection.getMetadata().description, 'Blink');
                assert.deepEqual(collection.getMetadata().tags, ['basics']);
                assert.equal(collection.getMetadata().author, '');
            });
        });

        assert.equal(result.changed, true);
    });
});
