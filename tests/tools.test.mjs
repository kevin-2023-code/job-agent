import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The TrueInterview MCP tools the skills may name (server 1.31). A skill that names a tool
// the server does not list sends a connected agent after something that is not there:
// `recommend_jobs`, `screen_jobs`, `import_resume`, `update_application`,
// `get_my_conversation` and `generate_application_documents` were folded into
// `search_jobs`, `get_job`, `update_resume`, `track_application`, `list_my_conversations`
// and the two writing tools. When the server adds or renames a tool, change this list
// and the skills together.
const TOOLS = new Set([
  'claim_setup_handoff', 'delete_application', 'delete_context_note', 'draft_answers', 'find_contacts', 'get_account',
  'get_application_checklist', 'get_application_file', 'get_company_intel', 'get_job', 'get_my_progress', 'get_playbook',
  'get_prep_plan', 'get_question', 'get_resume', 'get_shortlist', 'get_trueinterview_resource',
  'list_applications', 'list_contacts', 'list_context_notes', 'list_my_conversations',
  'match_resume_to_job', 'pick_question', 'prepare_application', 'report_application',
  'report_mcp_issue', 'report_practice', 'report_setup_progress', 'run_code', 'save_context_note', 'search_jobs',
  'search_questions', 'search_site_content', 'skip_job', 'submit_code', 'tailor_resume',
  'track_application', 'update_application_answers', 'update_contact', 'update_job_search',
  'update_resume', 'update_shortlist', 'write_cover_letter',
]);

// A back-quoted name that starts like a tool call. Field names (`resume_used`, `apply_by`)
// start with other words and are not checked; the two below only look like calls.
const NOT_TOOLS = new Set(['list_only', 'track_set']);
const CALL = /`((?:claim|get|list|search|update|track|report|save|find|match|tailor|write|draft|prepare|skip|delete|pick|run|submit|recommend|screen|import|generate)_[a-z_]+)`/g;

// Node 18 has no import.meta.dirname.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sources = [
  'AGENTS.md',
  'docs/data-sources.md',
  ...readdirSync(join(root, 'skills'))
    .filter((name) => name !== 'job-agent')
    .flatMap((name) => {
      const references = join(root, 'skills', name, 'references');
      const extra = existsSync(references) ? readdirSync(references).map((file) => `skills/${name}/references/${file}`) : [];
      return [`skills/${name}/SKILL.md`, ...extra];
    }),
];

test('the skills name only tools the TrueInterview server lists', () => {
  const unknown = [];
  for (const file of sources) {
    for (const [, name] of readFileSync(join(root, file), 'utf8').matchAll(CALL)) {
      if (!TOOLS.has(name) && !NOT_TOOLS.has(name)) unknown.push(`${file}: ${name}`);
    }
  }
  assert.deepEqual(unknown, []);
});

// Who submits is the candidate's setting, and by default it is the agent: a text that waits for
// their word leaves what the agent sent off the tracker, and the next run applies to it again.
// The Claude plugin always stops before Submit, so there the candidate's word is the only one.
test('an application is logged by whoever sent it', () => {
  const logging = (dir) => readFileSync(join(root, dir, 'skills/job-apply/references/logging.md'), 'utf8').split('\n')[2];
  for (const dir of ['.', 'plugins/codex', 'plugins/copilot', 'plugins/cursor']) assert.match(logging(dir), /right after you submitted it and saw the confirmation, or when the candidate says they sent it/, dir);
  assert.match(logging('plugins/claude'), /^Once the candidate says the application went in/);
  const claude = readdirSync(join(root, 'plugins/claude/skills'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith('.md'));
  assert.ok(claude.length > 20);
  for (const f of claude) {
    const text = readFileSync(join(f.parentPath ?? f.path, f.name), 'utf8');
    assert.doesNotMatch(text, /you submitted it|after you pressed Submit|submit it yourself|press Submit yourself/, f.name);
  }
});
