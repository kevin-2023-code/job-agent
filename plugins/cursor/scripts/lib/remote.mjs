// Is a posting remote? Its board's own field first, then the words boards use for it.

import { fold } from './words.mjs';

// Remote work in the words boards use, folded. "remote" may be part of a longer label
// ("US-Remote"); the others stand on their own.
const REMOTE_WORDS = [
  'remotely(?!\\s+(?:operated|piloted|controlled|managed|monitored|sensed|supervised|crewed))', 'work(?:ing)? from (?:home|anywhere)', 'wfh', 'telecommut(?:e|ing)', 'telework(?:ing)?', 'home[- ]?based', 'home[- ]?office',
  'telearbeit', 'mobiles arbeiten', 'ortsunabhangig', 'teletravail', 'a distance', 'teletrabajo', 'teletrabalho', 'a distancia',
  'remot[oa]', 'telelavoro', 'smart working', 'thuiswerk(?:en)?', 'op afstand', 'distansarbete', 'hemarbete', 'pa distans',
  'hjemmekontor', 'fjernarbejde', 'etatyo', 'praca zdalna', 'zdaln(?:ie|a|y)',
];
const REMOTE_CJK = ['远程', '遠程', '远端', '遠端', '居家办公', '居家辦公', '在家办公', '在家工作', 'リモート', '在宅', 'テレワーク', '원격', '재택'].map(fold);
const REMOTE = new RegExp(`remote(?!ly)|(?<![a-z0-9])(?:${REMOTE_WORDS.join('|')})(?![a-z0-9])|${REMOTE_CJK.join('|')}`, 'g');

// "No remote", "not a remote role", "kein Homeoffice"; "Remote: no", "Homeoffice nicht möglich".
// The denial has to be about the word itself: "Homeoffice - ohne Vorkenntnisse" and "Remote,
// no travel" deny something else, and "Remote (not available in Colorado)" is remote everywhere else.
const SOMEWHERE = '(?!\\s+(?:in|to|for|from|outside|within)\\s+(?!(?:this|that|these|those|our|now|any|all)(?![a-z])|the\\s+(?:role|position|job|time|moment|first|team|office)))';
const DENIED_BEFORE = /(?:(?:^|[^a-z0-9])(?:no|not|non|never|without|isn't|kein(?:e|en|er)?|nicht|ohne|pas de|sans|sin|senza|geen|niet|bez|nie)\s*-?\s*(?:(?:a|an|any|fully|full|100 ?%|currently|yet|available for|eligible for|open to|offered as|for)\s+){0,3}|(?:不可|不支持|不接受|不提供|无|無|非)\s*)$/;
const DENIED_AFTER = new RegExp('^\\s*(?:(?:work|working|role|position|option)\\s+){0,2}[-–—:(?]*\\s*(?:(?:no|nein|non|nee|nie)\\s*(?:$|[),.;|/•·(])'
  + `|(?:is\\s+|are\\s+)?(?:not|nicht|niet)\\s+(?:currently\\s+|yet\\s+)?(?:possible|available|offered|eligible|allowed|supported|permitted|considered|accepted|an option|open|moglich|vorgesehen|mogelijk)${SOMEWHERE}|unavailable${SOMEWHERE}|impossible|不可|なし)`);

function remoteMentions(text) {
  const t = fold(text);
  return [...t.matchAll(REMOTE)].map((m) => ({ word: m[0], before: t.slice(0, m.index), after: t.slice(m.index + m[0].length) }))
    .filter((m) => !DENIED_BEFORE.test(m.before) && !DENIED_AFTER.test(m.after));
}

const NOWHERE = /(?:^|[^a-z0-9])(?:virtual|anywhere|worldwide|distributed)(?:[^a-z0-9]|$)/;
export const placeIsRemote = (location) => remoteMentions(location).length > 0 || NOWHERE.test(fold(location));

/** A location without its words for remote work: "Remote - US" leaves the place. */
export const withoutRemote = (text) => fold(text).replace(REMOTE, ' ').replace(/100 ?%/g, ' ');

// A title says it only when it sets the word apart ("(Fully Remote)", "Engineer - Remote, US",
// "100% remote", "Remote Backend Engineer"). In "Remote Sensing Engineer" the word is the job's.
const JOB_WORD = /^\s+(?:sensing|sensors?|support|access|monitoring|operations?|operators?|controls?|controlled|desktop|hands|patient|care|sites?|offices?|services|systems?|diagnostics?|infrastructure|devices?|imaging|inspection|surgery|vehicles?|driving|pilots?|piloting|weapons?|connectivity|proctor(?:ing)?|deposit|start|areas?|communit(?:y|ies)|locations?|camp|mine|mining)(?![a-z0-9])/;
const WHOLLY = /(?:100 ?%|fully|full|completely|permanently|entirely|komplett|voll)\s*$/;
export function titleIsRemote(title) {
  return remoteMentions(title).some(({ word, before, after }) => {
    if (word !== 'remote' || WHOLLY.test(before)) return true; // "work from home", "Homeoffice": never the job's own word
    if (JOB_WORD.test(after)) return false;
    if (!before.trim()) return true;
    if (!after.trim() && !/(?:^|\s)(?:of|for|in|to|and|the)\s*$/.test(before)) return true;
    // Set off by punctuation: "(US Remote)", "- Remote, EMEA", "| Remote".
    const part = /^[\s\S]*(?:[([{|,;:/•·*–—]|(?:^|\s)-|-\s|-$)([^([{|,;:/•·*–—]*)$/.exec(before)?.[1].trim();
    return part === '' || (part !== undefined && part.split(/\s+/).length <= 3 && /^\s*[)\]}|,;:/•·*–—-]/.test(after));
  });
}

/**
 * Is the posting remote? `workplace` is the board's own field ("Remote", "hybrid", "on-site")
 * and decides when it is set; `flag` is a yes/no field, where only a yes says something. Then
 * the location's words, then the title's.
 */
export function isRemote({ workplace, flag, location, title } = {}) {
  const w = String(workplace ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (w === 'remote') return true;
  if (['hybrid', 'onsite', 'inoffice'].includes(w)) return false;
  return flag === true || placeIsRemote(location) || titleIsRemote(title);
}
