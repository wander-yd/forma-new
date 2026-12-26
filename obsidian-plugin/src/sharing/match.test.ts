// A file finds its shared space again, and a copy of it does not. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Share } from '../share/send';
import { shareOf } from './match';

const share = (id: string, over: Partial<Share> = {}): Share => ({ id, file: 'Trips/Japan.forma', space: 'r', title: 'Japan', version: 1, sent: '2026-12-24T10:00:00Z', size: 1, print: '', ...over });
const has = (n: string): boolean => n === 'r' || n === 'x';
const at = (...paths: string[]) => (p: string): boolean => paths.includes(p);

void test('its own path and its Node', () => {
  assert.equal(shareOf([share('a')], 'Trips/Japan.forma', has, at('Trips/Japan.forma'))?.id, 'a');
  assert.equal(shareOf([], 'Trips/Japan.forma', has, at('Trips/Japan.forma')), null);
});

void test('renamed or moved: known by the central Node', () => {
  assert.equal(shareOf([share('a')], 'Old/Japan 2026.forma', has, at('Old/Japan 2026.forma'))?.id, 'a');
});

void test('a copy beside the first one is not the shared one', () => {
  assert.equal(shareOf([share('a')], 'Trips/Japan copy.forma', has, at('Trips/Japan.forma', 'Trips/Japan copy.forma')), null);
});

void test('the first one renamed on this device: it keeps the link, a copy does not get it', () => {
  const there = at('Trips/Japan 2027.forma', 'Trips/Japan copy.forma'), now = (): string => 'Trips/Japan 2027.forma';
  assert.equal(shareOf([share('a')], 'Trips/Japan 2027.forma', has, there, now)?.id, 'a');
  assert.equal(shareOf([share('a')], 'Trips/Japan copy.forma', has, there, now), null);
});

void test('another file at the same path is not the shared one', () => {
  assert.equal(shareOf([share('a', { space: 'someone else' })], 'Trips/Japan.forma', has, at('Trips/Japan.forma')), null);
});

void test('of two, the one at this path, then a finished one, then the last sent', () => {
  const here = 'Trips/Japan.forma', only = at(here);
  assert.equal(shareOf([share('moved', { file: 'gone.forma', sent: '2026-12-25T10:00:00Z' }), share('here')], here, has, only)?.id, 'here');
  assert.equal(shareOf([share('cut off', { version: 0, sent: '' }), share('done')], here, has, only)?.id, 'done');
  assert.equal(shareOf([share('old'), share('new', { sent: '2026-12-25T10:00:00Z' })], here, has, only)?.id, 'new');
});
