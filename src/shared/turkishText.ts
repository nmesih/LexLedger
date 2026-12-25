/**
 * Turkish-aware text helpers shared by the main process and the UI.
 * SQLite's LIKE/ORDER BY and plain toLowerCase() only handle ASCII letters, so
 * "çağla" would not find "Çağla" and Ç/İ/Ş would sort after Z.
 */

/** Lower-cases with Turkish rules; ı and i are treated as the same letter so caps-lock input matches. */
const fold = (text: string): string =>
  text.normalize('NFC').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i')

export const includesTr = (text: string | null | undefined, query: string): boolean =>
  fold(text ?? '').includes(fold(query))

const collator = new Intl.Collator('tr-TR')

export const compareTr = (a: string, b: string): number => collator.compare(a, b)
