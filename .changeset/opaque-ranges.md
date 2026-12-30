---
'gt-grader': minor
'@gt-grader/core': minor
---

Add `opaque` ranges to `grade`, `gradeAsync` and editing sessions. Each range, such as inline code, counts as one word with a low, fixed cost. It can't end a sentence, and findings inside it are dropped. `grade` and `gradeAsync` reject a second argument that isn't an options object, so use `texts.map((text) => grade(text))` in place of `texts.map(grade)`. `session.apply` keeps ranges in place as the text changes and takes `opaque` for new text.
