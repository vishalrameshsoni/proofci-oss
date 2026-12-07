# ProofCI

**A green test command is not necessarily a complete test run.**

ProofCI checks a test report against a separately reviewed list of expected test identities. It fails when required tests are absent, duplicate results hide gaps, unexpected tests replace expected ones, tests are skipped or failed, a configured per-test duration is exceeded, the reported revision differs from the expected revision, or the test runner exits unsuccessfully.

This is an early, dependency-free Node.js prototype. The generic validator accepts normalized JSON from any runner. An experimental adapter collects real `node:test` results. No account, telemetry, database, network service, or paid subscription is required.

## Requirements and quick start

Node.js 22.12 or later (local validation performed on Node.js 22.16.0). From the project directory:

```sh
npm test
npm run demo
```

The demo uses synthetic data and an illustrative revision, not a real Git commit. Try the incomplete report:

```sh
node src/cli.mjs verify --manifest examples/manifest.json --report examples/incomplete.json --revision 1111111111111111111111111111111111111111
```

The command returns exit code 1 with `MISSING_TEST`, even though the report says the test runner exited with code 0. A successful verification returns 0, and invalid input/usage returns 2.

## Run actual Node tests

The example uses Node's built-in test runner. Run from a clean checkout with `git` available. On PowerShell:

```powershell
$revision = (git rev-parse HEAD).Trim()
node src/run-node.mjs --revision $revision --out fresh-report.json -- examples/cart.test.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node src/cli.mjs verify --manifest examples/node-manifest.json --report fresh-report.json --revision $revision
```

On a POSIX shell:

```sh
set -e
revision=$(git rev-parse HEAD)
node src/run-node.mjs --revision "$revision" --out fresh-report.json -- examples/cart.test.mjs
node src/cli.mjs verify --manifest examples/node-manifest.json --report fresh-report.json --revision "$revision"
```

Choose a new report path on each run. The adapter refuses to overwrite an existing file; a failed collection must never fall back to a previous report. The adapter requires explicit test-file paths within the working directory, rejects test file paths whose resolved targets are outside the project root, runs those files as code, requests a 10-minute subprocess timeout and currently supports the Node reporter event protocol exercised by the included integration tests. Use it only with trusted test code in an appropriately isolated environment.

Node adapter IDs are JSON-encoded arrays containing a project-relative file path (forward slashes) and the test's hierarchical names. For example, `["examples/cart.test.mjs","empty cart totals zero"]`. Parent tests that use `t.test` and their child tests both appear; `describe` suite containers do not count as individual tests. Use unique names within each hierarchy. Review the initial manifest against the intended full suite independently. Never automatically refresh the baseline after a failure or derive it from the same candidate run that it gates.

## Data contract, version 1

Manifest:

```json
{"version":1,"tests":[{"id":"checkout/valid-cart","maxDurationMs":500}]}
```

Normalized report:

```json
{"version":1,"revision":"1111111111111111111111111111111111111111","exitCode":0,"tests":[{"id":"checkout/valid-cart","status":"passed","durationMs":7.5}]}
```

Each ID is a nonempty exact string. Manifest IDs must be unique. Status is one of `passed`, `failed`, `skipped`, `todo`, `cancelled`. Durations, if present, must be finite nonnegative numbers; configured duration limits must be positive. A duration is required when a limit is specified. The revision is a full lowercase 40- or 64-character hexadecimal Git object identifier. The CLI rejects final-component symlinks and special files and reads regular files up to 32 MiB and accepts at most 100,000 test records per input. Unknown fields are ignored in v1. Output includes a verdict, counts, issue codes and SHA-256 hashes of the exact input bytes.

## CI integration

Use a separately reviewed manifest, collect a fresh report in the same job, take the expected revision from a trusted checkout, preserve the real runner exit status, and run the verifier. Store reports and receipts as CI artifacts only after reviewing them for sensitive information. Make the verifier a required CI check after you have tested the integration. Protect the manifest and verification workflow from unreviewed changes. The supplied workflow tests ProofCI itself; adapt it to the requirements of your project.

## Trust boundaries

ProofCI verifies consistency of supplied evidence, not authenticity. A malicious test runner, forged report, modified manifest, manipulated source checkout or compromised CI environment can defeat it. A matching revision string does not prove that code was executed at that revision. A SHA-256 digest identifies bytes; it is not a signature or trusted attestation. Duration values are reported by the producer; they are not independently calibrated performance measurements. ProofCI does not prove coverage, absence of vulnerabilities, application correctness, host identity, or production readiness. A report adapter for Vitest or other runners is not included in this initial version. There is no security audit or external production adoption claim.

## Roadmap

