// Words as the filters in portals.yml and the fact check compare them.

// Lower case, accents and ligatures folded: "Zürich" is "zurich", "Télétravail" is "teletravail".
export const fold = (s) => String(s ?? '').normalize('NFKD').replace(/\p{Mn}/gu, '').toLowerCase()
  .replace(/[’‘]/g, "'").replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe');

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A word or phrase however it is spaced: "full stack", "full-stack" and "fullstack" are one.
export const spaced = (s) => [...s.replace(/[\s-]+/g, '')].map(escape).join('[\\s-]?');

// Two ways to write one thing.
const ALIASES = [
  'postgres|postgresql', 'k8s|kubernetes', 'js|javascript', 'ts|typescript', 'go|golang', 'c#|csharp', '.net|dotnet', 'mongo|mongodb', 'aws|amazon web services', 'gcp|google cloud|google cloud platform', 'azure|microsoft azure',
  'react|react.js|reactjs', 'node|node.js|nodejs', 'vue|vue.js|vuejs', 'next.js|nextjs', 'express|express.js|expressjs', 'angular|angularjs', 'sklearn|scikit-learn', 'pytorch|torch', 'elasticsearch|elastic',
  'ml|machine learning', 'ai|artificial intelligence', 'nlp|natural language processing', 'llm|large language model', 'ci/cd|continuous integration', 'etl|extract transform load', 'api|application programming interface', 'rest|restful',
  'senior|sr|snr', 'junior|jr|jnr', 'nyc|new york|new york city', 'sf|san francisco', 'us|usa|united states', 'uk|united kingdom',
  'honors|honours|hons|cum laude', 'high honors|high honours|magna cum laude', 'highest honors|highest honours|summa cum laude',
].map((g) => g.split('|'));
// A filter's phrase, and the same one with a word of it written the other way: "ML engineer" is also "machine
// learning engineer", "Go" is "Golang" and "senior" is "Sr.".
const FORMS = new Map();
function forms(keyword) {
  const k = plain(keyword).trim();
  if (!FORMS.has(k)) {
    const alone = (a) => new RegExp(`(?<![a-z0-9.+#])${spaced(a)}(?![a-z0-9+#])`);
    const other = (group) => { const a = [...group].sort((x, y) => y.length - x.length).find((x) => alone(x).test(k)); return a ? group.map((b) => k.replace(alone(a), b)) : []; };
    FORMS.set(k, [...new Set([k, ...ALIASES.flatMap(other)])].filter(Boolean));
  }
  return FORMS.get(k);
}
// "Sr. Engineer", "Snr. Engineer"; "Semi Senior" is Latin America's name for the middle level, not a senior's.
const plain = (s) => fold(s).replace(/(?<![a-z0-9])([sj]n?r)\./g, '$1').replace(/(?<![a-z0-9])semi[\s-]?senior(?![a-z0-9])/g, 'mid level');

// The word on its own, so "intern" doesn't find "internal tools".
export const hasWord = (text, word) => forms(word).some((w) => new RegExp(`(?:^|[^a-z0-9])${spaced(w)}(?:[^a-z0-9]|$)`).test(plain(text)));

// "MLOps" reads "ML Ops" and "GenAI" reads "Gen AI", so a short word is still found in them.
const splitCase = (s) => String(s ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');

// A filter's word in a title or a place. A long one may sit anywhere in the text. A short one in
// Latin letters, alone or first in a phrase, may not: "AI" is not in "Retail", "ML engineer" is
// not in "HTML Engineer", "US" is not in "Austin". Two letters are a word of their own; three may
// also start one, so "eng" still finds "Engineer".
export function hasKeyword(text, keyword) {
  const texts = [plain(text), plain(splitCase(text))]; // "AI engineer" is in "GenAI Engineer"
  return forms(keyword).some((k) => isIn(texts, k));
}
function isIn(texts, k) {
  const short = /^[a-z0-9+#.]{1,3}(?![a-z0-9+#.])/.exec(k)?.[0];
  if (short !== k) {
    const re = new RegExp(`(?:^|[^a-z0-9])${spaced(k)}`);
    return texts.some((t) => (!short && t.includes(k)) || re.test(t));
  }
  const re = new RegExp(`(?:^|[^a-z0-9])${escape(k)}${k.length === 3 ? '' : 's?(?:[^a-z0-9]|$)'}`);
  return texts.some((t) => re.test(t));
}

// --- names, for the fact check --------------------------------------------------------------------

// "Apache Kafka" is Kafka and "Amazon S3" is S3. Of a maker people also work for, only these: a "Google SRE" is more than an SRE.
const MAKER = /^(?:apache (?=\S)|(?:amazon|aws|google|microsoft|ms) (?=(?:s3|ec2|rds|sqs|sns|emr|eks|ecs|ecr|lambda|dynamodb|redshift|athena|kinesis|sagemaker|cloudfront|cloudwatch|bigquery|bigtable|firestore|colab|looker|azure|excel|powerpoint|sharepoint|visio|outlook|sql server|power bi)$))/;
/** A text as names are compared in it: folded, "M.S." as "ms", "Sr." as "sr", "&" as "and", without quotes, brackets, colons, Markdown and the dashes between words. */
export const tidy = (s) => plain(s).replace(/\b(?:[a-z]{1,2}\.){2,}/g, (m) => m.replace(/\./g, '')).replace(/&/g, ' and ').replace(/[*_`"“”]/g, '').replace(/[()（）]|:(?=\s)|\s[–—-]{1,3}\s/g, ' ').replace(/\s+/g, ' ').trim();

/** A name in every way it may be written: "The Kafka APIs" is "kafka api" too. Empty when there is no name in it. */
export function spellings(name) {
  const n = tidy(name).replace(/^[^\p{L}\p{N}.]+|[^\p{L}\p{N}+#]+$/gu, '');
  if (!n || n.length > 300 || !/[a-z0-9]/.test(n)) return n ? [n] : []; // over 300 it is no name: a whole line in capitals
  const names = [...forms(n)];
  if (n.startsWith('the ')) names.push(n.slice(4));
  if (n.length > 3 && n.endsWith('s')) names.push(...forms(n.slice(0, -1)));
  if (MAKER.test(n)) names.push(n.replace(MAKER, ''));
  if (/^(?:ms|microsoft) /.test(n)) names.push(n.replace(/^ms/, 'microsoft'), n.replace(/^microsoft/, 'ms'));
  return names;
}
// Is this spelling in the text (tidied), however it is spaced? Latin names stand on their own; other
// scripts have no spaces to go by.
export const isSpelt = (text, n) => (n.length > 300 ? text.includes(n) : new RegExp(/[a-z0-9]/.test(n) ? `(?<![a-z0-9])${spaced(n)}(?:e?s)?(?![a-z0-9+#])` : spaced(n)).test(text));
/** Is this name in the text (tidied), in any spelling? */
export function inText(text, name) {
  const names = spellings(name);
  return !names.length || names.some((n) => isSpelt(text, n));
}
