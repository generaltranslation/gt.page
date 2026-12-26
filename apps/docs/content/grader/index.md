# gt-grader Quickstart

Use gt-grader to estimate reading difficulty and find the words behind each suggestion in a JavaScript or TypeScript project.

## Before you start

Check out the [gt.page repository](https://github.com/gt-workshop/gt.page) and use Node.js 26.15.1 and pnpm 12.29.0.

## Quickstart

### 1. Build the package

Run these commands from the repository root to create a local package.

```sh
pnpm install --frozen-lockfile
pnpm --dir packages/grader pack --out gt-grader.tgz
```

### 2. Install it in your project

Copy `packages/grader/gt-grader.tgz` next to your project’s `package.json` and run the following command there.

```sh
npm install ./gt-grader.tgz
```

### 3. Grade a sentence

Save this code as `check.mjs` and run `node check.mjs`.

```js
import { grade, issueLabels } from 'gt-grader';

const text = 'The letter was written by Sam.';
const { score, issues } = grade(text);

console.log(score); // 4
for (const { type, start, end } of issues) {
  console.log(issueLabels[type], text.slice(start, end));
}
// Passive voice was written
```

Change the sentence to “Sam wrote the letter.” Run the script again. The score drops to 3 and the passive voice suggestion disappears.
