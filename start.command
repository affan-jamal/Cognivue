#!/bin/sh
# Starts Cognivue on a Mac or on Linux. On a Mac, double-click it.
cd "$(dirname "$0")" || exit 1
show() { if command -v open >/dev/null; then open "$1"; else xdg-open "$1"; fi; }

if ! command -v docker >/dev/null; then
  echo "Cognivue needs Docker. The download page opens now."
  echo "Install it, then start this file again."
  show https://www.docker.com/products/docker-desktop/
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Waking up Docker. This can take a minute..."
  [ "$(uname)" = Darwin ] && open -a Docker
  until docker info >/dev/null 2>&1; do sleep 3; done
fi

echo "Getting Cognivue ready. The first time takes a few minutes."
docker compose up --build --detach --wait || exit 1

show http://localhost:8001
echo
echo "Cognivue is open in your browser."
echo "To turn it off, press Enter in this window."
read -r _
docker compose down
