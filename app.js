import { checkEligibility, formatMarkdownReport, normalizeUsername } from './src/checker.js?v=2.1';

const form = document.getElementById('check-form');
const usernameInput = document.getElementById('username-input');
const tokenInput = document.getElementById('token-input');
const checkBtn = document.getElementById('check-btn');
const errorBox = document.getElementById('error-box');
const loadingBox = document.getElementById('loading-box');
const resultsEl = document.getElementById('results');
const warningsBox = document.getElementById('warnings-box');

let latestReport = null;
const reportCache = new Map();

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
  pill.className = `pill pill-${report.verdict}`;
  pill.textContent = report.verdictLabel;

  document.getElementById('verdict-summary').textContent = report.verdictSummary;
  document.getElementById('profile-stats').textContent =
    `${report.user.ownReposCount} owned repos · ${report.user.totalStars.toLocaleString()}★ total · ${report.user.followers.toLocaleString()} followers · ${report.passingCount}/5 tracks met`;

  if (report.warnings.length > 0) {
    warningsBox.textContent = report.warnings.join(' ');
    warningsBox.hidden = false;
  } else {
    warningsBox.hidden = true;
  }

  const paceGrid = document.getElementById('pace-grid');
  paceGrid.replaceChildren();
  const likelyPerksCount = report.ossPerks.filter((p) => p.status === 'likely').length;
  const paceCards = [
    {
      label: 'PR Velocity',
      metric: `${report.pace.prsPerWeek}/wk`,
      detail: `${report.pace.mergedLast90d} merged in last 90d · ${report.pace.mergedLast12m ?? 0} in 12 mo`,
    },
    {
      label: 'Projected 100 PRs',
      metric:
        report.tracks.find((t) => t.id === 'active')?.status === 'pass'
          ? 'Already Hit!'
          : report.pace.projectedDate || 'Start contributing',
      detail:
        report.tracks.find((t) => t.id === 'active')?.status === 'pass'
          ? 'Active Contributors threshold reached'
          : report.pace.projectedDaysTo100
            ? `~${report.pace.projectedDaysTo100} days away at current pace`
            : 'No merged external PRs in last 12 mo yet',
    },
    {
      label: 'Free OSS Perks',
      metric: `${likelyPerksCount} / ${report.ossPerks.length}`,
      detail: report.closestTrack
        ? `Closest Claude track: ${report.closestTrack.title} (${report.closestTrack.pct}%)`
        : 'Scroll down to see all perks',
    },
  ];
  for (const c of paceCards) {
    const card = el('div', 'prereq-card');
    card.append(el('span', 'muted', c.label), el('div', 'pace-metric', c.metric), el('p', 'prereq-detail', c.detail));
    paceGrid.append(card);
  }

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

  const prereqsGrid = document.getElementById('prereqs-grid');
  prereqsGrid.replaceChildren();
  for (const p of report.prerequisites) {
    const card = el('div', 'prereq-card');
    const top = el('div', 'prereq-top');
    top.append(el('span', '', p.label));
    top.append(el('span', `status-tag ${p.pass ? 'status-pass' : 'status-fail'}`, p.pass ? 'Pass' : 'Miss'));
    card.append(top, el('p', 'prereq-detail', p.detail));
    prereqsGrid.append(card);
  }

  const tracksGrid = document.getElementById('tracks-grid');
  tracksGrid.replaceChildren();
  for (const t of report.tracks) {
    const card = el('div', 'track-card');
    const head = el('div', 'track-head');
    head.append(el('span', 'track-title', t.title));
    const statusLabel = t.status === 'pass' ? 'Met' : t.status === 'manual' ? 'Verify' : 'Not Yet';
    head.append(el('span', `status-tag status-${t.status}`, statusLabel));
    card.append(head);
    card.append(el('p', 'track-target', t.target));
    card.append(el('p', 'track-value', t.value));

    if (t.status !== 'manual' && t.goal > 0) {
      const pct = Math.min(100, Math.round((t.current / t.goal) * 100));
      const wrap = el('div', 'progress-wrap');
      const bar = el('div', `progress-bar${t.status === 'pass' ? ' pass' : ''}`);
      bar.style.width = `${pct}%`;
      wrap.append(bar);
      card.append(wrap);
    }

    card.append(el('p', 'track-details', t.details));
    tracksGrid.append(card);
  }

  const perksGrid = document.getElementById('perks-grid');
  perksGrid.replaceChildren();
  for (const perk of report.ossPerks) {
    const card = el('div', 'perk-card');
    const head = el('div', 'perk-head');
    head.append(el('span', 'perk-name', perk.name));
    head.append(
      el('span', `status-tag ${perk.status === 'likely' ? 'status-pass' : 'status-manual'}`, perk.status === 'likely' ? 'Likely' : 'Check'),
    );
    const applyLink = el('a', 'perk-link', 'Learn more →');
    applyLink.href = perk.url;
    applyLink.target = '_blank';
    applyLink.rel = 'noopener noreferrer';
    card.append(head, el('p', 'perk-benefit', perk.benefit), el('p', 'perk-note', perk.note), applyLink);
    perksGrid.append(card);
  }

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

  ctx.fillStyle = '#0c0f14';
  ctx.fillRect(0, 0, 1200, 630);

  ctx.strokeStyle = '#273043';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, 1144, 574);

  ctx.fillStyle = '#e07a5f';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('OSS-READY  ·  CLAUDE FOR OPEN SOURCE CHECK', 72, 96);

  ctx.fillStyle = '#eef1f6';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText(`@${report.user.login}`, 72, 175);

  const badgeColor = report.verdict === 'likely' ? '#2ecc71' : report.verdict === 'close' ? '#f5b942' : '#ef5b5b';
  const likelyPerks = report.ossPerks.filter((p) => p.status === 'likely').length;
  ctx.fillStyle = badgeColor;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(
    `${report.verdictLabel}  ·  ${report.passingCount}/5 tracks  ·  ${likelyPerks} perks  ·  ${report.pace.prsPerWeek} PRs/wk`,
    72,
    228,
  );

  let y = 296;
  for (const t of report.tracks) {
    const color = t.status === 'pass' ? '#2ecc71' : t.status === 'manual' ? '#6aa9ff' : '#ef5b5b';
    const label = t.status === 'pass' ? 'MET' : t.status === 'manual' ? 'VERIFY' : 'NOT YET';
    ctx.fillStyle = color;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(label, 72, y);

    ctx.fillStyle = '#eef1f6';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(t.title, 185, y);

    ctx.fillStyle = '#98a2b3';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(t.value.slice(0, 46), 540, y);

    if (t.status !== 'manual' && t.goal > 0) {
      const pct = Math.min(1, t.current / t.goal);
      ctx.fillStyle = '#1b2230';
      ctx.fillRect(965, y - 14, 160, 12);
      ctx.fillStyle = t.status === 'pass' ? '#2ecc71' : '#e07a5f';
      ctx.fillRect(965, y - 14, Math.max(pct > 0 ? 6 : 0, Math.round(160 * pct)), 12);
    }
    y += 50;
  }

  ctx.fillStyle = '#98a2b3';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('greatjack12.github.io/oss-ready  ·  Public signals only', 72, 572);

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `oss-ready-${report.user.login}.png`;
  document.body.append(a);
  a.click();
  a.remove();
}

