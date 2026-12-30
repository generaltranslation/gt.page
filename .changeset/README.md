# Releasing the grader

We use [Changesets](https://github.com/changesets/changesets) and the [General Translation release workflow](https://github.com/generaltranslation/gt/blob/main/.github/workflows/release.yml). The default grader bundles the language-independent engine and US English. The four packages `gt-grader`, `@gt-grader/core`, `@gt-grader/en` and `@gt-grader/en-us` share a fixed version and install independently. The workspace root, editor and documentation site stay private.

## Check a candidate locally

Use the pinned Node.js and pnpm versions. From the workspace root, run the following read-only release checks. The last two commands query the public npm registry.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm check:package
pnpm check:release-versions
pnpm release:plan
```

Review the package names, versions and access in the plan. To install candidates in a separate project, build the archives in sequence. The default grader build uses the core and US English builds.

```sh
out=$(mktemp -d)
pnpm --dir packages/grader pack --out "$out/gt-grader.tgz"
pnpm --dir packages/core pack --out "$out/gt-grader-core.tgz"
pnpm --dir packages/en pack --out "$out/gt-grader-en.tgz"
pnpm --dir packages/en-us pack --out "$out/gt-grader-en-us.tgz"
```

The [compatibility workflow](../.github/workflows/compatibility.yml) installs these archives in an isolated project, emits declarations under NodeNext, checks bundler resolution and exercises an async edit and retry. It compares the default grader with the same English configuration registered on the core. To reproduce a lane, use its Node version with `bash scripts/compatibility/check.sh "$out" 5.9.3` on Node 22, `6.0.3` on Node 24 or `7.1.2` on Node 26. The Node 26 lane downloads Playwright browsers and runs esbuild and Vite bundles in Chromium, Firefox and WebKit.

Use `pnpm bench:grader` to time five runs per document size after warmup. Each size uses a fresh process, repeated English sentences and all checks. Peak RSS includes Node.js, the input and the results. Compare results on the same machine. See the [evaluation protocol](../packages/grader/evals/README.md) for paired grading comparisons and independent evaluation.

## First publication

All four manifests and changelogs start at `0.0.0`. Leave the changeset queue empty for that release. Even a patch note would advance the version. The [release workflow](../.github/workflows/release.yml) stays off until a maintainer opts in. When enabled, it runs the workspace and compatibility checks for the same commit before the release job can request write access. A successful local plan verifies version availability only. It cannot verify npm ownership or publisher permissions.

1. Review the public README, support link and tarball contents for each package. Verify control of `gt-grader` and the `@gt-grader` npm scope. Check each package for a conflicting `0.0.0` version. If a package needs to be created before setting up its publisher, plan that step with its owner. [Staging a new package](https://docs.npmjs.com/staged-publishing/) creates a publicly visible `0.0.0-stage` placeholder.
2. In GitHub, allow Actions to create pull requests and set up the `release` environment for `main`. Review who can deploy. Keep the repository variable `GT_GRADER_RELEASES_ENABLED` unset until publication is approved.
3. Configure an [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for **each** package with GitHub owner `gt-workshop`, repository `gt.page`, workflow file `release.yml`, environment `release` and direct publish permission. A new configuration expires without a successful first publication within two days. The workflow uses GitHub OIDC and the built-in GitHub token. Private repositories do not receive automatic npm provenance.
4. Once the release is approved and both CI workflows pass, set `GT_GRADER_RELEASES_ENABLED` to `true`. Run **Release** on `main` or let the next push to `main` trigger it. With an empty queue, this can publish immediately. Check the npm versions, Git tags and GitHub releases for all four packages afterward.

`pnpm run release` is a **live** publishing command for CI. It checks npm versions, builds and tests the packages, then runs Changesets with lifecycle scripts disabled for the final publish. This preserves the checked files when Changesets publishes the four packages concurrently. Local packing still runs each package’s prepack script.

## Subsequent changes

Run `pnpm changeset` in a feature branch. Describe the user-visible change and include each affected package. Include `gt-grader` when its bundled core or English behavior changes. Changesets applies the highest requested bump to all four. App-only changes need no release note.

- Use a patch for compatible fixes. Keep exports, issue codes, result fields and UTF-16 offset semantics stable. Document any corrections to matches or scores.
- Use at least a minor for new features and intentional changes to scoring or thresholds. During 0.x, use at least a minor for breaking changes and explain migration, including replacements for removed issue codes. From 1.0 onward, breaking changes require a major.

On pushes to `main` with pending changesets, the action opens or updates a **[ci] release** pull request. Review all four changelogs and versions. Merging it triggers publication. If the release is partial, retry the original commit. If the npm version and Git tag disagree, verify the published artifact and reconcile the tag before retrying.
