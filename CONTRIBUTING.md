# Contributing to LifeCalc

Thank you for your interest in contributing to LifeCalc! Bug reports, calculation fixes, accessibility improvements, and well-scoped pull requests are welcome.

## Prerequisites

- **Node.js** `>= 22.13.0` (required for `node:sqlite`)
- **npm** (comes with Node.js)

## Local development setup

```bash
git clone https://github.com/xinsheng7/lifecalc.git
cd lifecalc
npm ci
npm run dev
```

LifeCalc runs locally on `http://localhost:3000` and stores local data in `data/lifecalc.db` (ignored by git).

Optional environment variables are documented in `.env.example`. Never commit `.env` files, API keys, or local database/backup files.

## Project guidelines

- **Preserve user data and functionality:** Keep backup compatibility, calculations, keyboard navigation, and accessibility intact.
- **UI consistency:** Before modifying UI components or styles, review `docs/LifeCalc_UI_UX_Design_Guidelines.md` and use the existing shared design tokens.
- **Keep changes focused:** Prefer small, well-tested pull requests that address a single issue or feature.

## Verification before opening a PR

Run the checks locally and ensure they pass:

```bash
npm run lint
npm run test:calculations
npm run test:unit
npm run build
```

For UI or workflow changes, also run the relevant Playwright end-to-end specs with `npm run test:e2e`.

## Reporting issues and opening pull requests

- **Bug reports:** Include steps to reproduce, expected vs. actual behavior, and Node.js/browser versions.
- **Feature requests:** Describe the use case and why it fits a private, local-first dashboard.
- **Pull requests:** Reference any related issue, summarize what changed, and list the tests you ran.
