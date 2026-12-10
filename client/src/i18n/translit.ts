// Uzbek Latin -> Uzbek Cyrillic. The Cyrillic texts are produced from the Uzbek (Latin) ones by these rules, so every
// new text is available in Cyrillic at once; a text the rules get wrong is fixed in `messages/uzcFixes.ts`.

const APOSTROPHES = "'‘’ʻʼ`´";

// Names and codes that stay as they are written.
const KEEP = /(\{\w+\}|\bExcel\b|\bA4\b|\bPDF\b|\bJSON\b|\bTelegram\b)/;

const SINGLE: Record<string, string> = {
  a: 'а',
  b: 'б',
  c: 'ц',
  d: 'д',
  f: 'ф',
  g: 'г',
  h: 'ҳ',
  i: 'и',
  j: 'ж',
  k: 'к',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о',
  p: 'п',
  q: 'қ',
  r: 'р',
  s: 'с',
  t: 'т',
  u: 'у',
  v: 'в',
  w: 'в',
  x: 'х',
  y: 'й',
  z: 'з',
};

const isApostrophe = (ch: string | undefined): boolean => ch !== undefined && APOSTROPHES.includes(ch);
const isLetter = (ch: string | undefined): boolean => ch !== undefined && /\p{L}/u.test(ch);
const isUpper = (ch: string): boolean => ch !== ch.toLowerCase();

function transliterateSegment(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const lower = ch.toLowerCase();
    const next = text[i + 1]?.toLowerCase();
    const wordStart = !isLetter(text[i - 1]) && !isApostrophe(text[i - 1]);
    const emit = (cyrillic: string, consumed = 0): void => {
      out += isUpper(ch) ? cyrillic.toUpperCase() : cyrillic;
      i += consumed;
    };

    if (lower === 'o' && isApostrophe(text[i + 1])) emit('ў', 1);
    else if (lower === 'g' && isApostrophe(text[i + 1])) emit('ғ', 1);
    else if (lower === 's' && next === 'h') emit('ш', 1);
    else if (lower === 'c' && next === 'h') emit('ч', 1);
    else if (lower === 'y' && next === 'o' && !isApostrophe(text[i + 2])) emit('ё', 1);
    else if (lower === 'y' && next === 'u') emit('ю', 1);
    else if (lower === 'y' && next === 'a') emit('я', 1);
    else if (lower === 'y' && next === 'e') emit(wordStart ? 'е' : 'йе', 1);
    else if (lower === 'e') emit(wordStart ? 'э' : 'е');
    else if (isApostrophe(ch)) out += isLetter(text[i - 1]) && isLetter(text[i + 1]) ? 'ъ' : ch;
    else if (Object.hasOwn(SINGLE, lower)) emit(SINGLE[lower]);
    else out += ch;
  }
  return out;
}

/** Writes an Uzbek Latin text in Cyrillic. Placeholders such as {name} and the names in `KEEP` are left untouched. */
export function toCyrillic(text: string): string {
  return text
    .split(KEEP)
    .map((part, index) => (index % 2 === 1 ? part : transliterateSegment(part)))
    .join('');
}
