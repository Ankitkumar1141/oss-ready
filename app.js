import { checkEligibility, formatMarkdownBadge, formatMarkdownReport, normalizeUsername } from './src/checker.js?v=3.4';
import { EXAMPLE_SNAPSHOTS } from './src/examples.js?v=3.3';

const CACHE_PREFIX = 'oss-ready:v3:';
const CACHE_TTL_MS = 30 * 60 * 1000;

const form = document.getElementById('check-form');
const usernameInput = document.getElementById('username-input');
const tokenInput = document.getElementById('token-input');
const checkBtn = document.getElementById('check-btn');
const errorBox = document.getElementById('error-box');
const loadingBox = document.getElementById('loading-box');
const resultsEl = document.getElementById('results');
const warningsBox = document.getElementById('warnings-box');
const refreshBtn = document.getElementById('refresh-live-btn');

let latestReport = null;
const reportCache = new Map();

function readStoredReport(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.report || Date.now() - parsed.savedAt > CACHE_TTL_MS) {
      localStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }
    return parsed.report;
  } catch {
    return null;
  }
}

function storeReport(key, report) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ savedAt: Date.now(), report }));
  } catch {
    // Ignore storage quota errors in private browsing.
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderReport(report) {
  latestReport = report;
  const avatar = document.getElementById('avatar');
  avatar.src = report.user.avatarUrl || '';
  avatar.alt = `${report.user.login} avatar`;

  const link = document.getElementById('profile-link');
  link.href = report.user.profileUrl;
  link.textContent = report.user.name ? `${report.user.name} (@${report.user.login})` : `@${report.user.login}`;

  const pill = document.getElementById('verdict-pill');
  pill.className = `verdict verdict-${report.verdict}`;
  pill.textContent = report.verdictLabel;

  document.getElementById('verdict-summary').textContent = report.verdictSummary;
  document.getElementById('profile-stats').textContent =
    `${report.user.ownReposCount} owned repos · ${report.user.totalStars.toLocaleString()} stars · ${report.user.followers.toLocaleString()} followers · ${report.passingCount}/5 tracks met`;

  if (report.warnings.length > 0 || report._source === 'snapshot') {
    const notes = [...report.warnings];
    if (report._source === 'snapshot') {
      const date = String(report.checkedAt || '').slice(0, 10);
      notes.unshift(`Showing cached example snapshot (${date}) so demos work instantaneously without using your GitHub API quota.`);
    }
    warningsBox.textContent = notes.join(' ');
    warningsBox.hidden = false;
  } else {
    warningsBox.hidden = true;
  }
  if (refreshBtn) {
    refreshBtn.hidden = report._source !== 'snapshot' && report._source !== 'cache';
  }

  // Hairline KPI strip
  const paceGrid = document.getElementById('pace-grid');
  paceGrid.replaceChildren();
  const likelyPerksCount = report.ossPerks.filter((p) => p.status === 'likely').length;
  const activeDone = report.tracks.find((t) => t.id === 'active')?.status === 'pass';
  const kpis = [
    {
      label: 'Merged PR velocity',
      value: `${report.pace.prsPerWeek} / wk`,
      detail: `${report.pace.mergedLast90d} in 90d · ${report.pace.mergedLast12m ?? 0} in 12 mo`,
    },
    {
      label: 'Projected 100 PRs',
      value: activeDone ? 'Reached' : report.pace.projectedDate || 'None yet',
      detail: activeDone
        ? 'Active Contributors threshold met'
        : report.pace.projectedDaysTo100
          ? `~${report.pace.projectedDaysTo100} days at current pace`
          : 'No merged external PRs in last 12 mo',
    },
    {
      label: 'Other OSS perks',
      value: `${likelyPerksCount} of ${report.ossPerks.length}`,
      detail: report.closestTrack
        ? `Closest track: ${report.closestTrack.title} (${report.closestTrack.pct}%)`
        : 'Based on public signals',
    },
  ];
  for (const k of kpis) {
    const cell = el('div', 'kpi-cell');
    cell.append(el('span', 'kpi-label', k.label), el('div', 'kpi-value', k.value), el('p', 'kpi-detail', k.detail));
    paceGrid.append(cell);
  }

  // Qualifying tracks ledger
  const tracksGrid = document.getElementById('tracks-grid');
  tracksGrid.replaceChildren();
  for (const t of report.tracks) {
    const row = el('div', 'ledger-row');

    const info = el('div');
    info.append(el('div', 'track-title', t.title), el('p', 'track-target', t.target));

    const resultCol = el('div');
    resultCol.append(el('div', 'track-value', t.value), el('p', 'track-details', t.details));

    const barCol = el('div', 'ledger-bar-col');
    if (t.status !== 'manual' && t.goal > 0) {
      const pct = Math.min(100, Math.round((t.current / t.goal) * 100));
      const wrap = el('div', 'bar-track');
      const fill = el('div', `bar-fill${t.status === 'pass' ? ' pass' : ''}`);
      fill.style.width = `${pct}%`;
      wrap.append(fill);
      barCol.append(wrap);
    } else {
      barCol.append(el('span', 'muted mono', 'manual'));
    }

    const statusLabel = t.status === 'pass' ? 'Met' : t.status === 'manual' ? 'Verify' : 'Not met';
    const statusEl = el('span', `status-text status-${t.status}`, statusLabel);

    row.append(info, resultCol, barCol, statusEl);
    tracksGrid.append(row);
  }

  // Recent merged external PRs
  const recentPrsSection = document.getElementById('recent-prs-section');
  const recentPrsList = document.getElementById('recent-prs-list');
  recentPrsList.replaceChildren();
  if (report.recentMergedPrs.length > 0) {
    for (const pr of report.recentMergedPrs) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = pr.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = pr.title;
      li.append(a, el('span', 'pr-meta', `${pr.repo}${pr.closedAt ? ` · ${pr.closedAt}` : ''}`));
      recentPrsList.append(li);
    }
    recentPrsSection.hidden = false;
  } else {
    recentPrsSection.hidden = true;
  }

  // Baseline prerequisites
  const prereqsGrid = document.getElementById('prereqs-grid');
  prereqsGrid.replaceChildren();
  for (const p of report.prerequisites) {
    const cell = el('div', 'prereq-cell');
    const top = el('div', 'prereq-top');
    top.append(el('span', '', p.label));
    top.append(el('span', `status-text ${p.pass ? 'status-pass' : 'status-fail'}`, p.pass ? 'Pass' : 'Miss'));
    cell.append(top, el('p', 'prereq-detail', p.detail));
    prereqsGrid.append(cell);
  }

  // Other OSS perks
  const perksGrid = document.getElementById('perks-grid');
  perksGrid.replaceChildren();
  for (const perk of report.ossPerks) {
    const cell = el('div', 'perk-cell');
    const head = el('div', 'perk-head');
    head.append(el('span', 'perk-name', perk.name));
    head.append(
      el('span', `status-text ${perk.status === 'likely' ? 'status-pass' : 'status-manual'}`, perk.status === 'likely' ? 'Likely' : 'Check'),
    );
    const applyLink = el('a', 'perk-link', 'Details');
    applyLink.href = perk.url;
    applyLink.target = '_blank';
    applyLink.rel = 'noopener noreferrer';
    cell.append(head, el('p', 'perk-benefit', perk.benefit), el('p', 'perk-note', perk.note), applyLink);
    perksGrid.append(cell);
  }

  // Next steps
  const stepsSection = document.getElementById('next-steps-section');
  const stepsList = document.getElementById('next-steps-list');
  stepsList.replaceChildren();
  if (report.nextSteps.length > 0) {
    for (const s of report.nextSteps) {
      stepsList.append(el('li', '', s));
    }
    stepsSection.hidden = false;
  } else {
    stepsSection.hidden = true;
  }

  resultsEl.hidden = false;
}

