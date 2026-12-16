#!/usr/bin/env bash
# The case's repo: someone's own project, a clone of a GitHub repo that isn't a copy of xp's demo. The tutorial is
# typed here instead of in an empty folder.
set -euo pipefail
cat > app.js <<'JS'
// A small app of someone's own.
module.exports = { hello: () => 'hello' };
JS
printf '%s\n' '# My app' '' 'Something of my own.' > README.md
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "My app"
git remote add origin https://github.com/demo/my-app.git
