#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

PBT_API_KEY=ci-fixture node --import ./.github/fixtures/session.mjs dist/cli.js \
  stats --start 2026-03-15 --type cashgame --currency USD --json |
  node --input-type=module -e '
    import assert from "node:assert/strict";
    import { readFileSync } from "node:fs";
    const { totalSessions, totalProfit } = JSON.parse(readFileSync(0, "utf8"));
    assert.equal(totalSessions, 1);
    assert.equal(totalProfit, 700);
  '
