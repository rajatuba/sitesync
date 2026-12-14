import { en } from './locales/en';

/** Dotted paths of every string in T, e.g. 'sync.status.synced'. */
type StringPaths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${StringPaths<T[K]>}`;
}[keyof T & string];

type Path = StringPaths<typeof en>;
type WithoutPluralSuffix<P> = P extends `${infer Base}_one` ? Base : never;
type PluralKey = WithoutPluralSuffix<Path>;

/** What t accepts. Strings with _one and _other entries are listed once, without the suffix. */
export type TranslationKey = Exclude<Path, `${string}_one` | `${string}_other`> | PluralKey;

type Params = Record<string, string | number>;

const strings = new Map(flatten(en));

function flatten(node: object, prefix = ''): [string, string][] {
  return Object.entries(node).flatMap(([key, value]: [string, string | object]) =>
    typeof value === 'string' ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`),
  );
}

/** The text for a key, with {{name}} filled in from params. Plural keys need a count. */
export function t<K extends TranslationKey>(
  key: K,
  ...[params = {}]: K extends PluralKey ? [params: Params & { count: number }] : [params?: Params]
): string {
  const plural = `${key}_${params.count === 1 ? 'one' : 'other'}`;
  const text = strings.get(key) ?? strings.get(plural) ?? key;
  return text.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => String(params[name] ?? placeholder));
}

const translation = { t };

/** How components get t, so they render again when the language changes (once there is more than one). */
export function useTranslation(): { t: typeof t } {
  return translation;
}
