// Is everything a draft states in the candidate's own records? Figures, dates, contact details and,
// in a CV, the role lines, the skills and the names in the text are looked up in their files. A
// plain comparison: it finds what no record has, not whether a figure is used for the right thing.

import { recordText } from './answers.mjs';
import { degrees, hasDegree } from './degrees.mjs';
import { ANY_WORD, HAN, MONTH, UNIT, YEAR_MONTH, blank, changes, dates, figures, id, inHan, isMoney, spans } from './figures.mjs';
import { CAMPUS, isEveryday, isSchool, isSchoolIn, isTongue, namesTool, schoolsIn, tongues } from './names.mjs';
import { inPlace, readPlaces } from './places.mjs';
import { fold, inText, isSpelt, spellings, tidy } from './words.mjs';

// --- contact details ---------------------------------------------------------------------------

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LINK = /(?:https?:\/\/|www\.)[^\s)\]>"'，。]+|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|io|dev|org|net|me|ai|co|app|de|fr|uk|ch|eu|xyz|in|cn|page|site|tech)(?:\/[^\s)\]>"'，。]*)?(?![\w-])/g;
const PHONES = [/\+\d(?:[\d().-]|\s(?!\s)){6,}\d/g, /\(\d{2,5}\)\s?\d(?:[\d.-]|\s(?!\s)){4,}\d/g, /(?<!\d)\d{3}[-. ]\d{3}[-. ]\d{4}(?!\d)/g, /(?<!\d)1[3-9]\d[- ]\d{4}[- ]\d{4}(?!\d)/g, /(?<![\d.,])0\d{1,4}[ /.-]\d(?:[\d.-]| (?! )){4,}\d/g, /(?<![\d.,])\d{10,}(?!\d)/g];
const linkId = (s) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/[.,;:/]+$/, '');
const phoneId = (s) => s.replace(/\D/g, '').slice(-9);
const DATED = new RegExp(`(?<!\\d)${YEAR_MONTH}(?!\\d)`); // "04.2017-02.2019" is no phone number

function contacts(line) {
  const found = [];
  let rest = line;
  const take = (re, kind, of) => { rest = rest.replace(re, (all, ...a) => { if (kind === 'phone' && DATED.test(all)) return all; found.push({ raw: all.trim(), start: a.find(Number.isInteger), id: `${kind} ${of(all)}` }); return blank(all); }); };
  take(EMAIL, 'email', (s) => s.toLowerCase());
  take(LINK, 'link', linkId);
  for (const re of PHONES) take(re, 'phone', phoneId);
  return { found, rest };
}

// --- text --------------------------------------------------------------------------------------

