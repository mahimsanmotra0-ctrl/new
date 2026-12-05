import test from 'node:test';
import assert from 'node:assert/strict';
import {
  moveItemByDelta,
  reorderItemToTarget,
  resolveOrderedIds,
  resolveOrderedItems,
} from './browserWidgetOrder';

test('resolveOrderedIds preserves saved order and appends new items without duplicates', () => {
  const defaults = ['blank', 'simpler', 'drumrack', 'sequencer', 'aether'];
  assert.deepEqual(
    resolveOrderedIds(defaults, ['drumrack', 'blank', 'unknown', 'blank']),
    ['drumrack', 'blank', 'simpler', 'sequencer', 'aether']
  );
  assert.deepEqual(resolveOrderedIds(defaults, null), defaults);
});

test('moveItemByDelta moves item up and down within bounds', () => {
  const order = ['a', 'b', 'c'];
  assert.deepEqual(moveItemByDelta(order, 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(moveItemByDelta(order, 'b', 1), ['a', 'c', 'b']);
  assert.deepEqual(moveItemByDelta(order, 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(moveItemByDelta(order, 'c', 1), ['a', 'b', 'c']);
});

test('reorderItemToTarget moves dragged item to target slot', () => {
  const order = ['a', 'b', 'c', 'd'];
  assert.deepEqual(reorderItemToTarget(order, 'd', 'b'), ['a', 'd', 'b', 'c']);
  assert.deepEqual(reorderItemToTarget(order, 'a', 'c'), ['b', 'c', 'a', 'd']);
  assert.deepEqual(reorderItemToTarget(order, 'b', 'missing'), order);
});

test('resolveOrderedItems returns objects matching resolved id sequence', () => {
  const items = [
    { id: 'x', label: 'X' },
    { id: 'y', label: 'Y' },
    { id: 'z', label: 'Z' },
  ];
  const resolved = resolveOrderedItems(items, ['z', 'x'], (i) => i.id);
  assert.deepEqual(
    resolved.map((i) => i.id),
    ['z', 'x', 'y']
  );
});
