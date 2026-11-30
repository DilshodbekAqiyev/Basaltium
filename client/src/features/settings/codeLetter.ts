/** First letter of a person's name, uppercased — used as the Excel column header letter. */
export function suggestCode(name: string): string {
  const first = name.trim().match(/\p{L}/u)?.[0];
  return first ? first.toLocaleUpperCase() : '';
}

/** Keeps the code in sync with the name until the user edits the code by hand. */
export function nextCode(prevName: string, nextName: string, currentCode: string): string {
  const wasAuto = currentCode === '' || currentCode === suggestCode(prevName);
  return wasAuto ? suggestCode(nextName) : currentCode;
}
