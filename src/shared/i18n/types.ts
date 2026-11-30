import type { en } from './translations/en';

type DeepStrings<T> = { [K in keyof T]: T[K] extends string ? string : DeepStrings<T[K]> };

/** Every language must provide exactly the keys of the English source. */
export type Translations = DeepStrings<typeof en>;

type Join<Prefix extends string, Key extends string> = Prefix extends '' ? Key : `${Prefix}.${Key}`;

type Paths<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? Join<Prefix, K> : Paths<T[K], Join<Prefix, K>>;
}[keyof T & string];

/** Dot-separated key of a translatable string, e.g. `"tabs.manager.dashboard"`. */
export type TranslationKey = Paths<Translations>;

export type TranslationParams = Record<string, string | number>;
