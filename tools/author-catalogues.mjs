// Compile fixed catalogues from authored openings and lane patterns. For each
// pattern, enumerate its connected lot positions, then measure shortest paths
// from every position where the red car is at the exit.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Rules = require('../rules.js');
const existing = require('../levels.js');

const count = 1800;
const cap = 60000;
const profiles = {
  relax: [[2, 3], [4, 5], [6, 7], [8, 9], [10, 13]],
  'lot-challenge': [[3, 5], [6, 8], [9, 11], [12, 14], [15, 24]],
};
const openings = {
  relax: ['2:022h 312v 042h', '3:122h 312v 522v 052h'],
  'lot-challenge': ['3:022h 312v 522v 052h', '4:022h 312v 522v 002h 402h'],
};

function canonical(row) {
  const [target, ...other] = row.split(':')[1].split(' ');
  return [target, ...other.sort()].join(' ');
}

const published = [...existing.journey, ...Object.values(existing.daily), ...existing.practice.flat()];
const seen = new Set(published.map(canonical));
const buckets = Object.fromEntries(Object.keys(profiles).map((mode) => [mode, profiles[mode].map(() => [])]));

function decode(row) {
  return row.split(':')[1].split(' ').map((p, id) => ({
    id, x: +p[0], y: +p[1], len: +p[2], ori: p[3], target: id === 0,
  }));
}

function component(vehicles) {
  const lanes = vehicles.map((v, i) => ({
    horizontal: v.ori === 'h', fixed: v.ori === 'h' ? v.y : v.x,
    len: v.len, step: 8 ** i,
  }));
  const start = vehicles.reduce((key, v, i) => key + (v.ori === 'h' ? v.x : v.y) * lanes[i].step, 0);
  const occupied = new Uint8Array(36);
  const positions = new Uint8Array(lanes.length);
  function neighbors(key, visit) {
    occupied.fill(0);
    for (const [i, { step, fixed, horizontal, len }] of lanes.entries()) {
      const pos = Math.floor(key / step) % 8;
      positions[i] = pos;
      const base = horizontal ? fixed * 6 + pos : pos * 6 + fixed;
      const stride = horizontal ? 1 : 6;
      for (let j = 0; j < len; j++) occupied[base + j * stride] = 1;
    }
    for (const [i, { step, fixed, horizontal, len }] of lanes.entries()) {
      const pos = positions[i];
      for (let to = pos - 1; to >= 0; to--) {
        if (occupied[horizontal ? fixed * 6 + to : to * 6 + fixed]) break;
        visit(key + (to - pos) * step);
      }
      for (let to = pos + 1; to <= 6 - len; to++) {
        const end = to + len - 1;
        if (occupied[horizontal ? fixed * 6 + end : end * 6 + fixed]) break;
        visit(key + (to - pos) * step);
      }
    }
  }
  const visited = new Set([start]);
  const positionsToVisit = [start];
  const exits = [];
  function add(key) {
    if (visited.has(key)) return;
    visited.add(key);
    positionsToVisit.push(key);
  }
  for (let i = 0; i < positionsToVisit.length; i++) {
    if (positionsToVisit.length > cap) return null;
    const key = positionsToVisit[i];
    if (key % 8 === 4) exits.push(key);
    neighbors(key, add);
  }
  const distance = new Map(exits.map((key) => [key, 0]));
  let depth = 0;
  function layer(key) {
    if (distance.has(key)) return;
    distance.set(key, depth);
    exits.push(key);
  }
  for (let i = 0; i < exits.length; i++) {
    depth = distance.get(exits[i]) + 1;
    neighbors(exits[i], layer);
  }
  const encode = (key) => lanes.map(({ fixed, horizontal, len, step }) => {
    const pos = Math.floor(key / step) % 8;
    return horizontal ? `${pos}${fixed}${len}h` : `${fixed}${pos}${len}v`;
  }).join(' ');
  return { distance, encode };
}

for (const [mode, values] of Object.entries(openings)) {
  for (const opening of values) {
    if (seen.has(canonical(opening))) continue;
    const solved = Rules.solve(Rules.makeState({ vehicles: decode(opening) }));
    const actual = `${solved.depth}:${opening.split(':')[1]}`;
    if (solved.depth > profiles[mode][0][1]) throw Error(`Opening too hard: ${actual}`);
    buckets[mode][0].push([actual]);
    seen.add(canonical(actual));
  }
}

const patterns = new Set();
for (const [i, source] of published.entries()) {
  const vehicles = decode(source);
  const topology = vehicles.map((v) => v.ori + v.len + (v.ori === 'h' ? v.y : v.x)).slice(1).sort().join('');
  if (patterns.has(topology)) continue;
  patterns.add(topology);
  const lot = component(vehicles);
  if (!lot) continue;
  const random = Rules.rng(0xc011ec7 + i * 307);
  const positions = [...lot.distance].filter(([, depth]) => depth >= 2 && depth <= 24);
  // Select diverse arrangements in each depth range from this lane pattern.
  for (let j = positions.length - 1; j > 0; j--) {
    const k = Math.floor(random() * (j + 1));
    [positions[j], positions[k]] = [positions[k], positions[j]];
  }
  for (const [mode, ranges] of Object.entries(profiles)) {
    for (const [tier, [min, max]] of ranges.entries()) {
      const families = buckets[mode][tier];
      if (families.length >= 180) continue;
      const selected = [];
      for (const [key, depth] of positions) {
        if (depth < min || depth > max) continue;
        const row = depth + ':' + lot.encode(key);
        const identity = canonical(row);
        if (seen.has(identity)) continue;
        seen.add(identity);
        selected.push(row);
        if (selected.length === 38) break;
      }
      if (selected.length) families.push(selected);
    }
  }
  if (Object.values(buckets).every((tiers) => tiers.every((families) =>
    families.length >= 100 && families.reduce((total, rows) => total + rows.length, 0) >= count))) break;
}

const output = new URL('../assets/catalogues/', import.meta.url);
mkdirSync(output, { recursive: true });
const written = new Set();
for (const [mode, tiers] of Object.entries(buckets)) {
  for (const [tier, families] of tiers.entries()) {
    const rows = [];
    for (let i = 0; i < 38 && rows.length < count; i++) {
      for (const family of families) {
        if (family[i]) rows.push(family[i]);
        if (rows.length === count) break;
      }
    }
    console.log(mode, tier + 1, rows.length, 'lots from', families.length, 'lane patterns');
    if (rows.length !== count) throw Error('Insufficient lots for ' + mode + ' tier ' + (tier + 1));
    for (const row of rows) {
      const key = canonical(row);
      if (written.has(key)) throw Error('Duplicate lot: ' + row);
      written.add(key);
      const state = Rules.makeState({ vehicles: decode(row) });
      if (Rules.isWin(state)) throw Error('Pre-cleared lot: ' + row);
    }
    const name = `${mode}-${tier + 1}.json`;
    writeFileSync(new URL(name, output), '[\n' + rows.map((row) => JSON.stringify(row)).join(',\n') + '\n]\n');
  }
}
// Cross-check a sample from every tier with the live rules BFS.
for (const tiers of Object.values(buckets)) for (const families of tiers) {
  for (const row of families.slice(0, 4).flatMap((family) => family.slice(0, 2))) {
    const state = Rules.makeState({ vehicles: decode(row) });
    if (Rules.solve(state, cap)?.depth !== +row.split(':')[0]) throw Error('Par mismatch: ' + row);
  }
}
console.log('Verified', written.size, 'different starting lots');
