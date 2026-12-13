# LifeCalc project instructions

Before implementing or modifying any LifeCalc UI, read `docs/LifeCalc_UI_UX_Design_Guidelines.md` and follow its applicable principles. Preserve existing functionality, use shared design tokens, and avoid cosmetic-only overflow fixes.

- Never remove existing functionality to achieve a cleaner appearance. Preserve calculations, saved data, navigation, interactions, and accessibility.
- Make the smallest sufficient change for the requested task. Do not redesign the whole page or unrelated areas for every UI change.
- Apply the shared design rules to new features from the start so that LifeCalc stays consistent and needs fewer repeated UI revisions.
- Do not run browser or screenshot checks to inspect visual design results unless explicitly asked; the user will review the rendered UI in the browser themselves. Still run typecheck, lint, and unit tests for code changes.
- Avoid overusing middle dot symbols (`·`) to separate UI copy; use spacing, line breaks, visual grouping, badges/chips, or natural punctuation instead. Leave middle dots in existing untouched content as is unless explicitly asked.
