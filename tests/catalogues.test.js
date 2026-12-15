'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const R = require('../rules.js');
const levels = require('../levels.js');

const bands = {
    relax: [[2, 3], [4, 5], [6, 7], [8, 9], [10, 13]],
    'lot-challenge': [[3, 5], [6, 8], [9, 11], [12, 14], [15, 24]],
};

function identity(row) {
    const [target, ...cars] = row.split(':')[1].split(' ');
    return [target, ...cars.sort()].join(' ');
}

test('both catalogue modes contain 9,000 different in-range lots with valid vehicle layouts', () => {
    const published = [...levels.journey, ...Object.values(levels.daily), ...levels.practice.flat()];
    const seen = new Set(published.map(identity));
    const before = seen.size;
    for (const [mode, tiers] of Object.entries(bands)) {
        for (const [tier, [min, max]] of tiers.entries()) {
            const rows = require(`../assets/catalogues/${mode}-${tier + 1}.json`);
            assert.equal(rows.length, 1800);
            for (const [i, row] of rows.entries()) {
                const [depth, codes] = row.split(':');
                const label = `${mode}/${tier + 1}/${i + 1}`;
                assert.ok(+depth >= min && +depth <= max, label);
                const key = identity(row);
                assert.ok(!seen.has(key), label);
                seen.add(key);
                const vehicles = codes.split(' ').map((car, id) => {
                    assert.match(car, /^[0-5][0-5][23][hv]$/);
                    return { id, x: +car[0], y: +car[1], len: +car[2], ori: car[3], target: id === 0 };
                });
                assert.equal(vehicles[0].y, R.EXIT_ROW);
                assert.equal(vehicles[0].ori, 'h');
                assert.equal(vehicles[0].len, 2);
                const state = R.makeState({ vehicles });
                assert.ok(!R.isWin(state), label);
                // The authoring pass measures every lot. Spot-check its
                // distances independently through the live gameplay solver.
                if (i === 0 || i === 1799) assert.equal(R.solve(state, 60000)?.depth, +depth, label);
            }
        }
    }
    assert.equal(seen.size - before, 18000);
});
