# Validation

## Historical development verification

This standalone project was initially developed in a private staging repository. The public-release repository is initialized from a reviewed snapshot, without importing earlier Git history.

- Initial local Linux run (Node.js 22.16.0): 41 tests passed, zero failures or skips.
- Original hosted GitHub Actions matrix: 41 tests passed in each of six environments (246 test executions). The matrix covered Ubuntu, Windows and macOS, using Node.js 22.23.5 and 24.22.3. Each demo passed. The older CI actions produced Node.js 20 deprecation warnings.
- Hardened staging snapshot, December 7, 2026: 44 tests passed in each of the same six environments (264 test executions, 44 distinct tests), with zero failures, cancellations or skips. The demo passed in each environment and no CI warning annotations were observed. This includes three new regression tests for input/path handling and the updated, SHA-pinned CI actions.

The staging logs are private; these historical results are not a substitute for the fresh CI run in this repository. The source, tests, and workflow are transferred unchanged from the hardened staging snapshot. This validation document is updated to describe the historical results and the clean-history transfer.

## Release repository verification

Fresh CI qualification is pending. The repository's own Actions history will provide reproducible evidence for the new commit.

No independent security audit, external user adoption, production readiness, or authenticity attestation is claimed. The example reports are synthetic. See SECURITY.md and README.md for trust boundaries and limitations.

## v0.2 candidate

The existing public preview passed all six hosted environments (44 tests per job, 264 executions) on December 7, 2026. Candidate changes have not yet qualified. The new matrix includes synthetic Vitest adapter regressions, package installation, composite action controls, and real Vitest 4.1.12 and 5.1.2 runs. The integration-only direct dependencies are version-pinned; their transitives are resolved by npm at test time, not a frozen lockfile. No claim of independently audited security or external adoption is made.
