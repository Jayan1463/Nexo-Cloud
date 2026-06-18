#!/usr/bin/env bash
set -euo pipefail

if [ -z "${NEXO_API_KEY:-}" ]; then
  echo "NEXO_API_KEY is required"
  exit 1
fi

NEXO_API_URL="${NEXO_API_URL:-https://nexo-cloud.vercel.app}"
NEXO_SERVER_ID="${NEXO_SERVER_ID:-$(hostname)}"
INSTALL_DIR="${INSTALL_DIR:-/opt/nexo-agent}"

sudo mkdir -p "$INSTALL_DIR"
sudo cp agents/nexo-agent.js "$INSTALL_DIR/nexo-agent.js"
sudo chmod +x "$INSTALL_DIR/nexo-agent.js"

cat <<SERVICE | sudo tee /etc/systemd/system/nexo-agent.service >/dev/null
[Unit]
Description=Nexo Cloud Observability Agent
After=network-online.target
Wants=network-online.target

[Service]
Environment=NEXO_API_URL=$NEXO_API_URL
Environment=NEXO_API_KEY=$NEXO_API_KEY
Environment=NEXO_SERVER_ID=$NEXO_SERVER_ID
ExecStart=$(command -v node) $INSTALL_DIR/nexo-agent.js
Restart=always
RestartSec=5
User=root

[Install]
WantedBy=multi-user.target
SERVICE

sudo systemctl daemon-reload
sudo systemctl enable --now nexo-agent
sudo systemctl status nexo-agent --no-pager
