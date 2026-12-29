#!/usr/bin/env bash
set -euo pipefail

# One-command test, build, and run script for Meridian Ledger.
# Usage:
#   ./run.sh          # Install (if needed), typecheck, test, build, and serve on :3000
#   ./run.sh --check  # Run install (if needed), typecheck, test, and build without serving
#   ./run.sh --dev    # Start the Vite dev server after typecheck and tests

MODE="${1:-serve}"

if [[ ! -d node_modules ]]; then
  echo "Installing dependencies..."
  npm ci
fi

echo "1/3 Running TypeScript type check..."
npm run lint

echo "2/3 Running Vitest suite (unit, edge-case, and timing budgets)..."
npm test

echo "3/3 Building production bundle..."
npm run build

if [[ "$MODE" == "--check" ]]; then
  echo "All checks and build succeeded."
  exit 0
fi

if [[ "$MODE" == "--dev" ]]; then
  echo "Starting development server on http://0.0.0.0:3000..."
  exec npm run dev
fi

echo "Starting production preview server on http://0.0.0.0:3000..."
exec npm run preview -- --port 3000 --host 0.0.0.0
