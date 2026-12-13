import { makeFields } from '../../../test/fixtures';
import { EDITABLE_FIELDS, inspectionFieldsSchema, pickFields } from '../inspection';

const messages = (r: ReturnType<typeof inspectionFieldsSchema.safeParse>) =>
  r.success ? [] : r.error.issues.map((i) => i.message);

test('schema accepts valid fields and trims strings', () => {
  const r = inspectionFieldsSchema.safeParse(makeFields({ title: '  Hi  ' }));
  expect(r.success && r.data.title).toBe('Hi');
});

test('schema rejects empty title and >4000-char notes with i18n key messages', () => {
  expect(messages(inspectionFieldsSchema.safeParse(makeFields({ title: '   ' })))).toEqual([
    'form.errors.titleRequired',
  ]);
  expect(messages(inspectionFieldsSchema.safeParse(makeFields({ notes: 'x'.repeat(4001) })))).toEqual([
    'form.errors.tooLong',
  ]);
});

test('schema rejects empty site and enforces max lengths', () => {
  expect(messages(inspectionFieldsSchema.safeParse(makeFields({ siteName: '' })))).toEqual([
    'form.errors.siteRequired',
  ]);
  for (const f of [
    { title: 'x'.repeat(121) },
    { siteName: 'x'.repeat(121) },
    { address: 'x'.repeat(201) },
    { inspector: 'x'.repeat(81) },
  ]) {
    expect(messages(inspectionFieldsSchema.safeParse(makeFields(f)))).toEqual(['form.errors.tooLong']);
  }
  expect(inspectionFieldsSchema.safeParse(makeFields({ notes: 'x'.repeat(4000) })).success).toBe(true);
});

test('schema rejects bad date format', () => {
  expect(inspectionFieldsSchema.safeParse(makeFields({ scheduledFor: '15/01/2026' })).success).toBe(false);
});

test('pickFields returns exactly the editable keys', () => {
  const picked = pickFields({ ...makeFields(), id: 'x', extra: 1 } as never);
  expect(Object.keys(picked).sort()).toEqual([...EDITABLE_FIELDS].sort());
  expect(picked).toEqual(makeFields());
});
