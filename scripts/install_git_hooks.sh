#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
chmod +x "$REPO_ROOT/.githooks/pre-push"
git -C "$REPO_ROOT" config core.hooksPath .githooks
echo "Git hooks instalados (core.hooksPath=.githooks). O pre-push executará scripts/verify_assistente_golden.mjs automaticamente."
