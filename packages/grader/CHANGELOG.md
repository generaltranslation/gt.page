# gt-grader

## 0.0.0

Initial release.

- Grade US English with `grade` or a reusable `Grader`, including 11 writing and difficulty checks with UTF-16 ranges.
- Define typed sync and async plugins with `gt-grader/plugins`. Return findings with custom data and use `gradeAsync` to await remote checks.
- Reuse results across edits with `createSession`, cancel obsolete requests and retry failed checks selectively.
- Supply independent locale configurations, segmentation, scoring and rules through `@gt-grader/core`.
- Use the bundled ES module with zero runtime dependencies. Register an incremental segmenter with `defineSegmenter` from `@gt-grader/core`.
