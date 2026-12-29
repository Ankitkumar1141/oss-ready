import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { checkEligibility, formatMarkdownReport, normalizeUsername } from '../src/checker.js';

function runCli(args, count = 3) {
  return spawnSync(process.execPath, ['--input-type=module', '-', 'octocat', '--json', ...args], {
    cwd: new URL('../', import.meta.url),
    encoding: 'utf8',
    input: `
      process.env.GH_TOKEN = 'offline';
      globalThis.fetch = async (url) => {
        if (url.endsWith('/users/octocat')) return Response.json({ login: 'octocat' });
        if (url.includes('/search/issues')) {
          const total = ${JSON.stringify(count)};
          if (total === null) return new Response(null, { status: 503 });
          return Response.json({ total_count: total, items: [] });
        }
        return Response.json([]);
      };
      await import('./bin/oss-ready.mjs');
    `,
  });
}

test('--fail-under keeps the report and fails only below the requested count', () => {
  for (const [limit, expected] of [['0', 0], ['2', 0], ['3', 0], ['4', 1]]) {
    const result = runCli(['--fail-under', limit]);
    assert.equal(result.status, expected, result.stderr);
    assert.equal(JSON.parse(result.stdout).pace.mergedLast12m, 3);
  }
});

test('an unavailable PR count fails only when --fail-under is requested', () => {
  assert.equal(runCli([], null).status, 0);
  const result = runCli(['--fail-under', '0'], null);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /count unavailable/);
  assert.equal(JSON.parse(result.stdout).pace.mergedLast12m, null);
});

test('--fail-under rejects missing or invalid thresholds', () => {
  for (const args of [[], ['-1'], ['1.5'], ['3prs'], ['9007199254740992']]) {
    const result = runCli(['--fail-under', ...args]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--fail-under.*non-negative integer/);
  }
});

function makeResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (k) => headers[k.toLowerCase()] ?? null,
    },
    json: async () => body,
  };
}

function makeMockFetch(routes) {
  return async (url) => {
    for (const [pattern, res] of routes) {
      if (typeof pattern === 'string' ? url.includes(pattern) : pattern.test(url)) {
        return typeof res === 'function' ? res(url) : res;
      }
    }
    return makeResponse(404, {});
  };
}

test('normalizeUsername accepts plain handles, @handles, and GitHub URLs', () => {
  assert.equal(normalizeUsername('GreatJack12'), 'GreatJack12');
  assert.equal(normalizeUsername('@octocat'), 'octocat');
  assert.equal(normalizeUsername('https://github.com/torvalds/linux'), 'torvalds');
  assert.throws(() => normalizeUsername('bad user name!'));
});

test('flags a newer profile with zero qualifying tracks as not_yet', async () => {
  const fetchImpl = makeMockFetch([
    [
      'api.github.com/users/newdev?',
      makeResponse(404, {}),
    ],
    [
      /api\.github\.com\/users\/newdev$/,
      makeResponse(200, {
        login: 'newdev',
        name: null,
        bio: null,
        avatar_url: 'https://example.test/a.png',
        html_url: 'https://github.com/newdev',
        created_at: '2023-01-01T00:00:00Z',
        followers: 1,
        public_repos: 1,
      }),
    ],
    [
      '/users/newdev/repos',
      makeResponse(200, [
        {
          full_name: 'newdev/hello',
          fork: false,
          stargazers_count: 0,
          forks_count: 0,
          pushed_at: '2026-12-20T00:00:00Z',
          license: null,
        },
      ]),
    ],
    ['/users/newdev/orgs', makeResponse(200, [])],
    ['/users/newdev/events/public', makeResponse(200, [])],
    ['/search/issues', makeResponse(200, { total_count: 0, items: [] })],
    ['registry.npmjs.org', makeResponse(200, { total: 0, objects: [] })],
    ['crates.io', makeResponse(404, {})],
    ['rubygems.org', makeResponse(404, {})],
  ]);

  const report = await checkEligibility('newdev', {
    fetchImpl,
    now: new Date('2026-12-25T00:00:00Z'),
  });

  assert.equal(report.verdict, 'not_yet');
  assert.equal(report.passingCount, 0);
  assert.equal(report.prerequisites[0].pass, true);
  assert.equal(report.prerequisites[1].pass, true);
  assert.equal(report.prerequisites[2].pass, false);
  const md = formatMarkdownReport(report);
  assert.match(md, /@newdev/);
  assert.match(md, /Not Ready Yet/);
});

test('marks Active Contributor track as likely eligible at 100+ merged PRs', async () => {
  const items = Array.from({ length: 100 }, (_, i) => ({
    repository_url: `https://api.github.com/repos/org/repo-${i % 3}`,
    user: { login: 'powerdev' },
  }));
  const fetchImpl = makeMockFetch([
    [
      /api\.github\.com\/users\/powerdev$/,
      makeResponse(200, {
        login: 'powerdev',
        name: 'Power Dev',
        bio: 'OSS',
        avatar_url: 'https://example.test/p.png',
        html_url: 'https://github.com/powerdev',
        created_at: '2020-01-01T00:00:00Z',
        followers: 50,
        public_repos: 10,
      }),
    ],
    [
      '/users/powerdev/repos',
      makeResponse(200, [
        {
          full_name: 'powerdev/tool',
          fork: false,
          stargazers_count: 10,
          forks_count: 2,
          pushed_at: '2026-12-20T00:00:00Z',
          license: { spdx_id: 'MIT' },
        },
      ]),
    ],
    ['/users/powerdev/orgs', makeResponse(200, [])],
    ['/users/powerdev/events/public', makeResponse(200, [])],
    [
      /search\/issues.*author%3Apowerdev/,
      makeResponse(200, { total_count: 108, items }),
    ],
    ['/search/issues', makeResponse(200, { total_count: 0, items: [] })],
    ['registry.npmjs.org', makeResponse(200, { total: 0, objects: [] })],
    ['crates.io', makeResponse(404, {})],
    ['rubygems.org', makeResponse(404, {})],
  ]);

  const report = await checkEligibility('powerdev', {
    fetchImpl,
    now: new Date('2026-12-25T00:00:00Z'),
  });

  assert.equal(report.verdict, 'likely');
  assert.equal(report.passingCount, 1);
  assert.equal(report.tracks.find((t) => t.id === 'active').status, 'pass');
});