// A line without its Markdown, the same length where it matters little: links keep both halves.
const strip = (line) => line.replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, '$1 $2 ').replace(/\*\*|__|`/g, '').replace(/(^|\s)[*_](?=\S)|(?<=\S)[*_](?=\s|[.,;:)]|$)/g, '$1');
// A job's own number is no figure either: "Re: Data Engineer (Job ID 48213)", but "posting 250 articles" is one.
const NOT_FIGURES = new RegExp(['(?<!\\d)24 ?[/x×] ?7(?!\\d)', '(?<!\\d)401 ?\\(?k\\)?', '\\d+:\\d+',
  '(?<![a-z])(?:(?:job|req|requisition|ref|reference|posting|position|vacancy)[\\s.]*(?:[:#]|(?:id|no|number|nr)(?![a-z]))|(?:job|req|requisition|position)(?=[\\s.-]*(?:[a-z]{1,4}-)?\\d{5})|kennziffer|referenz(?:nummer)?|stellen-?(?:id|nr|nummer))'
  + '[\\s.:#-]*(?!(?:19|20)\\d\\d(?:-(?:19|20)\\d\\d)?(?![\\d/-]))(?:[a-z]{1,4}-?)?\\d{3,}(?:[/-]\\d+)*'].join('|'), 'gi');
// Nor is a street, a suite or a postcode: an address is looked up whole.
const ADDRESS = new RegExp(["(?<![\\p{L}\\d])\\d{1,5}[a-zA-Z]? (?:\\p{Lu}[\\p{L}.'-]* ){1,4}?(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Lane|Ln|Way|Square|Plaza|Court|Place|Parkway|Pkwy)(?!\\p{L})",
  '\\p{Lu}[\\p{L}-]*(?: \\p{Lu}[\\p{L}-]*)*(?:straße|strasse|str\\.|weg|allee|platz|gasse|ring|damm|ufer| Straße| Platz| Weg| Allee) \\d{1,4}[a-z]?(?![\\p{L}\\d])', '(?:Suite|Ste\\.?|Floor|Apt\\.?|Unit|Room|Etage) ?#?\\d+(?!\\d)',
  '(?<=, \\p{Lu}{2} )\\d{5}(?:-\\d{4})?(?!\\d)', '(?<=^\\s*|, )\\d{5} \\p{Lu}\\p{Ll}[\\p{L} -]*(?=$|,)'].join('|'), 'gu');

// Every number, date and contact detail of one line, with what is left of the line.
function readLine(text, opts) {
  const c = contacts(strip(text).replace(NOT_FIGURES, blank).replace(/^\s*\d{1,2}[.)]\s/, blank));
  const d = dates(c.rest);
  return { contacts: c.found, dates: d.found, spans: spans(c.rest, d), figures: figures(d.rest, opts) };
}

// "使用Terraform搭建" reads "使用 Terraform 搭建".
const apart = (s) => s.replace(new RegExp(`(?<=[${HAN}])(?=[A-Za-z0-9])|(?<=[A-Za-z0-9+#])(?=[${HAN}])`, 'gu'), ' ');
const linesOf = (text) => text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\r\n?/g, '\n').split('\n');

// The language of a text, told by its small words and a CV's headings: '' when there are too few to tell. A
// CV written in another language than the records names the same things in other words.
const setOf = (s) => new Set(s.split(' '));
const SMALL = [
  ['en', setOf('the and with for from by of to'), setOf('education skills summary employment')], ['de', setOf('und mit fur von bei der die das im zur zum'), setOf('berufserfahrung ausbildung kenntnisse sprachen studium')],
  ['fr', setOf('et avec pour les des une dans sur'), setOf('competences langues diplomes')], ['es', setOf('y con para los las una del por'), setOf('experiencia educacion formacion habilidades idiomas')], ['pt', setOf('e com para os as uma da do'), setOf('experiencia formacao habilidades idiomas')],
];
export function languageOf(text) {
  const count = (re) => text.match(re)?.length ?? 0;
  if (count(new RegExp(`[${HAN}]`, 'gu')) > count(/\p{L}/gu) * 0.15) return 'zh/ja';
  const said = fold(text).match(/\p{L}+/gu) ?? [];
  const [first, second] = SMALL.map(([language, small, heads]) => [language, said.reduce((n, w) => n + (small.has(w) ? 1 : heads.has(w) ? 3 : 0), 0)]).sort((a, b) => b[1] - a[1]);
  return first[1] >= 5 && first[1] >= second[1] * 2 ? first[0] : '';
}

// --- names: roles, employers, skills -------------------------------------------------------------

const HAN_TITLES = '个人(?:简介|信息|总结|优势|概况)|自我(?:评价|介绍)|(?:工作|项目|实习|教育|任职|职业)(?:经历|经验|背景)|(?:专业|技术|核心|相关)?技能(?:清单|特长|证书)?|技术栈|(?:资格)?证书|(?:获奖|荣誉)(?:情况|经历|奖项)?|语言(?:能力)?|職務(?:経歴|要約)|学歴|自己PR|(?:保有)?スキル|資格';
const SKILLS = /skill|technolog|stack|tools|competenc|expertise|proficienc|language|framework|certif|kenntnisse|fahigkeiten|sprachen|langues|idiomas|lingue|habilidades|aptitudes|vaardigheden|技能|技术|技術|语言|スキル|기술/;
// A section's title standing alone on its line, for a CV that marks no headings.
const SECTION = /^(?:(?:professional|work|employment|career|technical|core|key|relevant|selected|other|additional)\s+)*(?:summary|profile|objective|experience|employment|history|education|skills|competenc(?:y|ies)|expertise|technologies|tools|languages|projects|certifications|awards|publications|volunteering|interests)(?:\s+(?:and|&)\s+[a-z]+)?\s*:?$/i;
const HAN_SECTION = new RegExp(`^(?:${HAN_TITLES})\\s*[:：]?$`);
const isSection = (text) => SECTION.test(text) || HAN_SECTION.test(text);
// Between Chinese words a space parts them too, and each may carry its label: "学校：浙江大学  专业：数学".
const split = (s, re) => s.split(re).flatMap((p) => p.split(new RegExp(`(?<=[${HAN}])\\s+(?=[${HAN}])`, 'u')))
  .map((p) => p.trim().replace(new RegExp(`^[${HAN}]{1,6}[:：]\\s*`, 'u'), '')).filter((p) => /\p{L}/u.test(p));
const parts = (s) => split(s, /\s*—{2,}\s*|\s+(?:[—–|·•@]|-{1,3})\s+|\s*[|｜·•;；，、]\s*|,\s+|(?<!University(?: of [A-Z][A-Za-z ]{2,20})?)\s+at\s+|\s*[()（）]\s*/); // not "University of Texas at Austin"
const items = (text) => split(text.replace(/^[-*+•]\s+/, '').replace(/^[^,:，：]{1,40}[:：]\s*/, ''), /\s*[,·•|｜;；、，。]\s*|\s+(?:[–—]|-{1,3})\s+|\s*[()（）]\s*/);
// "- Terraform", "Go, Rust, SQL": names and no sentence, under whatever heading. Chinese has no spaces to
// count its words by: there only a section that lists things does ("教育背景").
const HAN_LISTS = /教育|学历|學歷|学歴|证书|證書|资格|資格|获奖|獲獎|荣誉|榮譽|受賞/;
const isList = (text, section) => {
  if (inHan(text) && (!HAN_LISTS.test(section) || /[。！？]/.test(text))) return false;
  const list = items(text);
  const short = (item) => { const words = item.split(/\s+/); return words.length === 1 || (words.length <= 4 && !VERB.test(words[0])); };
  return (list.length > 1 || /^[-*+•]\s/.test(text)) && !/\p{Ll}{2}[.!?](?:\s|$)/u.test(text) && list.every(short);
};
// "Languages — Go, Python": what stands before a dash or a bar and a list is its label.
const LABEL = /^(?:[-*+•]\s+)?([^,:，：|–—]{2,40}?)\s+(?:[–—|]|-{1,3})\s+(?=[^|–—]*,[^|–—]*$)/;
// "精通 Python 语言，熟悉分布式系统" lists Python and 分布式系统. A longer piece is a sentence.
const HAN_LEVEL = /^(?:精通|熟[练練](?:掌握|使用|[运運]用)?|熟悉|掌握|了解|[擅善][长長]|具[备備有]|能够|有)+\s*|\s*(?:等|[编編]程|[语語]言|[开開][发發]|框架|工具|[经經][验驗]|相[关關]|技[术術])+$/g;
const skillsOf = (text) => items(text).flatMap((item) => {
  if (!inHan(item)) return [item];
  const bare = item.replace(HAN_LEVEL, '');
  return item.match(/(?<![\w.])[A-Za-z][\w.+#/-]*(?: [A-Za-z][\w.+#/-]*)*/g) ?? (bare && bare.length <= 10 ? [bare] : []);
});

// The heading a line is: the title of a section, the candidate's name at the top, or a role.
function headOf(raw) {
  const h = /^(#{1,6})\s+(.*)$/.exec(raw.trim());
  const text = strip(h ? h[2] : raw).trim();
  if (!h && !isSection(text)) return null;
  return { text, section: h?.[1].length === 2 || isSection(text), name: h?.[1].length === 1 };
}
const isBold = (raw) => /^\s*\*\*[^*]+[^*:：]\*\*(?![:：])/.test(raw) && strip(raw).trim().length <= 120;
const isCv = (lines) => lines.some((l) => /^##\s/.test(l)) || lines.filter((l) => headOf(l)?.section).length > 1;

function* claims(lines) {
  let section = '';
  let roles = false; // the section names its roles, so its bullets are about them
  for (const [i, raw] of lines.entries()) {
    const head = headOf(raw);
    if (head?.section || head?.name) { [section, roles] = [head.section ? fold(head.text) : '', false]; continue; }
    const text = strip(raw).trim();
    if (!text) continue;
    if (SKILLS.test(section)) {
      const label = LABEL.exec(text);
      if (label && !head) yield { line: i, text: label[1], kind: 'skill', label: true };
      if (!head) for (const item of skillsOf(label ? text.slice(label[0].length) : text)) yield { line: i, text: item, kind: 'skill' };
    } else if (head || isBold(raw)) {
      roles = true;
      const line = head?.text ?? strip(raw.replace(/^(\s*\*\*[^*]+\*\*)\s+(?=[\p{L}\d])/u, '$1 · ')).trim(); // "**Tech** Go, Kafka", "**Engineer** Acme"
      for (const p of parts(line)) yield { line: i, text: p, kind: 'role' };
    } else if (section && !roles && isList(text, section)) {
      for (const item of items(text)) if (!/^\D?\d/.test(item)) yield { line: i, text: item, kind: 'entry' }; // "7 years" is a figure
    } else {
      yield { line: i, text, kind: 'prose' }; // the line under the name as well: a title there is a claim
    }
  }
}

// Words in running text that look like a name: a capital inside a sentence, or a shape no plain
// word has ("PostgreSQL", "AWS", "Node.js"). German capitalises every noun and some lines every word:
// there only the second sort counts.
const NAME = /(?<![\p{L}\p{N}.+#/-])(?:\p{Lu}[\p{L}\p{N}]*|\p{Ll}+\p{Lu}[\p{L}\p{N}]*|\.NET)(?:[.+#&/-]?[\p{L}\p{N}]+)*(?:\+\+|#)?/gu;
const SHAPED = /\p{Lu}.*\p{Lu}|\p{Ll}\p{Lu}|[\p{L}][.+#]|\d/u;
const MONEY = /^(?:(?:USD|EUR|GBP|CAD|AUD|NZD|CHF|SGD|HKD|INR|JPY|CNY|RMB|PLN|SEK|NOK|DKK|BRL|MXN|ILS|Rs)(?!\p{L})\.?\s?\d|(?:USD|EUR|GBP|CAD|AUD|CHF|INR|CNY|RMB|Rs)\.?\d|(?:US|CA|AU|NZ|HK|S|R)\$)/u;
const ORDINARY = new Set(`i i'm i've i'd i'll present english cv monday tuesday wednesday thursday friday saturday sunday regards best kind warm yours sincerely thanks thank
  email phone mobile tel website portfolio address location linkedin github gmbh ag kg inc ltd llc corp plc`.split(/\s+/).concat([...MONTH.keys()]));
const GERMAN = /(?<!\p{L})(?:und|mit|für|von|bei|ich|wir|nicht|eine[nmrs]?|zur|zum|im|auf|des|der|das)(?!\p{L})/gu;
// Before a product they are part of its name: "Google Cloud", "Apache Kafka". Alone, a place someone worked.
const MAKERS = new Set(['apache', 'amazon', 'google', 'microsoft']);
const MADE = /^(?:s3|ec2|rds|sqs|sns|emr|eks|ecs|dynamodb|redshift|athena|kinesis|sagemaker|bedrock|lambda|big\w+|firestore|colab|looker|vertex|gemini|kubernetes|cloud|web|analytics|ads|sheets|docs|maps|tag|play|workspace|azure|excel|power\w*|sharepoint|visio|outlook|sql|office|word|teams|project|access|windows|dynamics|entra|fabric|copilot|visual|365)$/;
const VERB = /ed$|^(?:led|built|rebuilt|cut|ran|wrote|won|drove|grew|took|made|set|kept|taught|sold|held|began|brought|oversaw|spun|put|gave|found|using|with|for|in|at|as|on|from|the|a|an|my|our|your|we|you|this|that|to|and|but|or|so|yet|if|because|although|though|since|while|when|where|after|before|during|then|there|here|it|its|he|she|they|his|her|their|these|those|both|each|every|all|some|most|many|not|no|by|of|over|under|between|across|through|within|without|into|also|now|recently|currently|previously|earlier|later|what|how|why|who|which)$/i;

// Chinese marks no names, and German marks every noun. What stands in these places is one: "在星河科技任职",
// "担任技术总监", "毕业于浙江大学", "bei Siemens", "bei der Acme GmbH".
const HAN_STOPS = '[，。、；：（(,.;:]|\\s*$';
const HAN_NAMES = [
  new RegExp(`(?:就职于|任职于|供职于|服务于|入职|加入|加盟|来自)\\s?([${HAN}\\w· ]{2,14}?)\\s?(?=${HAN_STOPS}|工作|任职|担任|就职|实习|从事|负责|期间|后|时|至今|以来|的)`, 'gu'),
  new RegExp(`(?:曾在|目前在|现在|在)\\s?([${HAN}\\w· ]{2,14}?)\\s?(?:工作|任职|担任|就职|实习|从事)`, 'gu'),
  new RegExp(`(?:担任|曾任|现任|历任|出任|升任|晋升为)\\s?([${HAN}\\w ]{2,14}?)(?=${HAN_STOPS}|一职|期间)`, 'gu'),
  new RegExp(`(?:是|为)\\s?([${HAN}\\w· ]{2,14}?)的\\s?[${HAN}A-Za-z ]{0,10}?(?:工程师|开发者|经理|总监|架构师|分析师|设计师|负责人|实习生|科学家|顾问|主管)`, 'gu'), // "目前是美团的后端工程师"
  new RegExp(`([${HAN}]{2,20}?(?:大学|学院))`, 'gu'),
  new RegExp(`(?:毕业于|就读于|考入)\\s?([${HAN}]{1,3}大)(?![${HAN}])`, 'gu'),
  new RegExp(`(?<=本人|[是自在从读]|(?<![${HAN}]))((?:(?!本人|[我是自在从读于])[${HAN}]){1,3}大)(?![数數类類])(?=[${HAN}]{2,12}(?:专业|毕业)|\\s{4})`, 'gu'), // "浙大软件工程硕士", its degree taken out
];
// "bei Google und Siemens", "mit Rust, Scala und Terraform", "an der Technischen Universität München"
const NAMED = "\\p{Lu}[\\p{L}\\p{N}&.+#-]*(?: \\p{Lu}[\\p{L}\\p{N}&+#-]*)*";
const BEI = new RegExp(`(?<!\\p{L})(?:[Bb]ei (?:(?:der|dem) (?=(?:\\p{Lu}[\\p{L}\\p{N}&.-]* )+(?:GmbH|AG|SE|KG|Inc|Ltd)))?(${NAMED}(?:, ${NAMED})*(?: (?:und|sowie|oder) (?:bei )?${NAMED})?)|[Mm]it (${NAMED}(?:, ${NAMED})*(?:,| und| sowie| oder) ${NAMED}(?: (?:und|sowie|oder) ${NAMED})?))`, 'gu');
// "Principal backend engineer", "Head of Data", "as engineering manager": a title in running text, whatever its capitals say.
const AS = /(?<=(?<![\p{L}-])(?:as|was|am|been|became|become|being) (?:an? |the |its |their |our )?)(?!(?:an?|the|its|their|our|your) )(?:[\p{L}/&+-]+ ){0,3}?(?:manager|director|lead|leader|head|chief|architect|founder|co-founder|owner|president|principal|supervisor|executive|officer|cto|ceo|cfo|coo|engineer|developer|scientist|analyst|designer|consultant|researcher|programmer|administrator)(?![\p{L}-])/giu;
const TITLE = /(?<![\p{L}-])(?:(principal|staff|distinguished|lead|founding)(?: [\p{L}/&+-]+){0,3}? (?:engineer|developer|scientist|architect|designer|researcher|analyst|consultant|programmer|manager)|(head|director|vp|vice president) of \p{L}+|(chief) \p{L}+ officer)(?!\p{L})/giu;
const FORM = ',? (?:GmbH|AG|SE|KG|KGaA|UG|Inc|Ltd|LLC|Corp|plc)(?!\\p{L})';
const FIRM = new RegExp(`(?<![\\p{L}\\p{N}.])\\p{Lu}[\\p{L}\\p{N}&.-]*(?: \\p{Lu}[\\p{L}\\p{N}&.-]*)*(?=${FORM})`, 'gu');
const OPENS = (word) => VERB.test(word) || /^(?:Bei|Für|Als|Die|Der|Das|Im|Zur|Zum|Von|Mit|Seit|Nach)$/.test(word);
const SCHULE = /(?<!\p{L})(?:(?:Technischen?|Freien?|Fach)[ -]?)?(?:Universität|[Hh]ochschule|Uni|TU|FH|ETH)(?: (?:für|der|zu) (?=\p{Lu}))?(?: \p{Lu}[\p{L}-]+)+/gu;
const NOUN = /^(?:Ihr|Ihnen|Interesse|Bedarf)$|^\S+(?:ung|en|ern|[hk]eit|ion|tests?|schaft|tät|nis|ment|[ae]nz|ik|ie)$/; // "bei Rückfragen", "bei Planung und Umsetzung"
const NO_NAME = /^(?:大学|学院|贵|一[家名位个]|公司)|经验|期间|项目|团队|部门|领域|行业|方向|过去|以往|日常|实际|远程|场景|环境|综合性|重点|知名|一流|的$|[该其此校年所]/;
const OF_FIRM = /(?:股份)?(?:有限)?公司$/;
// "云帆科技技术总监" is an employer and a title: the one a record lists is taken off.
function unknownPart(name, { pieces }) {
  if (!inHan(name) || name.length < 4) return name;
  const at = Array.from({ length: name.length - 3 }, (_, i) => i + 2);
  if (at.some((k) => pieces.has(name.slice(0, k)) && pieces.has(name.slice(k)))) return '';
  const [end, start] = [at.find((k) => pieces.has(name.slice(k))), at.findLast((k) => pieces.has(name.slice(0, k)))];
  return end ? name.slice(0, end) : start ? name.slice(start) : name;
}
function placedNames(text, known, records) {
  const names = HAN_NAMES.flatMap((re) => [...text.matchAll(re)].map((m) => m[1].replace(OF_FIRM, '').trim()))
    .map((name) => (/(?:大学|学院)$/.test(name) ? name.replace(/^.*(?:[读入得自从在于是和与及并曾后我了]|毕业)/, '') : name)) // "我毕业于浙江大学"
    .filter((name) => name.length > 1 && !NO_NAME.test(name)).map((name) => unknownPart(name, records)).filter(Boolean);
  return names.concat([...text.matchAll(BEI)].flatMap((m) => (m[1] ?? m[2]).split(/, | (?:und|sowie|oder) (?:bei )?/)).map((name) => name.replace(new RegExp(`${FORM}.*$`, 'u'), '')).filter((name) => !NOUN.test(name)), text.match(SCHULE) ?? [], (text.match(FIRM) ?? []).map((firm) => (OPENS(firm.split(' ')[0]) ? firm.replace(/^\S+ ?/, '') : firm)).filter(Boolean),
    [...text.matchAll(TITLE)].filter((m) => !known(m[1] ?? m[2] ?? m[3])).map((m) => m[0]), text.match(AS) ?? []).filter((name, i, all) => !known(name) && !all.some((other) => other.length > name.length && other.includes(name)));
}
const isGerman = (texts) => { const all = texts.map((t) => t.text).join('\n'); return languageOf(all) !== 'en' && new Set(all.match(GERMAN)).size > 1; };

// The names of a text that `known` doesn't know, each as { line, text }. `terms`: names to look for
// where a sentence starts too, where a capital says nothing.
function unknownNames(texts, known, terms = new Set()) {
  const german = isGerman(texts);
  const runs = texts.flatMap((t) => {
    const words = t.text.match(/\p{L}[\p{L}\p{N}'’-]*/gu) ?? [];
    const titled = words.length > 4 && words.filter((w) => /^\p{Lu}/u.test(w)).length > words.length * 0.7;
    const out = [];
    for (const m of t.text.matchAll(NAME)) {
      const before = t.text.slice(0, m.index).trimEnd();
      const gap = out.length ? t.text.slice(out.at(-1).at(-1).end, m.index) : '';
      const word = { line: t.line, text: m[0], start: m.index, end: m.index + m[0].length, opens: !before || /[.!?:;•–—(-]$/.test(before), nouns: german || titled };
      if (ORDINARY.has(fold(m[0])) || (/^\p{Lu}{2}$/u.test(m[0]) && before.endsWith(','))) continue; // "Austin, TX"
      if ((/\d\s?(?:[KMB]|[万亿])?$/.test(before) && UNIT.test(t.text.slice(m.index))) || MONEY.test(t.text.slice(m.index))) continue; // "2 TB", "USD 200k", "S$9M"
      if (/^ (?:of (?:the )?)?$/.test(gap)) out.at(-1).push({ ...word, gap }); // "Google Cloud Platform", "University of Washington"
      else out.push([word]);
    }
    return out;
  });
  const found = [];
  for (const run of runs) {
    if (known(run.map((w) => (w.gap ?? '') + w.text).join(''))) continue;
    let last = null;
    for (let i = 0; i < run.length; i++) {
      const w = { ...run[i] };
      const next = run[i + 1];
      if (next && MAKERS.has(fold(w.text)) && (MADE.test(fold(next.text)) || fold(w.text) === 'apache')) { w.text += next.gap + next.text; i++; } // one name, looked up as one
      const plain = !SHAPED.test(w.text) && !terms.has(tidy(w.text)) && (w.nouns || (w.opens && (!run[i + 1] || VERB.test(w.text))));
      if (plain || known(w.text)) last = null;
      else if (last) last.text += w.gap + w.text;
      else found.push(last = { line: w.line, text: w.text });
    }
  }
  return found;
}

// --- the check ---------------------------------------------------------------------------------

// Money and a plain count of the same size back each other: "revenue of 1.2 million", "$1.2M".
const loose = (reading) => {
  const [kind, value] = reading.split(' ');
  return Number(value) < 1000 ? [reading] : isMoney(kind) ? [reading, `any ${value}`] : kind === 'plain' ? [reading, `count ${value}`] : [reading];
};
const accepts = (reading) => {
  const [kind, value] = reading.split(' ');
  return isMoney(kind) ? [reading, `count ${value}`] : kind === 'plain' ? [reading, `any ${value}`] : [reading];
};

const STUDIES = /educat|academic|studi|ausbildung|bildung|formation|formacion|istruzione|教育|学历|學歷|学歴/;
/** What a set of files states. `texts` are the candidate's records, as text. */
export function readRecords(texts) {
  const r = { ids: new Set(), text: '', degrees: [], lines: [], schools: [], tongues: new Map(), spans: [], jobs: [], pieces: new Set(), languages: new Set(texts.map(languageOf).filter(Boolean)) };
  for (const text of texts) {
    const all = linesOf(recordText(text)); // without its comments: "<!-- never used Rust -->" is no claim to Rust
    const lines = all.map((line) => (isSection(headOf(line)?.text ?? '') ? '' : line)); // nor "Professional Experience" to a "Professional" certificate
    r.text += `\n${tidy(lines.join('\n'))}`;
    r.lines.push(...lines);
    r.schools.push(...schoolsIn(lines));
    const top = all.findIndex((line) => line.trim() && line.length < 80); // the name, "M. A. Khan"
    let section = '';
    let under = [[], []]; // the names in the heading and in the bold line that a line stands under
    let studied = -2; // the last line with a degree
    lines.forEach((line, i) => {
      const head = headOf(all[i]);
      if (head?.section || head?.name) section = head.section ? fold(head.text) : '';
      if (head) under = [head.section || head.name ? [] : employersIn(head.text), []];
      else if (isBold(line)) under[1] = employersIn(strip(line));
      for (const d of degrees(apart(strip(line)))) {
        studied = i;
        r.degrees.push({ ...d, name: i === top, near: tidy(d.subject ? line : lines.slice(Math.max(0, i - 1), i + 2).join(' ')) });
      }
      if (inHan(line)) for (const p of parts(undated(strip(line)))) r.pieces.add(p.replace(OF_FIRM, ''));
      for (const t of tongues(strip(line))) r.tongues.set(t.tongue, Math.max(t.rank, r.tongues.get(t.tongue) ?? 0));
      const { contacts: c, dates: d, figures: f, spans: s } = readLine(line, { records: true });
      const dated = s.filter((x) => x.until);
      if (dated.length) { // the employer stands above the dates, on their line or on the one beside it
        const beside = [i - 1, i, i + 1].filter((k) => k === i || (lines[k]?.length < 100 && !/^\s*[-*+•]\s|^\s*$/.test(lines[k]) && !dates(lines[k]).found.length));
        const at = new Set([...under.flat(), ...beside.flatMap((k) => employersIn(strip(lines[k])))]);
        for (const x of dated) x.at = at;
      }
      r.spans.push(...dated);
      if (!STUDIES.test(section) && (section || studied < i - 1)) r.jobs.push(...dated);
      for (const x of c) r.ids.add(x.id);
      for (const x of d) { r.ids.add(`year ${x.year}`); r.ids.add(id('plain', x.year)); for (const m of x.months) r.ids.add(`month ${x.year}-${m}`); }
      for (const x of f) {
        for (const reading of x.readings) for (const v of loose(reading)) r.ids.add(v);
        if (x.alsoPlain) for (const v of x.values) r.ids.add(id('plain', v));
      }
      for (const x of changes(line, { records: true })) for (const reading of x.is) r.ids.add(reading);
    });
  }
  return r;
}

const has = (r, x) => r.ids.has(x);
/** Is this name in the records, however it is written? A tool called by an everyday word needs a line that names the tool. */
function onFile(r, name) {
  const names = spellings(name);
  const everyday = isEveryday(names[0]);
  return !names.length || names.some((n) => (isEveryday(n) ? r.lines.some((line) => namesTool(line, n)) : !(everyday && names[0].startsWith(n)) && isSpelt(r.text, n)));
}
const isSchoolOf = (r, name) => isSchool(name, r.schools) || isSchoolIn(r.lines, name);

// --- how long ------------------------------------------------------------------------------------

const month = (d) => d.year * 12 + (d.months[0] ?? 1) - 1;
// A date as the first and the last month it may mean: "2017" is any of twelve.
const monthsOf = (d) => [month(d), month(d) + (d.months.length ? 0 : 11)];
const sameTime = (a, b) => a.year === b.year && (!a.months.length || !b.months.length || a.months.some((m) => b.months.includes(m)));
/** Do these two ends of one stretch agree? A record's end still ahead ("expected May 2027") is open. */
function sameEnd(known, said, now) {
  if (known === 'now' || known === said) return true;
  return said === 'now' ? monthsOf(known)[1] >= now : sameTime(known, said);
}
// Two roles one after the other at one employer may stand as one stretch: every end the records lead to from its start.
function endsFrom(spans, from) {
  const seen = new Set();
  const take = (next) => spans.filter((s) => !seen.has(s) && next(s)).forEach((s) => {
    seen.add(s);
    if (s.until !== 'now') take((x) => [...x.at].some((name) => s.at.has(name)) && Math.abs(month(x.from) - month(s.until)) <= (x.from.months.length && s.until.months.length ? 2 : 11));
  });
  take((s) => sameTime(s.from, from));
  return [...seen].map((s) => s.until);
}
/** "5+ years", "nearly six years", "3 months": is that the time from the start of a job to the end of it or of a later one? `theirs`: the posting asks for that number, so only all the jobs together count. */
function lasts(jobs, { values, long, atLeast }, now, theirs = false) {
  if (!long) return false;
  const times = [...new Map(jobs.map((s) => [`${month(s.from)} ${s.until === 'now' ? s.until : month(s.until)}`, [monthsOf(s.from), s.until === 'now' ? [now, now + 1] : [monthsOf(s.until)[0], monthsOf(s.until)[1] + 1]]])).values()].slice(0, 60);
  const fits = (from, to) => values.some((v) => {
    const [least, most] = [to[0] - from[1], to[1] - from[0]];
    const said = long === 'years' ? v * 12 : v;
    return most > 0 && (long === 'years' ? said > least - 12 && said <= most + 6 : said >= least && said <= most);
  });
  if (!times.length) return false;
  const [first, last] = [times.map(([from]) => from).sort((a, b) => a[0] - b[0])[0], times.map(([, to]) => to).sort((a, b) => b[1] - a[1])[0]];
  if (theirs) return fits(first, last);
  return (atLeast && long === 'years' && values.some((v) => v * 12 <= last[1] - first[0])) || times.some(([from, to], i) => fits(from, to) || (long === 'years' && times.some(([, later], j) => j !== i && later[1] > to[1] && fits(from, later))));
}
// Their own site or profile, or a page under it.
const hasLink = (r, x) => has(r, x) || [...r.ids].some((known) => known.startsWith('link ') && known.includes('/') && x.startsWith(`${known}/`));

// A letter's greeting and subject are about its reader: "尊敬的张博士：" is no degree either.
const HAN_GREETING = /^\s*(?:尊敬|亲爱|敬爱|致).{0,40}[：:，,]\s*$/;
const HELLO = '(?:dear|hello|hi|sehr geehrter?|liebe[rs]?|bonjour|madame|estimad[oa])(?![\\w-]).{0,80}';
const GREETING = new RegExp(`^\\s*${HELLO}$|${HAN_GREETING.source}`, 'i');
const TO_READER = new RegExp(`^\\s*(?:${HELLO}|(?:to|re|cc|attn|subject|betreff|betrifft) ?:.{0,120}|(?:to|an) (?:the|whom|das|die) .{0,80}[,:])$|${HAN_GREETING.source}`, 'i');
// The name in "2018.07-2021.02 星河科技" and in "Engineer, Jul '18 – Present".
function undated(text) {
  const { found, rest } = dates(text);
  if (!found.length) return text.trim();
  const before = text.slice(0, Math.min(...found.map((d) => d.start))).trim();
  if (/\p{L}/u.test(before)) return before;
  const after = rest.replace(/^[^\p{L}\d]*(?:(?:(?:to|until|present|current|now|today|bis|heute|至今|现在|現在)(?!\p{L})|(?:till|through|à|al?|至|到)(?=\s{2}))[^\p{L}\d]*)*/iu, '');
  return after.split(/\s{4,}/)[0].trim(); // up to the next date, which left a gap
}
// The names in a title, a school or a skill, without the dates and the degrees, which are looked up on
// their own: "浙江大学计算机硕士 2018 – 2021" names a school.
const NO_CLAIM = /^(?:present|heute|current|today|now|remote|hybrid|on-?site|至今|现在|目前|現在)$|^(?:c?gpa|grade|(?:abschluss)?note|绩点)\W*\d|^(?:(?:key|main|major|notable|selected|core)\s+)?(?:achievements?|accomplishments?|responsibilities|duties|highlights|contributions|results|impact|projects|technologies|tech(?: stack)?|stack|tools)$|^(?:(?:expected|anticipated|projected)\s+)?(?:graduat(?:ed|ion|ing)|completion|completed|class of|conferred|awarded|expected|anticipated)\W*$|^(?:voraussichtlich(?:er abschluss)?|abgeschlossen|预计|预计毕业|毕业|应届)\W*$|^(?:inc|ltd|llc|gmbh|ag|corp|co|plc|limited)\W*$/i;
// "Graduated with a B.S. from Stanford University": beside the degree stands a school, and words that name nothing.
const BESIDE = new Set(`a an the my from at of by in on with and degree degrees diploma graduate graduated graduating graduation complete completed earned received hold holds holding expected
  anticipated progress ongoing class program programme studies student candidate pursuing dual double joint combined integrated full-time part-time online minor minoring major majors majored majoring
  concentration specialization specialisation specializing specialising focus focused focusing emphasis track am der die des mit und bei von`.split(/\s+/));
// How far a certificate or a skill goes: "– Associate", "(expert)".
const RATED = /^(?:associate|professional|specialty|expert|practitioner|foundational|fundamentals|advanced|intermediate|beginner|basics?|proficient|experienced|working knowledge|familiar|level \d|i{1,3}|iv)$/i;
// "summa cum laude", "with honors", "Dean's List": looked up wherever they stand.
const HONOURS = /(?<![\p{L}-])(?:(?:(?:summa|magna|maxima|insigni) )?cum laude|(?:with|mit) (?:(?:the )?(?:highest|high|great|first[- ]class|departmental|university|bester|besonderer) )?(?:honou?rs|distinction|auszeichnung)|(?:highest|high|first[- ]class|second[- ]class|departmental) (?:honou?rs|distinction)|valedictorian|salutatorian|dean's list|phi beta kappa|tau beta pi)(?![\p{L}-])|优秀毕业生|国家奖学金|[一二三]等奖学金/giu;
const isHonour = (s) => tidy(s).replace(new RegExp(HONOURS.source, 'iu'), '') === '';
const isBeside = (word) => { const w = word.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ''); return !w || (w !== w.toUpperCase() && BESIDE.has(w.toLowerCase())); }; // "MIT" is a school
function beside(text) {
  const words = text.split(/\s+/);
  while (words.length && isBeside(words[0])) words.shift();
  while (words.length && isBeside(words.at(-1))) words.pop();
  return words.join(' ');
}
function namesIn(text, isKnown = () => false) {
  const name = undated(text);
  const own = degrees(name);
  const rest = own.reduceRight(([s, ...after], d) => [s.slice(0, d.start), s.slice(d.end), ...after], [name]);
  const studied = own.length ? !own.some((d) => d.han) : /^(?:double |dual )?(?:minor|major|concentration|speciali[sz]ation|focus)(?: in)? /i.test(name);
  return (studied ? rest.flatMap((s) => (isKnown(beside(s)) ? [s] : s.split(/ (?:from|at|with|by|in|an der|mit|bei) /)).map(beside)) : rest) // not "University of Texas at Austin"
    .map((s) => s.replace(/^(?:学历|学位|专业)[:：]?|(?:学历|学位|专业)$/g, '').trim())
    .filter((s) => /\p{L}/u.test(s) && !s.match(EMAIL) && !NO_CLAIM.test(s) && !isSection(s) && !isHonour(s) && !MONTH.has(fold(s).replace(/\W+$/, '')) && (s === text.trim() || !/^\D?\d/.test(s)));
}
// The names beside a job's dates that may be its employer's: no title and no place.
const JOB = /engineer|develop|manage|analyst|lead|intern|director|architect|scientist|consult|design|special|associate|assistant|officer|programmer|research|student|teacher|entwickl|ingenieur|praktik|berat|leiter|工程|经理|开发|实习|总监|主管|设计|研究|顾问/;
const isPlace = (s) => readPlaces(s).every((p) => !p.rest);
const employersIn = (text) => parts(undated(text)).map(tidy).filter((s) => s.length > 1 && !JOB.test(s) && !NO_CLAIM.test(s) && !isPlace(s));
// A product keeps its name in every language ("Terraform", "AWS"), "Leadership" and "Networking" don't.
const TRANSLATED = /(?:ing|tions?|ship|ments?|ics|[iu]ty|ture|work|sis|ness|[ae]nce|ese|ish|ian|german|french|mandarin|korean|databases?|microservices?|algorithms?|systems?|agile)$/i;
const isProduct = (name) => /^\S+$/.test(name) && !inHan(name) && (SHAPED.test(name) || (/^\p{Lu}/u.test(name) && !TRANSLATED.test(name)));

/**
 * What the draft states that no record has. `missing` needs a source; `posting` is in the job
 * posting and in no record (fine about the employer, never about the candidate); `named` are names
 * in the text that no record has: the employer's in a letter, or another word for something a record
 * does have, or an invention. `translated`: the draft is in another language than every record, so its
 * titles, employers, schools and skills are only `named`. `nouns`: its running text is German, where a
 * capital says nothing, so most names in it are not looked up.
 */
export function checkDraft(text, records, { posting = null, now = new Date() } = {}) {
  const lines = linesOf(text);
  const cv = isCv(lines);
  const places = []; // the addresses found, which hold no other name
  const near = (i) => strip(lines[i]).trim();
  const language = languageOf(text);
  const translated = language !== '' && records.languages.size > 0 && !records.languages.has(language);
  const out = { cv, translated, nouns: false, counts: { figure: 0, date: 0, contact: 0, degree: 0, role: 0, skill: 0, entry: 0 }, missing: [], posting: [], named: [] };
  const report = (i, raw, kind, inPosting, list = 'missing') => out[inPosting && !cv ? 'posting' : list].push({ line: i + 1, text: raw, kind, near: near(i), ...(inPosting ? { posting: true } : {}) });
  // Above a letter's greeting stand addresses and the job's number, in the shapes of every country: a line
  // there with a number no record has is for a look.
  const hail = cv ? -1 : lines.findIndex((line) => GREETING.test(line));
  const isHead = (i) => i < hail && near(i).split(/\s+/).length < 15;
  const soon = (y) => !cv && (y === now.getFullYear() || y === now.getFullYear() + 1); // a letter's own date, a start date
  const today = now.getFullYear() * 12 + now.getMonth();
  const stretches = [];
  const dateIn = (x, d) => (d.months.length ? d.months.some((m) => has(x, `month ${d.year}-${m}`)) : has(x, `year ${d.year}`) || has(x, id('plain', d.year)));

  lines.forEach((line, i) => {
    const head = isHead(i);
    const address = head ? [] : [...strip(line).matchAll(ADDRESS)];
    if (address.length) {
      out.counts.contact++;
      places.push({ line: i, text: near(i) });
      const known = (x) => address.every((m) => inText(x.text, m[0]));
      // The candidate's own needs a record; the employer's, in a letter, a look.
      const whole = strip(line).slice(address[0].index, address.at(-1).index + address.at(-1)[0].length);
      if (!known(records)) report(i, /\p{L}/u.test(whole) ? whole : near(i).slice(0, 80), 'address', posting && known(posting), cv ? 'missing' : 'named');
    }
    const r = readLine(address.length ? strip(line).replace(ADDRESS, blank) : line);
    // "[linkedin.com/in/x](https://linkedin.com/in/x)" is one link.
    for (const c of r.contacts.filter((a, n, all) => all.findIndex((b) => b.id === a.id) === n)) {
      out.counts.contact++;
      const known = (x) => (c.id.startsWith('link ') ? hasLink(x, c.id) : has(x, c.id));
      if (!known(records)) report(i, c.raw, 'contact', posting && known(posting));
    }
    const none = []; // what no record has: its text, its kind, whether the posting has it, whether the line is to be listed for it
    for (const d of r.dates) {
      out.counts.date++;
      if (!soon(d.year) && !dateIn(records, d)) none.push([d.raw, 'date', posting && dateIn(posting, d), head]);
    }
    stretches.push(...r.spans.filter((s) => s.until).map((s) => ({ ...s, line: i })));
    for (const f of r.figures) {
      out.counts.figure++;
      const known = (x) => [...f.readings].some((reading) => accepts(reading).some((v) => has(x, v)));
      const theirs = posting && known(posting); // the "5+ years" a posting asks for are the candidate's only over all their jobs
      if (!known(records) && !lasts(records.jobs, f, today, theirs)) none.push([f.raw, 'figure', theirs, head && f.kind === 'plain']);
    }
    const inHead = none.filter((x) => x[3]);
    if (inHead.length) {
      places.push({ line: i, text: near(i) });
      report(i, near(i).slice(0, 100), 'letterhead', inHead.every((x) => x[2]), 'named');
    }
    for (const [raw, kind, theirs, listed] of none) if (!listed) report(i, raw, kind, theirs);
    for (const g of changes(strip(line))) {
      out.counts.figure++;
      const known = (x) => g.is.some((reading) => has(x, reading));
      if (!known(records)) report(i, g.raw, 'figure', posting && known(posting));
    }
    for (const d of HAN_GREETING.test(line) ? [] : degrees(apart(strip(line)))) {
      out.counts.degree++;
      // What a posting asks for is no degree of the candidate's.
      if (!hasDegree(records, d)) report(i, d.raw, 'degree', false, translated && records.degrees.some((x) => x.level === d.level && !x.name) ? 'named' : 'missing');
    }
    for (const [raw] of strip(line).matchAll(HONOURS)) {
      const honour = raw.replace(/^(?:with|mit) (?:the )?/i, '');
      if (!inText(records.text, honour.replace(/(?<=class) (?:honou?rs|distinction)$/i, ''))) report(i, honour, 'degree', posting && inText(posting.text, honour));
    }
    for (const t of tongues(strip(line))) if (t.rank > (records.tongues.get(t.tongue) ?? 0)) report(i, t.raw, 'skill', posting && posting.tongues.get(t.tongue) >= t.rank);
  });
  // An end that no record gives that job: "– Present" for one that is over, or the end of a later one. Beside
  // the true one it is the time at one employer, above the roles there.
  for (const s of stretches) {
    const jobs = records.spans.filter((x) => sameTime(x.from, s.from));
    const ends = jobs.map((x) => x.until);
    const right = (known) => (x) => known.some((end) => sameEnd(end, x.until, today));
    if (!ends.length || right(ends)(s) || stretches.some((x) => x !== s && sameTime(x.from, s.from) && right(ends)(x))) continue;
    if (s.until !== 'now' && (!cv || !dateIn(records, s.until))) continue; // that date is listed already, and a letter sums up
    const theirs = !cv && !s.from.months.length && !jobs.some((x) => [...x.at].some((name) => inText(tidy(near(s.line)), name))); // "since 2021 you have grown"
    report(s.line, s.raw, 'date', false, theirs || right(endsFrom(records.spans, s.from))(s) ? 'named' : 'missing');
  }

  const top = lines.findIndex((line) => line.trim());
  if (cv && /^\s*(?:# *)?(?:Prof\.? ?)?Dr\.? \p{Lu}\p{Ll}/u.test(lines[top]) && !hasDegree(records, { level: 'doctor', kind: '', subject: '' })) report(top, 'Dr.', 'degree', false);

  const prose = [];
  let before = { line: -1, text: '' };
  const told = lines.map((line) => line.replace(CAMPUS, (school) => (isSchoolIn(records.lines, school) ? ' ' : school))); // "UCLA" on file
  for (const c of cv ? claims(told) : told.map((line, i) => ({ line: i, text: TO_READER.test(line) ? '' : strip(line).trim(), kind: 'prose' }))) {
    if (c.kind === 'prose') { prose.push(c); continue; }
    if (c.label && (isSection(c.text) || SKILLS.test(fold(c.text)))) continue; // "Programming languages — Go, Python"
    for (const name of namesIn(c.text, (x) => isSchoolOf(records, x))) {
      out.counts[c.kind]++;
      const known = (x) => onFile(records, x) || (c.kind !== 'skill' && isSchoolOf(records, x));
      const last = before.line === c.line ? before.text : '';
      // "AWS Certified Developer – Associate", "Terraform (expert)": how far it goes is looked up with what it is about.
      if (RATED.test(name) && last) {
        if (!isTongue(last) && onFile(records, last) && !inText(records.text.replace(/[,:;|]/g, ' '), `${last} ${name}`)) report(c.line, `${last} – ${name}`, c.kind, false, translated ? 'named' : 'missing');
        continue;
      }
      before = { line: c.line, text: name };
      if (c.kind === 'role' && last && !known(name) && inPlace(last, name)) continue; // "San Francisco, California"
      // "Go and Python" is two skills.
      const each = known(name) ? [name] : c.kind === 'role' ? name.split(/ at /) : name.split(/\s+(?:and|und|et|y|e|en|&)\s+|\s*\/\s*/i);
      for (const item of each) {
        if (known(item)) continue;
        if (c.kind !== 'role' && isTongue(item)) { // its level was looked up with the figures
          for (const t of tongues(item)) if (!t.rank && !records.tongues.has(t.tongue)) report(c.line, t.raw, c.kind, posting && posting.tongues.has(t.tongue));
          continue;
        }
        // "Kafka migration", "event-driven systems": the names in it need a source, the rest may be other words for their work.
        const words = c.kind === 'entry' && !inHan(item) ? item.split(/\s+/) : [];
        const names = words.filter((w, k) => SHAPED.test(w) || (k > 0 && /^\p{Lu}/u.test(w)));
        const soft = c.label || (translated && !isProduct(item)) || (words.length > 1 && !names.length);
        for (const w of names.length && words.length > 1 ? names.filter((x) => !known(x)) : [item]) report(c.line, w, c.kind, posting && onFile(posting, w), soft ? 'named' : 'missing');
      }
    }
  }
  // Names in running text, without its degrees and contact details.
  const plain = (t) => degrees(t).reduceRight((line, d) => line.slice(0, d.start) + blank(line.slice(d.start, d.end)) + line.slice(d.end), contacts(t).rest);
  const terms = new Set(posting ? unknownNames(posting.lines.map((t, line) => ({ line, text: strip(t).trim() })), () => false).flatMap((w) => [tidy(w.text), ...tidy(w.text).split(' ')]) : []);
  const seen = new Set();
  const running = prose.map((c) => ({ line: c.line, text: plain(apart(c.text.replace(NOT_FIGURES, blank).replace(ADDRESS, blank))) }));
  const known = (name) => onFile(records, name) || ((/\s/.test(name) || name.length > 2 || inHan(name)) && isSchoolOf(records, name)); // not "UI", with the University of Illinois on file
  out.nouns = isGerman(running);
  const placed = running.flatMap(({ line, text: t }) => placedNames(t, known, records).map((name) => ({ line, text: name })));
  const others = unknownNames(running, known, terms).filter((w) => ![...placed, ...places].some((p) => p.line === w.line && (p.text.includes(w.text) || inText(tidy(p.text), w.text))));
  const listed = new Map(); // "fluent German" is there already
  for (const x of [...out.missing, ...out.posting]) listed.set(x.line, `${listed.get(x.line) ?? ''}\n${x.text}`);
  for (const w of [...placed, ...others]) {
    const key = tidy(w.text);
    if (seen.has(key) || listed.get(w.line + 1)?.includes(w.text)) continue;
    seen.add(key);
    const theirs = posting && onFile(posting, w.text);
    out[theirs && !cv ? 'posting' : 'named'].push({ line: w.line + 1, text: w.text, kind: 'name', near: near(w.line), ...(theirs ? { posting: true } : {}) });
  }
  return out;
}

// --- the candidate's files -----------------------------------------------------------------------

// A story grows with every retelling, so its figures count only when its `Figures:` line says
// where they come from; an unmarked one is unverified. The story itself still names things.
export function storyRecords(text) {
  return linesOf(text).map((line) => {
    if (!/^\s*Figures:/i.test(line)) return line.replace(/\d+/g, ' ').replace(new RegExp(ANY_WORD, 'gi'), ' ');
    return line.split(/\s*·\s*/).filter((item) => /\((?:source|stated by)\b/i.test(item)).map((item) => item.replace(/\((?:source|stated by)[^)]*\)/gi, '')).join(' · ');
  }).join('\n');
}

// What the candidate is looking for isn't what they have done: a target title backs no title.
const WISHES = new Set(['targets', 'deal_breakers', 'culture', 'blocked_companies', 'agent', 'follow_ups']);
export function profileRecords(yaml) {
  let wish = false;
  return linesOf(yaml).filter((line) => {
    const key = /^([\w-]+):/.exec(line)?.[1];
    if (key) wish = WISHES.has(key);
    return !wish && !/^\s*#/.test(line);
  }).map((line) => line.replace(/\s#\s.*$/, '')).join('\n');
}

// A line in the career record that says it is not settled backs nothing.
export const careerRecords = (text) => linesOf(text).filter((line) => !/\b(?:unverified|unconfirmed|not confirmed|can't confirm|cannot confirm)\b/i.test(line)).join('\n');
