# oss-ready

**Check any GitHub profile against all 5 [Claude for Open Source](https://claude.com/contact-sales/claude-for-oss) eligibility tracks** — zero dependencies, 100% client-side web app + CLI.

**Live Web App:** https://greatjack12.github.io/oss-ready/

## What it checks

**Prerequisites**
- GitHub account age (≥ 2 years)
- Recent public activity (last 90 days)
- OSI-approved licenses across your owned non-fork repos

**Qualifying tracks (meet at least 1)**
1. **Maintainers & Library Authors** — npm monthly downloads + crates.io recent downloads + RubyGems check *(notes PyPI / GitHub dependents for manual verification)*
2. **Core Contributors** — public org memberships matching recognized foundations/language projects *(e.g. `python`, `rust-lang`, `nodejs`, `apache`, `cncf`, `kubernetes`, `django`, `rails`)*
3. **Active Contributors** — `100+` merged PRs in repos you don't own (last 12 months)
4. **Community Builders** — `20+` unique external contributors with merged PRs on one owned repo (last 12 months)
5. **Critical Infrastructure** — surfaces top owned repo and notes OpenSSF Criticality Score (`≥ 0.4`) for manual check

## Features

- **100% local / client-side** — no backend, no analytics, optional GitHub PAT stays in memory only
- **Shareable URL** (`?user=<username>`)
- **1-click Copy Markdown** summary for Discord, Reddit, or GitHub
- **1-click Download PNG Share Card** (1200×630)
- **Zero-dependency CLI** that automatically picks up `GH_TOKEN`, `GITHUB_TOKEN`, or `gh auth token`

## CLI Usage

```bash
# Run without installing
npx github:GreatJack12/oss-ready <github-username>

# Output shareable Markdown or JSON
node bin/oss-ready.mjs <github-username> --markdown
node bin/oss-ready.mjs <github-username> --json
```

## Development

```bash
npm test
```

## Disclaimer

Checks public signals only. Anthropic evaluates Claude for Open Source applications manually at its discretion. This project is not affiliated with Anthropic.

## License

[MIT](./LICENSE)
