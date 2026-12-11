#!/usr/bin/env bash
set -eu

cd "$(dirname "$0")"

# Build before touching running containers, so the site stays up during the build
# and a failed build leaves the old version running.
docker-compose build
docker-compose up -d --remove-orphans
