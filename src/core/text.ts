// "element" or "elements", for messages like `${n} ${plural(n, "element")}`.
export function plural(count: number, word: string, pluralWord = `${word}s`): string {
  return count === 1 ? word : pluralWord;
}
