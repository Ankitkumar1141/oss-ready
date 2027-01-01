#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { checkEligibility, formatMarkdownReport } from '../src/checker.js';

function parseArgs(argv) {
  const opts = { username: '', json: false, markdown: false, token: process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '' };
  opts.excludeOwners = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--markdown' || arg === '--md') opts.markdown = true;
    else if (arg === '--fail-under') {
      const value = argv[++i];
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
        throw new Error('--fail-under requires a non-negative integer');
      }
      opts.failUnder = Number(value);
    } else if (arg === '--exclude-org') {
      const value = argv[++i];
      const owners = value?.split(',').map((name) => name.trim());
      if (!owners || owners.some((name) => !name || name.startsWith('-'))) {
        throw new Error('--exclude-org requires an owner name');
      }
      opts.excludeOwners.push(...owners);
    } else if (arg === '--token' && argv[i + 1]) {
      opts.token = argv[i + 1];
      i += 1;
    } else if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (!arg.startsWith('-') && !opts.username) {
      opts.username = arg;
    }
  }
  return opts;
}

function tryGhToken() {
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function printText(report) {
  const mark = (s) => (s === 'pass' ? '[PASS]' : s === 'manual' ? '[CHECK]' : '[MISS]');
  console.log(`\noss-ready — Claude for Open Source check for @${report.user.login}`);
  console.log(`Profile: ${report.user.profileUrl}`);
  console.log(`Verdict: ${report.verdictLabel} — ${report.verdictSummary}\n`);

  console.log('Prerequisites:');
  for (const p of report.prerequisites) {
    console.log(`  ${p.pass ? '[PASS]' : '[MISS]'} ${p.label} — ${p.detail}`);
  }

  console.log('\nQualifying Tracks (need at least 1):');
  for (const t of report.tracks) {
    console.log(`  ${mark(t.status)} ${t.title}: ${t.value}`);
    console.log(`         ${t.details}`);
  }

  if (report.nextSteps.length > 0) {
    console.log('\nNext Steps:');
    for (const step of report.nextSteps) {
      console.log(`  - ${step}`);
    }
  }

  if (report.warnings.length > 0) {
    console.log('\nWarnings:');
    for (const w of report.warnings) console.log(`  ! ${w}`);
  }
  console.log('');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.username) {
    console.log(`Usage: oss-ready <github-username-or-url> [options]

Options:
  --exclude-org <owner>  Skip owners in the merged PR count (repeatable or comma-separated)
  --json         Output raw JSON report
  --markdown     Output shareable Markdown summary
  --fail-under <n>  Exit 1 if fewer than n external PRs merged in the last 12 months
  --token <tok>  Optional GitHub token (defaults to GH_TOKEN/GITHUB_TOKEN or \`gh auth token\`)
  -h, --help     Show this help message`);
    process.exit(opts.help ? 0 : 1);
  }

  const token = opts.token || tryGhToken();
  const report = await checkEligibility(opts.username, { token, excludeOwners: opts.excludeOwners });

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (opts.markdown) {
    console.log(formatMarkdownReport(report));
  } else {
    printText(report);
  }

  if (opts.failUnder !== undefined) {
    const count = report.pace.mergedLast12m;
    if (count === null) throw new Error('Merged external PR count unavailable for --fail-under');
    if (count < opts.failUnder) process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
