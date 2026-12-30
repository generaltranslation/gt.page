---
'gt-grader': minor
'@gt-grader/core': minor
'@gt-grader/en': patch
---

Inspect `grader.localeResolution` to see which language configuration matched. Use `strictLocale` to reject unconfigured locales and `localeAliases` to map tags such as `en` to a configured locale. Existing callers keep exact matching by default.

English grading now distinguishes “writes” from legal “writs” and uses spelling, grammar and context to reduce publishing and medical penalties for TypeScript and ICU in software documentation. Some scores and difficulty warnings can change. The 12-word minimum and scoring weights stay the same.
