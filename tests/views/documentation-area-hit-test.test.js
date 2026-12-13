import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    DOCUMENTATION_AREA_HEADER_HEIGHT_WORLD,
    DOCUMENTATION_AREA_RESIZE_HANDLE_WORLD,
    hitTestDocumentationAreas,
} from '../../src/micro_otter/nodes/html/js/views/documentation-area-hit-test.js';

function area(id, bounds) {
    return { id, title: id, markdown: '', color: '#4a90d9', bounds };
}

const BASELINE = { x: 100, y: 100, width: 200, height: 150 };

describe('hitTestDocumentationAreas', () => {
    it('classifies header, body and resize zones', () => {
        const areas = [area('1', BASELINE)];

        assert.deepEqual(hitTestDocumentationAreas({ x: 150, y: 105 }, areas, 1), {
            areaId: '1',
            zone: 'header',
        });
        assert.deepEqual(hitTestDocumentationAreas({ x: 150, y: 200 }, areas, 1), {
            areaId: '1',
            zone: 'body',
        });
        assert.deepEqual(hitTestDocumentationAreas({ x: 295, y: 245 }, areas, 1), {
            areaId: '1',
            zone: 'resize',
            edge: 'se',
        });
    });

    it('returns null outside every area', () => {
        const areas = [area('1', BASELINE)];

        assert.equal(hitTestDocumentationAreas({ x: 99, y: 105 }, areas, 1), null);
        assert.equal(hitTestDocumentationAreas({ x: 301, y: 105 }, areas, 1), null);
        assert.equal(hitTestDocumentationAreas({ x: 150, y: 99 }, areas, 1), null);
        assert.equal(hitTestDocumentationAreas({ x: 150, y: 251 }, areas, 1), null);
    });

    it('counts the exact bottom-right corner as the resize zone', () => {
        const areas = [area('1', BASELINE)];

        assert.equal(
            hitTestDocumentationAreas({ x: 300, y: 250 }, areas, 1)?.zone,
            'resize'
        );
    });

    it('resolves overlapping areas to the last painted one', () => {
        const areas = [area('back', BASELINE), area('front', { ...BASELINE, x: 120 })];

        assert.equal(hitTestDocumentationAreas({ x: 150, y: 200 }, areas, 1)?.areaId, 'front');
        assert.equal(hitTestDocumentationAreas({ x: 105, y: 200 }, areas, 1)?.areaId, 'back');
    });

    it('scales the header and handle inversely with the zoom level', () => {
        const areas = [area('1', BASELINE)];
        const headerHeight = DOCUMENTATION_AREA_HEADER_HEIGHT_WORLD;
        const handle = DOCUMENTATION_AREA_RESIZE_HANDLE_WORLD;

        // At scale 2 the header covers half the world distance.
        assert.equal(
            hitTestDocumentationAreas({ x: 150, y: BASELINE.y + headerHeight * 0.75 }, areas, 2)
                ?.zone,
            'body'
        );
        assert.equal(
            hitTestDocumentationAreas({ x: 150, y: BASELINE.y + headerHeight * 0.75 }, areas, 1)
                ?.zone,
            'header'
        );

        // At scale 0.5 the handle covers twice the world distance.
        const handlePoint = {
            x: BASELINE.x + BASELINE.width - handle * 1.5,
            y: BASELINE.y + BASELINE.height - handle * 1.5,
        };
        assert.equal(hitTestDocumentationAreas(handlePoint, areas, 0.5)?.zone, 'resize');
        assert.equal(hitTestDocumentationAreas(handlePoint, areas, 1)?.zone, 'body');
    });

    it('falls back to scale 1 for invalid input and ignores empty lists', () => {
        const areas = [area('1', BASELINE)];

        assert.equal(hitTestDocumentationAreas({ x: 150, y: 105 }, areas, 0)?.zone, 'header');
        assert.equal(hitTestDocumentationAreas({ x: 150, y: 105 }, [], 1), null);
        assert.equal(hitTestDocumentationAreas(null, areas, 1), null);
    });
    // The reference box for the direction table: left 100, top 100, right 400, bottom 300, so the
    // header band ends at y = 132, a corner square is 14 world units and an edge strip is 6.
    const DIRECTIONS = { x: 100, y: 100, width: 300, height: 200 };

    // Hit a single area of the direction table at `scale`, default 1.
    function hitDirection(point, scale = 1) {
        return hitTestDocumentationAreas(point, [area('1', DIRECTIONS)], scale);
    }

    it('keeps the middle and the header row as body and header', () => {
        assert.deepEqual(hitDirection({ x: 250, y: 200 }), { areaId: '1', zone: 'body' });
        assert.deepEqual(hitDirection({ x: 250, y: 110 }), { areaId: '1', zone: 'header' });
        assert.deepEqual(hitDirection({ x: 105, y: 110 }), { areaId: '1', zone: 'header' });
        assert.deepEqual(hitDirection({ x: 110, y: 120 }), { areaId: '1', zone: 'header' });
    });

    it('resizes from the north-east corner without stealing the header row', () => {
        assert.deepEqual(hitDirection({ x: 395, y: 105 }), {
            areaId: '1',
            zone: 'resize',
            edge: 'ne',
        });
        assert.deepEqual(hitDirection({ x: 386, y: 114 }), {
            areaId: '1',
            zone: 'resize',
            edge: 'ne',
        });
        // One unit to the left of the square, and one unit below it, the header row still moves.
        assert.deepEqual(hitDirection({ x: 385, y: 105 }), { areaId: '1', zone: 'header' });
        assert.deepEqual(hitDirection({ x: 395, y: 115 }), { areaId: '1', zone: 'header' });
    });

    it('resizes from the south-west and south-east corners', () => {
        assert.deepEqual(hitDirection({ x: 105, y: 295 }), {
            areaId: '1',
            zone: 'resize',
            edge: 'sw',
        });
        assert.deepEqual(hitDirection({ x: 395, y: 295 }), {
            areaId: '1',
            zone: 'resize',
            edge: 'se',
        });
    });

    it('resizes from the east and west strips below the header row', () => {
        assert.deepEqual(hitDirection({ x: 398, y: 200 }), {
            areaId: '1',
            zone: 'resize',
            edge: 'e',
        });
        assert.deepEqual(hitDirection({ x: 398, y: 130 }), { areaId: '1', zone: 'header' });
        assert.deepEqual(hitDirection({ x: 102, y: 200 }), {
            areaId: '1',
            zone: 'resize',
            edge: 'w',
        });
        assert.deepEqual(hitDirection({ x: 102, y: 130 }), { areaId: '1', zone: 'header' });
    });

    it('resizes from the south strip and lets the corners beat it', () => {
        assert.deepEqual(hitDirection({ x: 250, y: 297 }), {
            areaId: '1',
            zone: 'resize',
            edge: 's',
        });
        assert.deepEqual(hitDirection({ x: 115, y: 297 }), {
            areaId: '1',
            zone: 'resize',
            edge: 's',
        });
        assert.deepEqual(hitDirection({ x: 114, y: 297 }), {
            areaId: '1',
            zone: 'resize',
            edge: 'sw',
        });
        assert.equal(hitDirection({ x: 250, y: 400 }), null);
    });

    it('shrinks both bands as the zoom grows', () => {
        // At scale 2 a strip is 3 world units wide: 398 is inside it, 394 — which is inside it at
        // scale 1 — is already body.
        assert.deepEqual(hitDirection({ x: 398, y: 200 }, 2), {
            areaId: '1',
            zone: 'resize',
            edge: 'e',
        });
        assert.deepEqual(hitDirection({ x: 394, y: 200 }, 2), { areaId: '1', zone: 'body' });
        assert.deepEqual(hitDirection({ x: 394, y: 200 }, 1), {
            areaId: '1',
            zone: 'resize',
            edge: 'e',
        });

        // A corner is 7 world units at scale 2, so it reaches down to 107 and stops there.
        assert.deepEqual(hitDirection({ x: 394, y: 107 }, 2), {
            areaId: '1',
            zone: 'resize',
            edge: 'ne',
        });
        assert.deepEqual(hitDirection({ x: 394, y: 108 }, 2), { areaId: '1', zone: 'header' });

        // At scale 0.5 the same corner is 28 world units and starts at 372.
        assert.deepEqual(hitDirection({ x: 372, y: 105 }, 0.5), {
            areaId: '1',
            zone: 'resize',
            edge: 'ne',
        });
        assert.deepEqual(hitDirection({ x: 371, y: 105 }, 0.5), { areaId: '1', zone: 'header' });
    });

    it('caps the bands at a third of the smaller dimension', () => {
        const small = area('1', { x: 0, y: 0, width: 120, height: 80 });

        // The minimum-size box at scale 0.5 would gain a 28-unit corner and a 12-unit strip; the cap
        // is 80 / 3 = 26.67, so the NE square starts at 93.33 instead of 92.
        assert.deepEqual(hitTestDocumentationAreas({ x: 60, y: 66 }, [small], 0.5), {
            areaId: '1',
            zone: 'body',
        });
        assert.deepEqual(hitTestDocumentationAreas({ x: 93, y: 10 }, [small], 0.5), {
            areaId: '1',
            zone: 'header',
        });
        assert.deepEqual(hitTestDocumentationAreas({ x: 94, y: 10 }, [small], 0.5), {
            areaId: '1',
            zone: 'resize',
            edge: 'ne',
        });
    });

    it('reports the front area when its corner square overlaps another area', () => {
        const back = area('back', { x: 0, y: 0, width: 500, height: 500 });
        const front = area('front', { x: 200, y: 100, width: 200, height: 200 });

        assert.deepEqual(hitTestDocumentationAreas({ x: 395, y: 105 }, [back, front], 1), {
            areaId: 'front',
            zone: 'resize',
            edge: 'ne',
        });
    });

    it('reports an edge only on resize hits', () => {
        const header = hitDirection({ x: 250, y: 110 });
        const body = hitDirection({ x: 250, y: 200 });

        assert.equal(header.zone, 'header');
        assert.equal(body.zone, 'body');
        assert.ok(!('edge' in header));
        assert.ok(!('edge' in body));
    });

});
