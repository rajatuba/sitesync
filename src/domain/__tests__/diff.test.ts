import { makeFields } from '../../../test/fixtures';
import { diffFields, threeWayMerge } from '../diff';

test('threeWayMerge: disjoint changes merge', () => {
  const base = makeFields({ notes: 'a', status: 'scheduled' });
  const r = threeWayMerge(base, { ...base, notes: 'mine' }, { ...base, status: 'passed' });
  expect(r.conflicts).toEqual([]);
  expect(r.merged).toMatchObject({ notes: 'mine', status: 'passed' });
  expect(r.autoFromRemote).toEqual(['status']);
});

test('threeWayMerge: same field changed differently conflicts', () => {
  const base = makeFields({ notes: 'a' });
  const r = threeWayMerge(base, { ...base, notes: 'mine' }, { ...base, notes: 'theirs' });
  expect(r.conflicts).toEqual([{ field: 'notes', base: 'a', local: 'mine', remote: 'theirs' }]);
  expect(r.merged.notes).toBe('mine');
  expect(r.autoFromRemote).toEqual([]);
});

test('threeWayMerge: same field changed identically is not a conflict', () => {
  const base = makeFields({ notes: 'a' });
  const r = threeWayMerge(base, { ...base, notes: 'x' }, { ...base, notes: 'x' });
  expect(r.conflicts).toEqual([]);
  expect(r.merged.notes).toBe('x');
  expect(r.autoFromRemote).toEqual([]);
});

test('diffFields returns only changed keys', () => {
  const base = makeFields();
  expect(diffFields(base, { ...base, title: 'New' })).toEqual({ title: 'New' });
  expect(diffFields(base, base)).toEqual({});
});
