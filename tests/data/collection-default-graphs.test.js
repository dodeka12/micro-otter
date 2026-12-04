import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';

describe('collection default graphs', () => {
    it('creates Init then Graph 1 with Graph 1 active', () => {
        const collection = new Collection({ id: '11111111-1111-4111-8111-111111111111' });
        const graphs = collection.getGraphArray();
        assert.equal(graphs.length, 2);
        assert.equal(graphs[0].getName(), 'Init');
        assert.equal(graphs[0].getExecutionType(), 'startup');
        assert.equal(graphs[1].getName(), 'Graph 1');
        assert.equal(graphs[1].getExecutionType(), 'continuous');
        assert.equal(collection.getActiveGraphIdx(), 1);
    });

    it('ships no sample collection beside the demos', () => {
        // A new collection builds its own Init graph, so the early-development sample files stay
        // retired: nothing loads `device/graphs/default.json` or `device/graphs/examples/` any more.
        assert.equal(
            existsSync('src/micro_otter/nodes/device/graphs/default.json'),
            false,
            'device/graphs/default.json is retired'
        );
        assert.equal(
            existsSync('src/micro_otter/nodes/device/graphs/examples'),
            false,
            'device/graphs/examples/ is retired; demos live in device/graphs/demo/'
        );
    });
});

