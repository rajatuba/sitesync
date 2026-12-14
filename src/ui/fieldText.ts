import type { InspectionFields } from '@/domain/inspection';
import type { t as translate } from '@/i18n';
import { formatDate } from '@/i18n/format';

/** A field's value as the user reads it: enums and dates as labels. '' if the field is empty. */
export function fieldText(
  t: typeof translate,
  fields: InspectionFields,
  field: keyof InspectionFields,
): string {
  switch (field) {
    case 'category':
      return t(`enums.category.${fields.category}`);
    case 'status':
      return t(`enums.status.${fields.status}`);
    case 'priority':
      return t(`enums.priority.${fields.priority}`);
    case 'scheduledFor':
      return formatDate(fields.scheduledFor);
    default:
      return fields[field];
  }
}

/** Texts up to this long are always shown whole. */
const EXCERPT_LENGTH = 280;
/** How much of the text before the first difference is shown. */
const CONTEXT_LENGTH = 60;
/** How far a cut may move to fall between two words. */
const SNAP_LENGTH = 20;

/**
 * The part of a long text where it starts to differ from other, with '…' where text is left out.
 * The start alone would look the same on both sides when only the end was changed.
 */
export function excerpt(text: string, other: string): string {
  if (text.length <= EXCERPT_LENGTH) return text;
  let same = 0;
  while (same < text.length && text[same] === other[same]) same++;

  const start = cutAfter(text, Math.max(0, same - CONTEXT_LENGTH));
  const end = cutAfter(text, Math.min(text.length, start + EXCERPT_LENGTH));
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

/** The first place from index on where the text can be cut: after a space, if there is one nearby. */
function cutAfter(text: string, index: number): number {
  if (index === 0 || index === text.length) return index;
  const space = text.slice(index, index + SNAP_LENGTH).search(/\s/);
  if (space >= 0) return index + space + 1;
  // Never between the two halves of one character, such as an emoji.
  const code = text.charCodeAt(index);
  return code >= 0xdc00 && code <= 0xdfff ? index + 1 : index;
}