test('marks Maintainers track pass at 200k+ npm monthly downloads', async () => {
  const fetchImpl = makeMockFetch([
    [
      /api\.github\.com\/users\/pkgdev$/,
      makeResponse(200, {
        login: 'pkgdev',
        name: 'Pkg Dev',
        bio: 'Maintainer',
        avatar_url: 'https://example.test/m.png',
        html_url: 'https://github.com/pkgdev',
        created_at: '2019-01-01T00:00:00Z',
        followers: 100,
        public_repos: 5,
      }),
    ],
    [
      '/users/pkgdev/repos',
      makeResponse(200, [
        {
          full_name: 'pkgdev/tiny-util',
          fork: false,
          stargazers_count: 50,
          forks_count: 5,
          pushed_at: '2026-12-01T00:00:00Z',
          license: { spdx_id: 'MIT' },
        },
      ]),
    ],
    ['/users/pkgdev/orgs', makeResponse(200, [{ login: 'nodejs' }])],
    ['/users/pkgdev/events/public', makeResponse(200, [])],
    ['/search/issues', makeResponse(200, { total_count: 0, items: [] })],
    [
      'registry.npmjs.org',
      makeResponse(200, { total: 1, objects: [{ package: { name: 'tiny-util' } }] }),
    ],
    ['api.npmjs.org/downloads', makeResponse(200, { downloads: 250_000 })],
    ['crates.io', makeResponse(404, {})],
    ['rubygems.org', makeResponse(404, {})],
  ]);

  const report = await checkEligibility('pkgdev', {
    fetchImpl,
    now: new Date('2026-12-25T00:00:00Z'),
  });

  assert.equal(report.verdict, 'likely');
  assert.equal(report.tracks.find((t) => t.id === 'maintainers').status, 'pass');
  assert.equal(report.tracks.find((t) => t.id === 'core').status, 'pass');
  assert.equal(report.passingCount, 2);
});

test('handles GitHub API rate limiting with a clear error', async () => {
  const fetchImpl = makeMockFetch([
    [
      /api\.github\.com\/users\/ratelimited$/,
      makeResponse(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' }),
    ],
  ]);

  await assert.rejects(
    () => checkEligibility('ratelimited', { fetchImpl }),
    (err) => err.rateLimited === true && /rate limit/i.test(err.message),
  );
});

test('computes PR pace, projection, recent PR wins, closest track, and OSS perks', async () => {
  const items = Array.from({ length: 18 }, (_, i) => ({
    repository_url: `https://api.github.com/repos/cool/repo-${i % 2}`,
    title: `Fix bug #${i + 1}`,
    html_url: `https://github.com/cool/repo-${i % 2}/pull/${i + 1}`,
    closed_at: '2026-12-10T00:00:00Z',
    user: { login: 'risingdev' },
  }));
  const fetchImpl = makeMockFetch([
    [
      /api\.github\.com\/users\/risingdev$/,
      makeResponse(200, {
        login: 'risingdev',
        name: 'Rising Dev',
        bio: 'Builder',
        avatar_url: 'https://example.test/r.png',
        html_url: 'https://github.com/risingdev',
        created_at: '2022-01-01T00:00:00Z',
        followers: 12,
        public_repos: 4,
      }),
    ],
    [
      '/users/risingdev/repos',
      makeResponse(200, [
        {
          full_name: 'risingdev/app',
          fork: false,
          stargazers_count: 35,
          forks_count: 4,
          created_at: '2025-01-01T00:00:00Z',
          pushed_at: '2026-12-20T00:00:00Z',
          license: { spdx_id: 'MIT' },
        },
      ]),
    ],
    ['/users/risingdev/orgs', makeResponse(200, [])],
    ['/users/risingdev/events/public', makeResponse(200, [])],
    [
      /search\/issues.*author%3Arisingdev/,
      makeResponse(200, { total_count: 18, items }),
    ],
    ['/search/issues', makeResponse(200, { total_count: 0, items: [] })],
    ['registry.npmjs.org', makeResponse(200, { total: 0, objects: [] })],
    ['crates.io', makeResponse(404, {})],
    ['rubygems.org', makeResponse(404, {})],
  ]);

  const report = await checkEligibility('risingdev', {
    fetchImpl,
    now: new Date('2026-12-25T00:00:00Z'),
  });

  assert.equal(report.pace.mergedLast90d, 18);
  assert.ok(report.pace.prsPerWeek > 1);
  assert.ok(report.pace.projectedDaysTo100 > 0);
  assert.ok(report.pace.projectedDate);
  assert.equal(report.recentMergedPrs.length, 5);
  assert.equal(report.closestTrack.id, 'active');
  assert.equal(report.closestTrack.pct, 18);
  assert.equal(report.ossPerks.length, 6);
  assert.equal(report.ossPerks.find((p) => p.name === '1Password for Open Source').status, 'likely');
  assert.equal(report.ossPerks.find((p) => p.name === 'Vercel Open Source').status, 'likely');
});
