#!/usr/bin/env bash
# Pass the directory containing the four grader archives.
set -euo pipefail
consumer=$(mktemp -d)
trap 'rm -rf "$consumer"' EXIT
cp "$1"/gt-grader{,-core,-en,-en-us}.tgz "$(dirname "$0")"/{consumer.mts,browsers.mjs} "$consumer/"
cd "$consumer"
printf '{"private":true,"type":"module"}\n' > package.json
npm install --ignore-scripts --no-package-lock --no-audit --no-fund --save-exact \
  ./gt-grader{,-core,-en,-en-us}.tgz "typescript@${2:-7.1.2}"

node --version
node_modules/.bin/tsc --version
flags=(--strict --exactOptionalPropertyTypes --noUncheckedIndexedAccess --target ES2022)
node_modules/.bin/tsc "${flags[@]}" --module NodeNext --declaration consumer.mts
node_modules/.bin/tsc "${flags[@]}" --module ESNext --moduleResolution Bundler --noEmit consumer.mts
node --input-type=module -e "import { checkSession } from './consumer.mjs'; await checkSession()"

# Exercise both bundlers on the workspace Node major.
if [[ $(node -p 'process.versions.node.split(".")[0]') == 26 ]]; then
  npm install --ignore-scripts --no-package-lock --no-audit --no-fund --save-exact \
    esbuild@0.28.2 vite@8.4.6 playwright@1.66.1
  if [[ ${GITHUB_ACTIONS:-false} == true ]]; then
    node_modules/.bin/playwright install-deps chromium firefox webkit
  fi
  node_modules/.bin/playwright install --only-shell chromium firefox webkit
  node browsers.mjs
fi
