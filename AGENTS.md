## Contributing flow

branch → PR → CI green (`.github/workflows/ci.yml`) → merge; no direct pushes to main.

On Node 22, CI runs on pull requests, pushes to `main`, and manual dispatch. It installs locked dependencies, checks lint and formatting, builds, smoke-tests the built CLI against a synthetic API response, and runs `npm test`.
