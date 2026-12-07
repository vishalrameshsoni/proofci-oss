# Validation

## Historical development verification

This standalone project was initially developed in a private staging repository. The public-release repository is initialized from a reviewed snapshot, without importing earlier Git history.

- Initial local Linux run (Node.js 22.16.0): 41 tests passed, zero failures or skips.
- Original hosted GitHub Actions matrix: 41 tests passed in each of six environments (246 test executions). The matrix covered Ubuntu, Windows and macOS, using Node.js 22.23.5 and 24.22.3. Each demo passed. The older CI actions produced Node.js 20 deprecation warnings.
- Hardened staging snapshot, December 7, 2026: 44 tests passed in each of the same six environments (264 test executions, 44 distinct tests), with zero failures, cancellations or skips. The demo passed in each environment and no CI warning annotations were observed. This includes three new regression tests for input/path handling and the updated, SHA-pinned CI actions.

The staging logs are private; these historical results are not a substitute for the fresh CI run in this repository. The source, tests, and workflow are transferred unchanged from the hardened staging snapshot. This validation document is updated to describe the historical results and the clean-history transfer.

## Release repository verification

Initial public-preview qualification: [run 47751137034](https://github.com/vishalrameshsoni/proofci-oss/actions/runs/47751137034), 44 tests in each of six OS/Node jobs, 264 executions, zero failures or skips.

No independent security audit, external user adoption, production readiness, or authenticity attestation is claimed. The example reports are synthetic. See SECURITY.md and README.md for trust boundaries and limitations.

## v0.2 candidate

The existing public preview passed all six hosted environments (44 tests per job, 264 executions) on December 7, 2026. The adapter candidate passed subsequent push and pull-request CI; see below. The new matrix includes synthetic Vitest adapter regressions, package installation, composite action controls, and real Vitest 4.1.12 and 5.1.2 runs. The integration-only direct dependencies are version-pinned; their transitives are resolved by npm at test time, not a frozen lockfile. No claim of independently audited security or external adoption is made.

### Vitest compatibility qualification

On December 7, 2026, source `29961738e06a86a82c42887a5aa9cf5f5046349f` passed [push run 47753351642](https://github.com/vishalrameshsoni/proofci-oss/actions/runs/47753351642) and [PR run 47753358801](https://github.com/vishalrameshsoni/proofci-oss/actions/runs/47753358801). The eight PR jobs completed successfully: six OS/Node jobs each executed 70 tests, zero failures and zero skips, including package tarball installation and composite action positive/negative controls; two Linux/Node 22 integration jobs exercised Vitest 4.1.12 and 5.1.2 using Vite 8.4.1. Both real-runner jobs proved rejection of omitted tests even with zero runner exit, failure and skip/todo handling. No GitHub warning annotations were observed in the eight PR job logs. Earlier runs failed before Vitest 4 execution due to an npm peer-resolution crash (see npm/cli#9787 and Apache KNOX-3518). The workaround applies only to the isolated Vitest 4 Node-runner fixture; exact Vitest version and Vite availability are checked. Optional browser/coverage peer compatibility is not claimed.

The following release-metadata revision renames the publishable package to proofci-oss and removes registry-name probes from CI. It preserves the adapter, tests and action source. A fresh qualification is required before publication. No registry ownership, external adoption or independent audit is claimed.

## JUnit v0.3 candidate

Adds a distinct pinned dependency, format gate, parser regressions, real Node and Vitest JUnit reporter integration and action support. All candidate changes require fresh qualification. The parser's source/API and lockfile integrity were reviewed against public metadata and source; the installed package's integrity is enforced by npm ci. Independent security review and registry publication remain outstanding.

The first JUnit run's real Vitest XML jobs and unit tests passed, but the consumer package smoke failed because npm ci cached a tarball without the registry metadata needed by the old offline npm install. The revised test resolves only consumer lock metadata online, compares the parser URL/version/integrity to the reviewed lock, then uses npm ci offline and exercises both installed JSON and JUnit CLIs. Fresh qualification is required.

The next JUnit candidate passed both real Vitest XML jobs and the Linux/Windows package checks but failed npm ci in both macOS jobs (consumer manifest/lock mismatch). The subsequent candidate uses an explicit consumer package.json with a relative file tarball dependency, canonicalizes the temporary root, and runs both npm steps in the same consumer working directory. It also compares the consumer lock's package tarball integrity to npm pack output. This is a proposed remediation, not an established root cause; fresh qualification is required. No adapter source or XML assertions have changed.
