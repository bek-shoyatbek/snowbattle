#!/bin/bash
# Puts the newest commit on GitHub's main branch online.
# launchd runs this every minute in the live checkout, see install.sh.
set -euo pipefail
cd "$(dirname "$0")/.."

git fetch --quiet origin main
commit=$(git rev-parse FETCH_HEAD)
[[ $(cat .git/last-deploy 2>/dev/null) == "$commit" ]] && exit

# Shows the result next to the commit on GitHub.
report() {
  gh api "repos/{owner}/{repo}/statuses/$commit" --silent \
    -f context=deploy -f state="$1" -f description="$2" || true
}
# shortcut: a failed commit is not tried again. To retry, delete .git/last-deploy in the live checkout.
trap 'echo "$commit" > .git/last-deploy; report failure "Failed, see ~/Library/Logs/snowbattle/deploy.log"' ERR

echo "$(date) Deploying $commit"
report pending "Deploying"
git checkout --quiet --detach "$commit"
pnpm install --frozen-lockfile
pnpm test
VITE_SERVER_URL=https://snowbattle-api.bekdev.uz pnpm build
(cd client && npx --yes wrangler@4 deploy)
launchctl kickstart -k "gui/$UID/uz.bekdev.snowbattle.server"

echo "$commit" > .git/last-deploy
report success "Online at https://snowbattle.bekdev.uz"
