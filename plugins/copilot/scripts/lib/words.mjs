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

// --- names, for the fact check --------------------------------------------------------------------

const ALIASES = [
  'postgres|postgresql', 'k8s|kubernetes', 'js|javascript', 'ts|typescript', 'go|golang', 'c#|csharp', '.net|dotnet', 'mongo|mongodb', 'aws|amazon web services', 'gcp|google cloud|google cloud platform', 'azure|microsoft azure',
  'react|react.js|reactjs', 'node|node.js|nodejs', 'vue|vue.js|vuejs', 'next.js|nextjs', 'express|express.js|expressjs', 'angular|angularjs', 'sklearn|scikit-learn', 'pytorch|torch', 'elasticsearch|elastic',
  'ml|machine learning', 'ai|artificial intelligence', 'nlp|natural language processing', 'llm|large language model', 'ci/cd|continuous integration', 'etl|extract transform load', 'api|application programming interface',
  'senior|sr', 'junior|jr', 'nyc|new york|new york city', 'sf|san francisco', 'us|usa|united states', 'uk|united kingdom',
  'honors|honours|hons|cum laude', 'high honors|high honours|magna cum laude', 'highest honors|highest honours|summa cum laude',
].map((g) => g.split('|'));
// "Apache Kafka" is Kafka and "Amazon S3" is S3. Of a maker people also work for, only these: a "Google SRE" is more than an SRE.
const MAKER = /^(?:apache (?=\S)|(?:amazon|aws|google|microsoft|ms) (?=(?:s3|ec2|rds|sqs|sns|emr|eks|ecs|ecr|lambda|dynamodb|redshift|athena|kinesis|sagemaker|cloudfront|cloudwatch|bigquery|bigtable|firestore|colab|looker|azure|excel|powerpoint|sharepoint|visio|outlook|sql server|power bi)$))/;
const squash = (s) => s.replace(/[\s-]/g, '');
/** A text as names are compared in it: folded, "M.S." as "ms", "&" as "and", no quotes or Markdown. */
export const tidy = (s) => fold(s).replace(/\b(?:[a-z]{1,2}\.){2,}/g, (m) => m.replace(/\./g, '')).replace(/&/g, ' and ').replace(/[*_`"“”]/g, '').replace(/\s+/g, ' ').trim();

// Is this name in the records (`text`, tidied), however it is spaced or abbreviated? Latin names stand
// on their own; other scripts have no spaces to go by.
export function inText(text, name) {
  const n = tidy(name).replace(/^[^\p{L}\p{N}.]+|[^\p{L}\p{N}+#]+$/gu, '');
  if (!n) return true;
  if (n.length > 300) return text.includes(n); // no name: a whole line in capitals
  if (!/[a-z0-9]/.test(n)) return new RegExp(spaced(n)).test(text);
  const forms = [n, ...(ALIASES.filter((g) => g.some((a) => squash(a) === squash(n))).flat())];
  if (n.length > 3 && n.endsWith('s')) forms.push(n.slice(0, -1));
  if (MAKER.test(n)) forms.push(n.replace(MAKER, ''));
  if (/^(?:ms|microsoft) /.test(n)) forms.push(n.replace(/^ms/, 'microsoft'), n.replace(/^microsoft/, 'ms'));
  return forms.some((f) => new RegExp(`(?<![a-z0-9])${spaced(f)}(?:e?s)?(?![a-z0-9+#])`).test(text));
}
