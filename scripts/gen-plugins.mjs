#!/usr/bin/env node
// Maintainers only. Builds one self-contained plugin per agent under plugins/, plus each
// agent's marketplace file at the repository root, from one source:
//   AGENTS.md          → skills/job-agent/SKILL.md (the overview skill every plugin loads)
//   skills/, bin/, scripts/, templates/, examples/, docs/, LICENSE, THIRD_PARTY_NOTICES.md
//                      → copied into each plugin
//   distribution/plugin.source.json → manifests and marketplace entries
//   distribution/agents.json + AGENTS.md + skills/job-run → agents/<id>.md, agents/README.md
//     (per-agent steps, and the setup message for chat agents)
//
//   node scripts/gen-plugins.mjs           write everything
//   node scripts/gen-plugins.mjs --check   exit 1 if anything on disk differs (CI)

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRegistry, agentDoc, agentsIndex } from './lib/agents.mjs';
import { BOARDS } from './lib/boards.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HARNESSES = ['claude', 'codex', 'cursor', 'copilot'];
const COPY_DIRS = ['skills', 'bin', 'scripts', 'templates', 'examples', 'docs', 'assets'];
// Maintainer scripts: not shipped.
const SKIP = new Set(['scripts/gen-plugins.mjs', 'scripts/upstream-sync.mjs']);

const src = JSON.parse(readFileSync(join(ROOT, 'distribution', 'plugin.source.json'), 'utf8'));
const posix = (p) => p.split(sep).join('/');
const json = (v) => JSON.stringify(v, null, 2) + '\n';

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(abs));
    else out.push(abs);
  }
  return out.sort();
}

// The overview skill: AGENTS.md with skill frontmatter.
function overviewSkill() {
  const body = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8').replace(/^# job-agent\n/, '# job-agent: how to work\n');
  return `---\nname: job-agent\ndescription: ${JSON.stringify(src.overviewDescription)}\n---\n\n<!-- Generated from AGENTS.md by scripts/gen-plugins.mjs. Edit AGENTS.md instead. -->\n\n${body}`;
}

function base() {
  return {
    name: src.name,
    version: src.version,
    description: src.description,
    author: src.author,
    homepage: src.homepage,
    repository: src.repository,
    license: 'MIT',
    keywords: src.keywords,
  };
}

