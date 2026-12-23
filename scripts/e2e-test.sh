#!/usr/bin/env bash
# CNSL E2E Test Loop
# Usage: bash scripts/e2e-test.sh
#
# Credentials in .claude/e2e.env (gitignored):
#   TEST_EMAIL=...
#   TEST_PASSWORD=...
#
# Requires: claude CLI in PATH

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
ENV_FILE="$PROJECT_DIR/.claude/e2e.env"
PROMPT_FILE="$SCRIPT_DIR/e2e-prompt.md"

# Load credentials
if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE not found."
  echo "Create it with:"
  echo "  TEST_EMAIL=your-test@email.com"
  echo "  TEST_PASSWORD=your-password"
  exit 1
fi

source "$ENV_FILE"

if [[ -z "${TEST_EMAIL:-}" || -z "${TEST_PASSWORD:-}" ]]; then
  echo "ERROR: TEST_EMAIL and TEST_PASSWORD must be set in $ENV_FILE"
  exit 1
fi

TIMESTAMP=$(date +"%Y-%m-%d %H:%M")

# Build the prompt (substitute credentials + timestamp)
PROMPT=$(sed \
  -e "s|{{EMAIL}}|$TEST_EMAIL|g" \
  -e "s|{{PASSWORD}}|$TEST_PASSWORD|g" \
  -e "s|{{TIMESTAMP}}|$TIMESTAMP|g" \
  "$PROMPT_FILE")

echo "=== CNSL E2E Test Run — $TIMESTAMP ==="
echo "Account: $TEST_EMAIL"
echo "Prompt: $PROMPT_FILE"
echo ""

claude --print "$PROMPT"