- Maintain cross-platform qualification and test additional Node versions.
- Add a Vitest JSON adapter with real integration fixtures and explicit count/identity reconciliation.
- Add JUnit support with strict format and collision handling.
- Gather feedback from real projects, document failure modes, and publish versioned releases.
- Evaluate signed attestations as a distinct future feature, not as a claim about the existing hashes.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Proposed licence: MIT (see LICENSE). This source bundle is not an npm publication; the package is intentionally private until release review.

Path checks are defensive input checks, not a sandbox or a complete defense against concurrent filesystem mutation. The subprocess timeout does not guarantee termination of all descendant processes. Use an isolated job and trusted test files.


## Vitest JSON reports (v0.2)

For a single Vitest project, use the native JSON reporter and a separately reviewed manifest. Test identity is a JSON array of the root-relative file path, nested suite names and test title, with the implicit file suite removed. Duplicate names in the same hierarchy are unsupported; reports that repeat a file (for example multiple projects) are rejected. Use separate reviewed manifests and report files for each project. Durations are milliseconds. The report's exact input bytes are hashed, not a reserialized representation.

The adapter reconciles reported totals and statuses, rejects unknown formats, and fails closed for unsuccessful reports or a nonzero runner exit. It requires the actual runner exit code supplied by the calling workflow. The revision comes from the caller; Vitest JSON does not independently identify the executed commit. ProofCI cannot establish report freshness, detect a forged report, or reconstruct intermediate retry attempts from final results.

In a fresh disposable checkout, run:

```sh
revision=$(git rev-parse HEAD)
report=$(mktemp)
# Use an unused output path in a trusted directory.
rm "$report"
npx --no-install vitest run --reporter=json --outputFile "$report"
status=$?
node src/cli.mjs verify-vitest --manifest reviewed-manifest.json --report "$report" --revision "$revision" --root "$PWD" --exit-code "$status"
```

If the runner crashes, is interrupted or does not produce a report, the job must fail. In a CI shell using errexit, capture the exit code explicitly with a conditional command. Do not use a cached report or regenerate the approved manifest from the same run.

CI exercises real Vitest 4.1.12 and 5.1.2 fixtures, including intentionally omitted, failed and skipped tests. The preceding adapter candidate passed both integration jobs; see VALIDATION.md for exact evidence. Compatibility with other versions, multi-project reports, sharding, and retries is not asserted.

## GitHub Actions integration

The root composite action supports normalized JSON and Vitest JSON. Use Node 22.12 or later and pin the action to a reviewed full commit SHA, not a mutable branch. Collect the report first, then use the action with paths, expected checkout revision and (for Vitest) the root and the actual process exit code. A successful runner step establishes zero exit status; a failed runner step must not be treated as successful. See the repository's CI workflow for a working example. Never let an untrusted PR modify both the reviewed manifest and its enforcement without review.

## Package preview

The package is still marked private to prevent accidental npm publication. \`npm run pack:check\` builds the tarball, checks its contents, resolves consumer lock metadata, checks the parser's exact version/URL/integrity against the repository lock, installs from that lock offline in a temporary directory, and verifies the installed CLI. The npm package name and registry ownership must be confirmed before publication. No npm registry release is claimed.

## JUnit XML support (v0.3 candidate)

The adapter accepts a conservative XML 1.0 UTF-8 dialect: a single testsuite or testsuites containing flat suites or direct testcases. Test identities are exact JSON arrays of classname and name. Nested suites, namespaced documents, custom status attributes, ambiguous duplicates, nonzero disabled totals and unsupported elements are rejected; configure other reporters to emit the supported dialect. Failure/error map to failed; skipped and explicit todo remain nonpassing. When counts are declared they must reconcile with the contained testcase outcomes. Times in seconds are converted to milliseconds. Missing required duration is a policy failure.

Run `npm ci --ignore-scripts` first (Node 22.12 or later). Use `node src/cli.mjs verify-junit --manifest reviewed-manifest.json --report report.xml --revision "$revision" --exit-code "$status"`. Supply the real runner exit status and a fresh report. The composite action accepts format junit and runner-exit-code; it installs its exact locked parser with lifecycle scripts disabled.

The XML parser is @rgrove/parse-xml 5.0.0 (ISC). Before parsing, a quote-aware resource preflight bounds input to 8 MiB, depth to 32, markup and test counts; DTDs and non-XML-declaration processing instructions are rejected. The parser itself checks XML well-formedness. No custom or external entities are enabled. The strict dialect deliberately rejects unfamiliar constructs rather than assuming success. The candidate includes real Vitest JUnit and Node built-in JUnit reporter tests; compatibility must be established by the new CI run. No claim is made for other producers, nested suites, retries, or sharding.
