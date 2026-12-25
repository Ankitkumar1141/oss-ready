import { checkEligibility, formatMarkdownReport } from './src/checker.js';

const form = document.getElementById('check-form');
const usernameInput = document.getElementById('username-input');
const tokenInput = document.getElementById('token-input');
const checkBtn = document.getElementById('check-btn');
const errorBox = document.getElementById('error-box');
const loadingBox = document.getElementById('loading-box');
const resultsEl = document.getElementById('results');
const warningsBox = document.getElementById('warnings-box');

let latestReport = null;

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
  ctx.fillStyle = badgeColor;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(`${report.verdictLabel}  (${report.passingCount}/5 tracks met)`, 72, 232);

  let y = 305;
  for (const t of report.tracks) {
    const color = t.status === 'pass' ? '#2ecc71' : t.status === 'manual' ? '#6aa9ff' : '#ef5b5b';
    const label = t.status === 'pass' ? 'MET' : t.status === 'manual' ? 'VERIFY' : 'NOT YET';
    ctx.fillStyle = color;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(label, 72, y);

    ctx.fillStyle = '#eef1f6';
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText(t.title, 195, y);

    ctx.fillStyle = '#98a2b3';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(t.value.slice(0, 48), 615, y);
    y += 50;
  }

  ctx.fillStyle = '#98a2b3';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('greatjack12.github.io/oss-ready  ·  Public signals only', 72, 572);

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `oss-ready-${report.user.login}.png`;
  a.click();
}

async function runCheck(username) {
  errorBox.hidden = true;
  resultsEl.hidden = true;
  loadingBox.hidden = false;
  checkBtn.disabled = true;

  try {
    const report = await checkEligibility(username, { token: tokenInput.value });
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

document.getElementById('copy-md-btn').addEventListener('click', async (e) => {
  if (!latestReport) return;
  await navigator.clipboard.writeText(formatMarkdownReport(latestReport));
  e.target.textContent = 'Copied!';
  setTimeout(() => {
    e.target.textContent = 'Copy Markdown';
  }, 1500);
});

document.getElementById('copy-link-btn').addEventListener('click', async (e) => {
  if (!latestReport) return;
  const url = new URL(window.location.href);
  url.searchParams.set('user', latestReport.user.login);
  await navigator.clipboard.writeText(url.toString());
  e.target.textContent = 'Link Copied!';
  setTimeout(() => {
    e.target.textContent = 'Copy Share Link';
  }, 1500);
});

document.getElementById('download-card-btn').addEventListener('click', () => {
  if (latestReport) downloadShareCard(latestReport);
});

const initialUser = new URLSearchParams(window.location.search).get('user');
if (initialUser) {
  usernameInput.value = initialUser;
  runCheck(initialUser);
}