async function runCheck(username) {
  errorBox.hidden = true;
  resultsEl.hidden = true;
  loadingBox.hidden = false;
  checkBtn.disabled = true;

  try {
    const normalized = normalizeUsername(username);
    const cacheKey = `${normalized.toLowerCase()}:${Boolean(tokenInput.value.trim())}`;
    let report = reportCache.get(cacheKey);
    if (!report) {
      report = await checkEligibility(normalized, { token: tokenInput.value });
      if (report.warnings.length === 0) reportCache.set(cacheKey, report);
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

form.addEventListener('submit', (e) => {
  e.preventDefault();
  runCheck(usernameInput.value);
});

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
  btn.textContent = ok ? 'Copied!' : 'Copy failed';
  setTimeout(() => {
    btn.textContent = 'Copy Markdown';
  }, 1500);
});

document.getElementById('copy-link-btn').addEventListener('click', async (e) => {
  if (!latestReport) return;
  const btn = e.currentTarget;
  const url = new URL(window.location.href);
  url.searchParams.set('user', latestReport.user.login);
  const ok = await copyText(url.toString());
  btn.textContent = ok ? 'Link Copied!' : 'Copy failed';
  setTimeout(() => {
    btn.textContent = 'Copy Share Link';
  }, 1500);
});

document.getElementById('download-card-btn').addEventListener('click', (e) => {
  if (!latestReport) return;
  const btn = e.currentTarget;
  try {
    downloadShareCard(latestReport);
    btn.textContent = 'Downloaded!';
    setTimeout(() => {
      btn.textContent = 'Download Share Card';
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
