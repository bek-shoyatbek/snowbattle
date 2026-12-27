#!/bin/bash
# Makes this Mac host Snowbattle: the game server, its tunnel and the automatic deploys.
# Run it from the live checkout. Run it again after installing another Node version.
set -euo pipefail
cd "$(dirname "$0")/.."

logs=~/Library/Logs/snowbattle
path="$(dirname "$(command -v node)"):$(dirname "$(command -v cloudflared)"):/usr/bin:/bin:/usr/sbin:/sbin"
mkdir -p "$logs"

# agent <name> <when to run, as plist XML> <command>
agent() {
  local label="uz.bekdev.snowbattle.$1"
  local plist=~/Library/LaunchAgents/$label.plist
  launchctl unload "$plist" 2>/dev/null || true
  cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>-c</string><string>exec $3</string></array>
  <key>WorkingDirectory</key><string>$PWD</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$path</string></dict>
  <key>StandardOutPath</key><string>$logs/$1.log</string>
  <key>StandardErrorPath</key><string>$logs/$1.log</string>
  <key>RunAtLoad</key><true/>
  $2
</dict>
</plist>
PLIST
  launchctl load "$plist"
}

# Not the development port, so that work on the game doesn't disturb players.
agent server '<key>KeepAlive</key><true/>' 'env PORT=3131 node server/dist/main.js'
agent tunnel '<key>KeepAlive</key><true/>' 'cloudflared tunnel --no-autoupdate run --url http://127.0.0.1:3131 snowbattle-api'
agent deploy '<key>StartInterval</key><integer>60</integer>' 'deploy/deploy.sh'