function downloadShareCard(report) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');

  // Warm paper editorial card matching the app palette
  ctx.fillStyle = '#f6f6f3';
  ctx.fillRect(0, 0, 1200, 630);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(48, 48, 1104, 534);
  ctx.strokeStyle = 'rgba(20, 20, 19, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, 1104, 534);

  ctx.fillStyle = '#75756e';
  ctx.font = '500 20px ui-monospace, monospace';
  ctx.fillText('oss-ready · Claude for Open Source report', 88, 108);

  ctx.fillStyle = '#141413';
  ctx.font = '600 48px system-ui, -apple-system, sans-serif';
  ctx.fillText(`@${report.user.login}`, 88, 174);

  const likelyPerks = report.ossPerks.filter((p) => p.status === 'likely').length;
  const badgeColor = report.verdict === 'likely' ? '#1c6b48' : report.verdict === 'close' ? '#8a5a00' : '#8f2d2d';
  ctx.fillStyle = badgeColor;
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${report.verdictLabel}  ·  ${report.passingCount}/5 tracks  ·  ${likelyPerks} of ${report.ossPerks.length} perks  ·  ${report.pace.prsPerWeek} PRs/wk`,
    88,
    220,
  );

  ctx.strokeStyle = 'rgba(20, 20, 19, 0.1)';
  ctx.beginPath();
  ctx.moveTo(88, 250);
  ctx.lineTo(1112, 250);
  ctx.stroke();

  let y = 304;
  for (const t of report.tracks) {
    const color = t.status === 'pass' ? '#1c6b48' : t.status === 'manual' ? '#2d558a' : '#8f2d2d';
    const label = t.status === 'pass' ? 'Met' : t.status === 'manual' ? 'Verify' : 'Not met';

    ctx.fillStyle = '#141413';
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(t.title, 88, y);

    ctx.fillStyle = '#52524d';
    ctx.font = '19px ui-monospace, monospace';
    ctx.fillText(t.value.slice(0, 38), 430, y);

    if (t.status !== 'manual' && t.goal > 0) {
      const pct = Math.min(1, t.current / t.goal);
      ctx.fillStyle = '#efefe9';
      ctx.fillRect(880, y - 11, 130, 6);
      ctx.fillStyle = t.status === 'pass' ? '#1c6b48' : '#141413';
      ctx.fillRect(880, y - 11, Math.max(pct > 0 ? 4 : 0, Math.round(130 * pct)), 6);
    }

    ctx.fillStyle = color;
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(label, 1032, y);

    y += 50;
  }

  ctx.fillStyle = '#75756e';
  ctx.font = '18px ui-monospace, monospace';
  ctx.fillText('greatjack12.github.io/oss-ready', 88, 550);

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `oss-ready-${report.user.login}.png`;
  document.body.append(a);
  a.click();
  a.remove();
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy when clipboard API is blocked.
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.append(ta);
  ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  return ok;
}

async function runCheck(username, { forceLive = false } = {}) {
  errorBox.hidden = true;
  resultsEl.hidden = true;
  loadingBox.hidden = false;
  checkBtn.disabled = true;

  try {
    const normalized = normalizeUsername(username);
    const lower = normalized.toLowerCase();
    const hasToken = Boolean(tokenInput.value.trim());
    const cacheKey = `${lower}:${hasToken}`;
    let report = null;

    if (!forceLive) {
      const mem = reportCache.get(cacheKey);
      if (mem) {
        report = { ...mem, _source: 'cache' };
      } else if (!hasToken && EXAMPLE_SNAPSHOTS[lower]) {
        report = { ...EXAMPLE_SNAPSHOTS[lower], _source: 'snapshot' };
      } else if (!hasToken) {
        const stored = readStoredReport(lower);
        if (stored) {
          report = { ...stored, _source: 'cache' };
          reportCache.set(cacheKey, stored);
        }
      }
    }

    if (!report) {
      report = await checkEligibility(normalized, { token: tokenInput.value });
      if (report.warnings.length === 0) {
        reportCache.set(cacheKey, report);
        if (!hasToken) storeReport(lower, report);
      }
    }

    renderReport(report);
    const url = new URL(window.location.href);
    url.searchParams.set('user', report.user.login);
    window.history.replaceState({}, '', url);
  } catch (err) {
    errorBox.textContent = err.message || 'Could not check eligibility.';
    errorBox.hidden = false;
  } finally {
    loadingBox.hidden = true;
    checkBtn.disabled = false;
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  runCheck(usernameInput.value);
});

if (refreshBtn) {
  refreshBtn.addEventListener('click', () => {
    if (latestReport) runCheck(latestReport.user.login, { forceLive: true });
  });
}

const examplesRow = document.querySelector('.examples-row');
if (examplesRow) {
  examplesRow.addEventListener('click', (e) => {
    const chip = e.target.closest?.('.example-chip');
    if (!chip) return;
    const user = chip.dataset.user || '';
    usernameInput.value = user;
    runCheck(user);
  });
}

document.getElementById('copy-md-btn').addEventListener('click', async (e) => {
  if (!latestReport) return;
  const btn = e.currentTarget;
  const ok = await copyText(formatMarkdownReport(latestReport));
  btn.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => {
    btn.textContent = 'Copy Markdown';
  }, 1500);
});

document.getElementById('copy-badge-btn').addEventListener('click', async (e) => {
  if (!latestReport) return;
  const btn = e.currentTarget;
  const ok = await copyText(formatMarkdownBadge(latestReport, window.location.href));
  btn.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => {
    btn.textContent = 'Copy badge';
  }, 1500);
});

document.getElementById('copy-link-btn').addEventListener('click', async (e) => {
  if (!latestReport) return;
  const btn = e.currentTarget;
  const url = new URL(window.location.href);
  url.searchParams.set('user', latestReport.user.login);
  const ok = await copyText(url.toString());
  btn.textContent = ok ? 'Link copied' : 'Copy failed';
  setTimeout(() => {
    btn.textContent = 'Copy link';
  }, 1500);
});

document.getElementById('download-card-btn').addEventListener('click', (e) => {
  if (!latestReport) return;
  const btn = e.currentTarget;
  try {
    downloadShareCard(latestReport);
    btn.textContent = 'Saved';
    setTimeout(() => {
      btn.textContent = 'Save PNG card';
    }, 1500);
  } catch (err) {
    errorBox.textContent = `Could not generate share card: ${err.message}`;
    errorBox.hidden = false;
  }
});

const initialUser = new URLSearchParams(window.location.search).get('user');
if (initialUser) {
  usernameInput.value = initialUser;
  runCheck(initialUser);
}
