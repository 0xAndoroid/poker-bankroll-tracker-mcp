## Contributing flow

local branch → independent review of its one squashed commit → `wt merge --no-commit --no-remove -y`, which runs the `pre-merge` checks in `.config/wt.toml` and then pushes main → CI on main (`.github/workflows/ci.yml`); no pull requests, and work branches are not pushed.

On Node 22, CI runs on pushes to `main` and manual dispatch. It installs locked dependencies, checks lint and formatting, builds, smoke-tests the built CLI against a synthetic API response, and runs `npm test`.
