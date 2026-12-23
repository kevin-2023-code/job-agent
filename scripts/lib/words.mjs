// Words as the filters in portals.yml and the fact check compare them.

// Lower case, accents and ligatures folded: "Zürich" is "zurich", "Télétravail" is "teletravail".
export const fold = (s) => String(s ?? '').normalize('NFKD').replace(/\p{Mn}/gu, '').toLowerCase()
  .replace(/[’‘]/g, "'").replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe');

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A word or phrase however it is spaced: "full stack", "full-stack" and "fullstack" are one.
export const spaced = (s) => [...s.replace(/[\s-]+/g, '')].map(escape).join('[\\s-]?');

// The word on its own, so "intern" doesn't find "internal tools".
export function hasWord(text, word) {
  const w = fold(word).trim();
  return w !== '' && new RegExp(`(?:^|[^a-z0-9])${spaced(w)}(?:[^a-z0-9]|$)`).test(fold(text));
}

// "MLOps" reads "ML Ops" and "GenAI" reads "Gen AI", so a short word is still found in them.
const splitCase = (s) => String(s ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');

// A filter's word in a title or a place. A long one may sit anywhere in the text. A short one in
// Latin letters, alone or first in a phrase, may not: "AI" is not in "Retail", "ML engineer" is
// not in "HTML Engineer", "US" is not in "Austin". Two letters are a word of their own; three may
// also start one, so "eng" still finds "Engineer".
export function hasKeyword(text, keyword) {
  const k = fold(keyword).trim();
  if (!k) return false;
  const texts = [fold(text), fold(splitCase(text))]; // "AI engineer" is in "GenAI Engineer"
  const short = /^[a-z0-9+#.]{1,3}(?![a-z0-9+#.])/.exec(k)?.[0];
  if (short !== k) {
    const re = new RegExp(`(?:^|[^a-z0-9])${spaced(k)}`);
    return texts.some((t) => (!short && t.includes(k)) || re.test(t));
  }
  const re = new RegExp(`(?:^|[^a-z0-9])${escape(k)}${k.length === 3 ? '' : 's?(?:[^a-z0-9]|$)'}`);
  return texts.some((t) => re.test(t));
}