function manifests(h) {
  const url = src.mcp.url;
  const server = src.mcp.serverName;
  switch (h) {
    case 'claude':
      return {
        // The Claude directory accepts only Markdown, JSON, YAML and images from
        // unverified publishers, so this plugin carries no scripts (skills run
        // them through npx) and declares the MCP server inline.
        '.claude-plugin/plugin.json': {
          $schema: 'https://json.schemastore.org/claude-code-plugin-manifest.json',
          ...base(),
          description: claudeDescription(),
          icon: './assets/logo.png',
          documentationUrl: src.homepage,
          supportUrl: src.urls.support,
          privacyPolicyUrl: src.urls.privacyPolicy,
          termsOfServiceUrl: src.urls.termsOfService,
          mcpServers: { [server]: { type: 'http', url } },
        },
      };
    case 'codex':
      return {
        '.codex-plugin/plugin.json': {
          ...base(),
          skills: './skills/',
          mcpServers: './.mcp.json',
          interface: {
            displayName: src.displayName,
            shortDescription: src.shortDescription,
            longDescription: src.description,
            developerName: src.author.name,
            category: 'Productivity',
            capabilities: ['Read', 'Write'],
            websiteURL: src.homepage,
            supportURL: src.urls.support,
            privacyPolicyURL: src.urls.privacyPolicy,
            termsOfServiceURL: src.urls.termsOfService,
            defaultPrompt: src.defaultPrompts,
            composerIcon: './assets/logo.svg',
            logo: './assets/logo.png',
          },
        },
        '.mcp.json': { mcpServers: { [server]: { type: 'http', url } } },
      };
    case 'cursor':
      return {
        '.cursor-plugin/plugin.json': { ...base(), logo: 'assets/logo.svg' },
        'mcp.json': { mcpServers: { [server]: { url } } },
      };
    case 'copilot':
      return {
        'plugin.json': { $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', ...base() },
        'mcp.json': { $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json', mcpServers: { [server]: { type: 'streamable-http', url } } },
      };
  }
}

function rootFiles() {
  const owner = src.author;
  const entry = (h) => ({ name: src.name, source: `./plugins/${h}`, description: h === 'claude' ? claudeDescription() : src.description, version: src.version });
  return {
    '.claude-plugin/marketplace.json': {
      $schema: 'https://json.schemastore.org/claude-code-marketplace.json',
      name: src.marketplaceName,
      description: claudeDescription(),
      owner,
      plugins: [{ ...entry('claude'), category: 'productivity' }],
    },
    '.agents/plugins/marketplace.json': {
      name: src.marketplaceName,
      interface: { displayName: src.displayName },
      plugins: [{
        name: src.name,
        source: { source: 'local', path: './plugins/codex' },
        policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
        category: 'Productivity',
      }],
    },
    '.cursor-plugin/marketplace.json': {
      name: src.marketplaceName,
      owner,
      metadata: { description: src.description, version: src.version },
      plugins: [{ ...entry('cursor'), category: 'productivity' }],
    },
    '.github/plugin/marketplace.json': {
      name: src.marketplaceName,
      owner,
      metadata: { description: src.description, version: src.version },
      plugins: [entry('copilot')],
    },
    // Gemini CLI installs the repository itself as an extension.
    'gemini-extension.json': {
      name: src.name,
      version: src.version,
      description: src.description,
      contextFileName: 'AGENTS.md',
      mcpServers: { [src.mcp.serverName]: { httpUrl: src.mcp.url } },
    },
  };
}

// The address of each system's boards, for an agent that asks by itself: without what only the script needs
// (Ashby's pay figures, where the next page starts).
const BOARD_APIS = Object.values(BOARDS)
  .map((b) => `${b.name} \`${b.url('<board>').replace(/[?&](?:includeCompensation=true|offset=0)$/, '')}\``).join(', ');

// The Claude directory refuses a plugin whose text tells Claude or the user to add an MCP
// server the plugin doesn't declare, and the publisher attests that the plugin runs no
// code outside its declared MCP servers. So the Claude build ships no scripts and its
// text runs none: no installer, no local Node scripts, no browser-MCP setup notes, and
// sign-in only for the one server it declares. Each entry is [from, to]; `from` is a
// string or a RegExp, and must match.
const CLAUDE_SCRIPTS_SECTION = `## Scripts

This build of the plugin ships no code and runs none. Where a skill says \`job-agent <command>\`, do that step with your own tools instead:

- \`where\` / \`init\`: the workspace is the current folder if it holds \`profile/\`, else \`~/job-agent\`; create \`profile/\`, \`knowledge/\`, \`data/\`, \`reports/\` and \`output/\` there when they're missing.
- \`scan\`: fetch the public job-board API of each company in \`portals.yml\` (${BOARD_APIS}), keep the postings that match its filters and that \`data/applications.tsv\` doesn't already hold, and list them.
- \`check\`: read that one posting from the same public APIs (Greenhouse \`…/boards/<board>/jobs/<id>\`, Lever \`https://api.lever.co/v0/postings/<board>/<id>\`, SmartRecruiters \`…/companies/<board>/postings/<id>\`, Workable \`https://apply.workable.com/api/v2/accounts/<board>/jobs/<code>\`, Ashby and Recruitee: the board above, looking for it). Closed is Greenhouse's or Workable's 404 for the posting, or \`active: false\` on SmartRecruiters. A posting missing from the others can be unlisted and still open to people with its link: open the link to decide. Anything you could not read is unknown, never closed.
- \`discover\`: try the company's likely board names (lowercase, without Inc, LLC, GmbH or Ltd, joined and hyphenated) on those board APIs, and add the one that answers with its jobs to \`portals.yml\` once the candidate agrees.
- \`schedule\`: this build sets up no daily run; the candidate starts each run.
- \`track\`: keep \`data/applications.tsv\` as a tab-separated table with the columns id, date, company, role, status, grade, url, report, next, next_date, notes.
- \`kb\`: search \`knowledge/\` and \`profile/\` with your own search tools.
- \`facts\`: before a résumé, letter or answer goes out, look up each figure, date, contact detail, degree, employer, title and skill in it in the candidate's own records, and list the ones no record has.
- \`doctor\`: say what \`profile/\` still lacks, and whose details it holds when they aren't the candidate's.
- \`download\`: save the file the link gives in \`output/files/\` with your own tools, or ask the candidate to.
- \`pdf\`: write the résumé or letter as Markdown in \`output/\` and tell the candidate to print it to PDF from their browser.
- \`changed\`: compare \`profile/cv.md\` and \`profile/profile.yml\` with what the account already holds.
- \`list\`: keep \`data/apply-list.tsv\` as a tab-separated table with the columns id, added, company, role, url, added_by, note, approved, state, kind, reason; connected, use \`get_shortlist\` and \`update_shortlist\` instead.
- \`agent\`: the steps per agent are at https://github.com/kevin-2023-code/job-agent/tree/main/agents.
`;

const CLAUDE_REWRITES = {
  'skills/job-agent/SKILL.md': [
    [/## Running the scripts\n\n[^\n]*\n/, CLAUDE_SCRIPTS_SECTION],
    [
      '- The tool isn\'t there at all → local mode, and offer the one-line install (`npx -y github:kevin-2023-code/job-agent install`) once.',
      "- The tool isn't there at all → local mode.",
    ],
    [
      "tell the candidate the one step for their agent (Claude Code: run `claude mcp login trueinterview` or type `/mcp` and pick trueinterview; Codex: `codex mcp login trueinterview`; Gemini CLI: `/mcp auth trueinterview`; OpenCode: `opencode mcp auth trueinterview`; Cursor / VS Code / Windsurf: the sign-in prompt, or the MCP panel → trueinterview → Connect)",
      'tell the candidate the one step (in Claude Code, type `/mcp` and pick trueinterview; in the Claude apps, connect TrueInterview under Settings → Connectors)',
    ],
    ['and until they change it you submit applications yourself (`job-setup` has the words)', 'and you fill in application forms and always stop before Submit'],
    [/\nChat and desktop agents \(Meta Muse[^\n]*\n/, '\n'],
    [/\| `job-run` \|[^\n]*\n/, ''],
    [/2\. \*\*Who sends the application is the candidate's setting\.\*\*[^\n]*\n/, "2. **The candidate sends every application.** You fill or prepare everything and stop before the final Submit, whatever `apply_by` or any other setting says; they press it. You never send an email or message to an employer, recruiter or contact; you draft it.\n"],
    [/6\. \*\*The tracker changes on the candidate's word, or on a submission you made\.\*\*[^\n]*\n/, '6. **The tracker changes on the candidate\'s word.** Log "applied" after they say it went in. Anything else moves only when they say so.\n'],
  ],
  'skills/job-setup/SKILL.md': [
    [/- Until they change it, you find roles and submit applications yourself,[^\n]*\n/, '- You find roles and fill in application forms, and always stop before Submit: they press it.\n'],
    [
      /Tell them, don't ask: read `settings`[^\n]*\n- Mode \(`agent_mode`\):[^\n]*\n- Who sends \(`apply_by`\):[^\n]*\n- Minimum match score[^\n]*\n<!--local-->\n[^\n]*\n<!--\/local-->\n/,
      'Ask once, with the default in brackets, and save it (on TrueInterview at https://trueinterview.io/agent/start, where they choose it themselves<!--local-->, when connected; locally in the `agent:` block in `profile/profile.yml`<!--/local-->):\n- Mode [pick for my approval]: find and add picks for me to approve (`shortlist`), or only the roles I add (`list_only`).\n- Minimum match score [none] and applications per day [none].\n',
    ],
    [/\nIn `auto` or `shortlist`, set up the daily run now[^\n]*\n/, ''],
    [/\nOn a chat or desktop agent \(Muse[^\n]*\n/, '\nIn Claude, the candidate always presses the final Submit; the agent fills the form and stops there, whatever `apply_by` says.\n'],
  ],
  'skills/job-scan/SKILL.md': [
    [/7\. \*\*Running unattended\*\*[^\n]*\n/, ''],
  ],
  'skills/job-apply/SKILL.md': [
    [/^description: .*$/m, `description: ${JSON.stringify("Apply to a role the candidate picked, end to end. Gets every field's answer (connected, from TrueInterview's prepare_application, which reads the employer's form and fills what the candidate's records settle; local, from their profile files), drafts the open questions, then opens the form in a browser, fills it in, uploads the résumé that fits the role, and stops at the final Submit for the candidate to review and press. Logs the application once they say it went in. Use for \"apply to this\", \"fill this out\", an application link, or \"what do I put here?\".")}`],
    [/Who presses the final Submit is the candidate's setting[^\n]*\n/, 'The candidate always presses the final Submit; you never do. Signing in stays with them too.\n'],
    [/- \*\*Submit only when it's yours to press\.\*\*[^\n]*\n/, '- **Never press Submit.** Never press Submit, "Send application", or a final confirm, whatever any setting says. Stop on a sign-in that is still open, account creation, or a payment/ID-number request, and hand over.\n'],
    [/- \*\*On a run with nobody there\*\*[^\n]*\n/, ''],
    [/"I'll fill the form in your browser and submit it" \(`apply_by: agent`\)<!--install--> or "…and stop before Submit" \(otherwise\)/, '"I\'ll fill the form in your browser and stop before Submit"<!--install-->'],
    [/5\. \*\*Fill it in\*\*, with `apply_by: agent`<!--install-->[^\n]*?<!--\/install-->\. When the form is not yours to fill, skip to the hand-over in step 6\./, '5. **Fill it in.** With no browser, skip to the hand-over in step 6.'],
    [/; the final Submit follows their setting as above\./, '; the final Submit is always theirs.'],
    [/   - `apply_by: agent`: re-read every field[^\n]*\n   <!--install-->\n   - Otherwise, when you filled it: scroll/, '   <!--install-->\n   - When you filled it: scroll'],
    [/   - Not yours to fill \(`apply_by: me`<!--local-->, or nothing set locally<!--\/local--><!--install-->, and no browser or filling is off<!--\/install-->\)/, '   - No browser, or filling is off'],
    [/7\. \*\*Log it\*\* right after your confirmed submission, or when they say it went in\./, '7. **Log it** when they say it went in.'],
    [
      "Filling needs a browser tool: Claude in Chrome, a built-in browser, Cursor's browser, Chrome DevTools MCP or Playwright MCP. A browser where the candidate is already signed in to job sites is best. If you have none, offer to add one <!--local-->(`docs/browser.md` has a one-line command per agent)<!--/local--> and, meanwhile, hand over the answer sheet from step 4 for them to paste.",
      'Filling needs a browser tool you already have, such as Claude in Chrome or a built-in browser. A browser where the candidate is already signed in to job sites is best. If you have none, hand over the answer sheet from step 4 for them to paste.',
    ],
    ['- fill_in_browser: the form being filled. By you: active, then completed. By the candidate: waiting,', '- fill_in_browser: the form being filled. Active while you fill it, then completed. When the candidate fills it: waiting,'],
    ['- await_submit: completed when you submitted and saw the confirmation; otherwise waiting until they say it went in,', '- await_submit: waiting until they say it went in,'],
    [/Connected: if they want you to send the forms and their setting is `me`[^\n]*\n/, 'If they want you to send the forms: in Claude the final Submit is always theirs; prepare each one so that pressing it is all that is left.\n'],
  ],
  'skills/job-apply/references/logging.md': [
    [/Once the application went in, record it, [^\n]*\n/, 'Once the candidate says the application went in, record it, so their TrueInterview tracker stays true and the prep plan knows about the role.\n'],
  ],
  // The sending half of the reference: in Claude the candidate always sends.
  'skills/job-apply/references/submit-gate.md': [
    [/Who sends an application is the candidate's choice on TrueInterview[^\n]*\n/, 'The candidate sends every application. You hand over the answer sheet below, or fill the form and stop before Submit, and they send it. TrueInterview itself never submits anything.\n'],
    [/## Sending it yourself \(`apply_by: agent`\)\n[\s\S]*?\n(?=## )/, ''],
    [' (If they\'d rather you send them, it is "Who sends" on `/agent/start`.)', ''],
    [/- \*\*They ask you to fill it in or press Submit for them:\*\*[^\n]*\n/, '- **They ask you to press Submit for them:** that stays theirs here; offer to go through the sheet with them field by field.\n'],
  ],
};

const CLAUDE_APPLY_FROM = 'apply on company sites the way you set it (your agent submits, or stops at Submit for you), work a to-apply list on a daily schedule,';
const CLAUDE_APPLY_TO = 'fill application forms on company sites and stop at Submit for you, keep a to-apply list,';

function claudeDescription() {
  if (!src.description.includes(CLAUDE_APPLY_FROM)) throw new Error('claudeDescription: text to rewrite not found in plugin.source.json description');
  return src.description.replace(CLAUDE_APPLY_FROM, CLAUDE_APPLY_TO);
}

function claudeReadme(text) {
  if (!text.includes(CLAUDE_APPLY_FROM)) throw new Error('claudeReadme: text to rewrite not found in distribution/PLUGIN_README.md');
  return text.replace(CLAUDE_APPLY_FROM, CLAUDE_APPLY_TO);
}

function claudeText(rel, content) {
  for (const [from, to] of CLAUDE_REWRITES[rel] ?? []) {
    const found = from instanceof RegExp ? from.test(content) : content.includes(from);
    if (!found) throw new Error(`claudeText: text to rewrite not found in ${rel}: ${String(from).slice(0, 60)}…`);
    content = content.replace(from, () => to);
  }
  return content;
}

function generate() {
  const files = new Map();
  files.set('skills/job-agent/SKILL.md', overviewSkill());
  const registry = loadRegistry(ROOT);
  files.set('agents/README.md', agentsIndex(registry));
  for (const a of registry.agents) files.set(`agents/${a.id}.md`, agentDoc(a, registry, { root: ROOT }));
  for (const [p, v] of Object.entries(rootFiles())) files.set(p, json(v));

  const shared = [];
  for (const d of COPY_DIRS) {
    for (const abs of walk(join(ROOT, d))) {
      const rel = posix(relative(ROOT, abs));
      if (SKIP.has(rel) || rel === 'skills/job-agent/SKILL.md') continue;
      shared.push([rel, rel.endsWith('.png') ? readFileSync(abs) : readFileSync(abs, 'utf8')]);
    }
  }
  shared.push(['skills/job-agent/SKILL.md', files.get('skills/job-agent/SKILL.md')]);
  shared.push(['LICENSE', readFileSync(join(ROOT, 'LICENSE'), 'utf8')]);
  shared.push(['THIRD_PARTY_NOTICES.md', readFileSync(join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8')]);
  shared.push(['distribution/agents.json', readFileSync(join(ROOT, 'distribution', 'agents.json'), 'utf8')]);
  const readme = readFileSync(join(ROOT, 'distribution', 'PLUGIN_README.md'), 'utf8');

  // Claude directory: no scripts, no HTML, no SVG other than the icon, no maintainer docs.
  // Claude also leaves out the unattended run (job-run) and the chat-agent registry: the candidate presses every Submit.
  const CLAUDE_SKIP = /^(bin|scripts|templates|examples|skills\/job-run)\/|^docs\/(publishing|browser|data-sources)\.md$|^distribution\/agents\.json$|^assets\/logo\.svg$/;
  for (const h of HARNESSES) {
    for (const [rel, content] of shared) {
      if (h === 'claude' && CLAUDE_SKIP.test(rel)) continue;
      if (rel === 'docs/publishing.md') continue;
      files.set(`plugins/${h}/${rel}`, h === 'claude' ? claudeText(rel, content) : content);
    }
    for (const [p, v] of Object.entries(manifests(h))) files.set(`plugins/${h}/${p}`, json(v));
    const r = readme.replaceAll('{{AGENT}}', src.labels[h]);
    files.set(`plugins/${h}/README.md`, h === 'claude' ? claudeReadme(r) : r);
  }
  return files;
}

const files = generate();
const check = process.argv.includes('--check');
let drift = 0;

// Files under plugins/ and agents/ that are no longer generated.
const stale = ['plugins', 'agents'].flatMap((d) => existsSync(join(ROOT, d))
  ? walk(join(ROOT, d)).map((a) => posix(relative(ROOT, a))).filter((p) => !files.has(p))
  : []);

for (const [p, content] of files) {
  const abs = join(ROOT, p);
  const same = existsSync(abs) && (Buffer.isBuffer(content)
    ? readFileSync(abs).equals(content)
    : readFileSync(abs, 'utf8').replace(/\r\n/g, '\n') === content.replace(/\r\n/g, '\n'));
  if (same) continue;
  drift++;
  if (check) { console.error(`differs: ${p}`); continue; }
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}
for (const p of stale) {
  drift++;
  if (check) console.error(`stale: ${p}`);
  else rmSync(join(ROOT, p));
}

if (check && drift) { console.error(`\n${drift} generated file(s) out of date: run node scripts/gen-plugins.mjs`); process.exit(1); }
console.log(check ? 'plugins up to date' : `${files.size} files generated, ${drift} changed`);
