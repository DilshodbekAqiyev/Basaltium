/** Case-insensitive substring match. `needle` is expected already trimmed and lower-cased. */
export const includesText = (haystack: string, needle: string): boolean => haystack.toLowerCase().includes(needle);

/** Normalises what the user typed into a search box for `includesText`. */
export const toNeedle = (input: string): string => input.trim().toLowerCase();
