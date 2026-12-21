# Claude Code handoff: Swagger design-first workflow

Dec 21, 2026 · @Mairtin Conneely

## How to use this handoff

This brief tells Claude Code how to build the workflow in the [implementation guide](https://claude.ai/artifact/4i3aL53h1eY6hYsFCq1tCT). The guide holds the file contents; this brief holds the order of work, the open questions to settle first, and the rules. Claude Code can’t open claude.ai links, so both go into the repo as Markdown.

1. Download this doc and the implementation guide as Markdown from each doc’s download or export menu.
2. Save them in the repo as `docs/claude-code-handoff.md` and `docs/swagger-implementation-guide.md`.
3. Start Claude Code in the repo root and paste this prompt:

```text
Read docs/claude-code-handoff.md and docs/swagger-implementation-guide.md.
Follow the handoff's rules and task plan exactly. Start with Phase 0: ask me for
any missing inputs, then run the Phase 1 checks and show me what you found
before creating any workflow files. Use plan mode until I approve the plan.
```

If the guide changes later, export it again and overwrite `docs/swagger-implementation-guide.md`. The guide is the source of record for file contents; where this handoff and the guide disagree, the handoff’s Phase 1 findings win.

## Context and decisions to keep

The target is a design-first API pipeline in GitHub. Copilot’s cloud agent designs the contract through the SmartBear Swagger MCP server, GitHub Actions gates it against Swagger Studio governance rules, and a release workflow publishes it to Studio and Swagger Portal.

These decisions are settled. Claude Code must not change them without asking:

| Decision | Settled choice |
| --- | --- |
| Source of truth | `openapi.yaml` committed in the repo, synced to Swagger Studio, once it exists. The repo starts with no spec: Copilot creates it through Swagger MCP (or it is pulled from Studio) in the first API PR |
| Who writes the API code | Copilot’s cloud agent, reading the definition through Swagger MCP |
| Governance gate | A direct MCP `tools/call` to `scan_api_standardization` from a Node script. No model in the gate |
| Pass or fail | Fail when `countsBySeverity` has any blocking severity (default `Critical`); fail closed if the result can’t be read |
| Auto-fix | Copilot CLI job in the PR workflow, spec only, file-write plus scan and validate tools only, no shell, at most 2 attempts per PR, pushed with a GitHub App token |
| Release order | Governance re-scan and build → deploy (placeholder) → publish version in Studio (REST) → publish Portal product (MCP) |
| Deployment | Placeholder job for now |
| MCP server | Local `@smartbear/mcp`, pinned (currently `0.45.0`), with `MCP_CLIENTS=Swagger`. The hosted OAuth server is not used |

Claude Code’s job is to build and test this pipeline. It doesn’t run as part of it.

## Inputs needed before starting

Claude Code asks for anything below that it can’t find in the repo, in one message, before Phase 1.

| Input | Example | Used in |
| --- | --- | --- |
| Swagger organisation | `MConneely` (default) | `SWAGGER_ORG`, agent instructions. Overridable: see "Overridable defaults" below |
| Sandbox API name (for dry runs) | `orders-api-sandbox` | `SWAGGER_API_NAME` during testing |
| Real API name | `orders-api` | `SWAGGER_API_NAME` after go-live |
| Portal and Portal product name | portal `mconneely` (https://mconneely.portal.swaggerhub.com/, default), product `swagger-ai-sdlc-product` (default) | `PORTAL_NAME`, `PORTAL_PRODUCT_NAME`. The release job looks the product up by name and creates it if missing; the resulting ID is never stored as a variable |
| GitHub repo and default branch | `acme/orders-service`, `main` | Workflows, ruleset |
| Build and test commands | `npm ci && npm test`, `mvn verify` | `build-test` jobs, setup steps |
| Is the Swagger tenant cloud or on-premise? | Cloud | Base-path variables |
| Where `openapi.yaml` will live once created | repo root | Every script and workflow path. The file does not exist on first run |
| `SWAGGER_API_KEY` exported in the local shell | set by the user | Phase 1 checks only; never written to disk |

**Overridable defaults.** `SWAGGER_ORG` (default `MConneely`), `PORTAL_NAME` (default `mconneely`, the subdomain of https://mconneely.portal.swaggerhub.com/) and `PORTAL_PRODUCT_NAME` (default `swagger-ai-sdlc-product`) each resolve in this order: a `workflow_dispatch` input of the same name (lowercase) when a run is started by hand, then the repository variable, then the default. Workflows write this as `${{ inputs.swagger_org || vars.SWAGGER_ORG || 'MConneely' }}`; scripts read the resolved value from the environment and fall back to the same default. `release.yml` and `pr-governance.yml` gain `workflow_dispatch` with these three optional inputs.

Every script and workflow must handle a missing spec: version check passes when it is absent on both sides, accepts any version when it is new, and fails if a PR deletes it; the governance scan passes with a "no spec yet" note; Studio and Portal publishing and the auto-fix job skip. If the spec lives somewhere other than the repo root, Claude Code updates every path in the scripts and workflows to match and says so.

## Rules for Claude Code

**Secrets**

- Never print, log, commit or write a key or token to any file, including `.env`, `.mcp.json` or test fixtures. Read `SWAGGER_API_KEY` only from the environment.
- Never set secrets yourself. When a secret is needed, give the user the exact `gh secret set NAME` command to run; it prompts for the value without echoing it.
- When registering the SmartBear MCP server in Claude Code, reference the key from the environment rather than pasting its value.

**Swagger Studio and Portal**

- Work only against the sandbox API and the preview Portal product until the user says to switch.
- Ask before any call that writes to Studio or Portal (`create_or_update_api`, `patch_api`, `standardize_api`, `create_api_from_prompt`, publish or lifecycle changes, any Portal tool). Read-only calls (`list_organizations`, `search_apis_and_domains`, `get_api_definition`, `validate_api`, `scan_api_standardization`) are fine.
- Never publish a Studio version during Phase 1. Publishing makes it read-only.

**GitHub**

- Do all work on a branch named `ci/swagger-design-first` and open one PR. Don’t push to the default branch.
- Ask before any `gh` command that changes repository settings (variables, environments, rulesets). Show the exact command first.
- Pin every version: `@smartbear/mcp`, `@github/copilot`, `@modelcontextprotocol/sdk`, and third-party actions to commit SHAs with the version as a comment.

**Working style**

- Settle every Phase 1 question with evidence (command output) before writing the file that depends on it. Don’t guess tool names or response shapes.
- When a fact from Phase 1 differs from the guide, use the fact, change the file, and list the difference in the PR description.
- Stop and ask when something blocks progress rather than working around it.

## Task plan

Work through the phases in order. Stop at the end of Phase 1 and Phase 4 for the user’s go-ahead.

### Phase 0: orient

1. Read both docs. Inspect the repo: language and build tool, existing workflows in `.github/workflows`, where `openapi.yaml` lives, any existing `.github/copilot-instructions.md`.
2. Ask for the missing inputs from “Inputs needed before starting” in one message.
3. Create the branch `ci/swagger-design-first`.

### Phase 1: settle the open questions (read-only)

Create `scripts/package.json` and `scripts/mcp-call.mjs` from the guide first, adding a `--list` mode that prints every tool name and its input schema. Then run each check and record the evidence.

| # | Question | How to check | Record |
| --- | --- | --- | --- |
| 1 | Exact tool names in `@smartbear/mcp@0.45.0` with `MCP_CLIENTS=Swagger` (are they prefixed `swagger_`?) | `node scripts/mcp-call.mjs --list` | The names used in the agent `tools` list, `--allow-tool` entries and the `endsWith()` matches |
| 2 | Shape of the `scan_api_standardization` result | Call it on the sandbox spec with the real org | Field names for `count`, `countsBySeverity`, the findings list and each finding’s line, description and severity |
| 3 | What happens on bad input | Call it with a wrong org name, then with invalid YAML | Whether `isError` is set, so the script fails closed |
| 4 | SwaggerHub Registry REST endpoints | `GET …/apis/{org}/{api}/{version}/settings/lifecycle` and `GET …/apis/{org}/{api}/settings/default` on the sandbox API with `curl` | Status codes and JSON shape. Don’t call POST or PUT |
| 5 | Copilot CLI flags | `npx -y @github/copilot@1.0.112 --help` and its help on permissions and `mcp add` | Exact syntax for `--allow-tool` on one MCP tool, `--deny-tool`, `--disable-builtin-mcps`, `--no-ask-user`, `mcp add --transport stdio --env` |
| 6 | Portal product lookup and API reference | Read-only Portal tools: list portals and products, get the product if it exists, list its sections and table of contents; read the input schemas of `create_portal_product` and `create_table_of_contents` from `--list` | How a product is found by name, the ID field returned, the create arguments, and whether the API reference is pinned to a version or follows the Studio default |
| 7 | Action versions | `gh api repos/{owner}/{repo}/releases/latest` for each action used | Version tag and commit SHA for each |

The Claude Code MCP connection is optional but useful for check 6. If used, put it in a project `.mcp.json` that reads the key as `${SWAGGER_API_KEY}`, sets `MCP_CLIENTS` to `Swagger`, and add `.mcp.json` to `.git/info/exclude` so it isn’t committed.

Show the user the findings table with evidence, plus the changes they imply for the guide’s files. Wait for approval.

### Phase 2: build the files

Create every file in “Files to create” from the guide, adjusted with the Phase 1 findings and the user’s inputs. Replace each `npm ci && npm test` placeholder with the real build and test commands.

### Phase 3: test locally

1. Lint: `actionlint` on every workflow, `shellcheck` on every `.sh`, `node --check` on every `.mjs`.
2. Governance pass case: `node scripts/governance-scan.mjs <spec>` on a clean spec exits 0.
3. Governance fail case: copy the spec to a temp file, add a known Critical violation, and confirm exit 1 with a readable `governance-comment.md`.
4. Fail-closed case: point the script at a wrong org and confirm exit 1.
5. Version check: in a temp clone, confirm `check-version.sh` passes when the spec is unchanged, fails when the spec changes without a bump, and passes after a bump.

### Phase 4: repository configuration (ask first)

1. Variables with `gh variable set`: `SWAGGER_ORG`, `SWAGGER_API_NAME` (sandbox), `PORTAL_NAME`, `PORTAL_PRODUCT_NAME`, `PORTAL_PREVIEW=true`, `SMARTBEAR_MCP_VERSION`, `COPILOT_CLI_VERSION`, `AUTOFIX_APP_ID` once the app exists.
2. Environment `production` with required reviewers and a `main`-only branch policy, through `gh api`.
3. Give the user the `gh secret set` commands for `SWAGGER_API_KEY`, `COPILOT_GITHUB_TOKEN` and `AUTOFIX_APP_PRIVATE_KEY`.
4. Create the `main` ruleset only after the PR’s first run, so the `governance` and `build-test` check names exist to select.

Stop and show the user what was configured and what is left for them.

### Phase 5: open the PR

Commit, push and open one PR with a description listing every file, every Phase 1 finding that changed the guide’s code, and the manual steps still open.

### Phase 6: dry runs (sandbox)

1. **First spec.** Assign an API-change issue to Copilot. Expect: Copilot creates the sandbox API through Swagger MCP, commits `openapi.yaml`, and the PR checks scan it. Before this PR, the checks pass with no spec.
2. **PR path.** From a throwaway branch, change the sandbox spec with a deliberate Critical violation and a version bump, and open a PR. Expect: `governance` fails, the sticky comment appears, `autofix` pushes one `[swagger-autofix]` commit, and the re-run passes.
3. **Release path.** Merge a clean change. Expect: deploy waits for approval, the Studio version is published and set as default, and the Portal preview is published.
4. **Guard rails.** Confirm the auto-fix stops after two attempts and that a code-only change skips the Studio and Portal steps.

Report each result with the run URL.

### Phase 7: go-live (only when the user says so)

Switch `SWAGGER_API_NAME` to the real API, `PORTAL_PRODUCT_NAME` to the live product if it differs, and `PORTAL_PREVIEW` to `false`. The deploy job stays a placeholder until the user provides the target.

## Files to create

Each file’s starting content is in the guide section named. The “Change from the guide” column lists what Claude Code must do beyond copying.

| File | Guide section | Change from the guide | Done when |
| --- | --- | --- | --- |
| `scripts/package.json` + `package-lock.json` | Repository layout | Pin the SDK version; commit the lockfile so `npm ci` works | `npm ci --prefix scripts` succeeds on a clean clone |
| `scripts/mcp-call.mjs` | Phase 2 | Add `--list` mode; tool-name matching per Phase 1 check 1 | Lists tools and calls one tool against the sandbox |
| `scripts/governance-scan.mjs` | Phase 2 | Findings key per Phase 1 check 2 | Passes, fails and fails closed in the Phase 3 tests |
| `scripts/check-version.sh` (executable) | Phase 2 | Spec path per inputs | Passes all three Phase 3 version cases |
| `scripts/studio-publish.sh` (executable) | Phase 3 | Endpoints per Phase 1 check 4 | `shellcheck` clean; publishes the sandbox version in dry run 2 |
| `.github/copilot-instructions.md` | Phase 1 | Real org and API name; merge with any existing file rather than replace it | Contains the org, API name and the “Fixing findings” rules |
| `.github/ISSUE_TEMPLATE/api-change.yml` | Phase 1 | None | Shows in the New issue picker |
| `.github/workflows/copilot-setup-steps.yml` | Phase 1 | Node 22; install the project’s real dependencies | Runs green from the Actions tab |
| `.github/workflows/pr-governance.yml` | Phase 2 | Tool names in `--allow-tool` and flag syntax per checks 1 and 5; real build commands | Dry run 1 behaves as expected |
| `.github/workflows/release.yml` | Phase 3 | Portal step resolves the product ID by name (`list_portal_products`), creates the product with an API reference entry to the Studio API if missing (`create_portal_product`, `create_table_of_contents`), then publishes; reads `preview` from `vars.PORTAL_PREVIEW`; real build commands | Dry run 2 behaves as expected |
| `docs/copilot-mcp-config.json` | Phase 1 | Tool names per check 1. Reference copy only; nothing reads it | Matches what the user pastes into repo settings |
| `.gitignore` | none | Add `governance-comment.md` | Local runs leave no untracked files |

Across all workflow files: actions pinned to commit SHAs with the version in a comment, no secret ever echoed, and every path matching the real spec location.

## Manual steps only the user can do

These need a browser, an admin role or a secret value. Claude Code lists whichever are still open at the end of Phase 4 and again in the PR description.

- [ ] Create the Swagger service account and its API key; give it Designer access to the sandbox and real APIs only.
- [ ] Create the Swagger Portal the product will live in. The release job creates the product and its API reference entry when they don't exist.
- [ ] Enable Copilot’s cloud agent for the repo (org policy, then repo settings).
- [ ] Paste `docs/copilot-mcp-config.json` into repo Settings → Copilot → MCP servers.
- [ ] Add the Agents secret `COPILOT_MCP_SWAGGER_API_KEY` (Settings → Secrets and variables → Agents).
- [ ] Add the SwaggerHub and Portal API hosts to the cloud agent’s firewall allowlist.
- [ ] Create the GitHub App for auto-fix pushes (Contents: read and write), install it on the repo, and give Claude Code its App ID.
- [ ] Create a fine-grained token for an account with a Copilot licence, for `COPILOT_GITHUB_TOKEN`.
- [ ] Run the `gh secret set` commands Claude Code provides for `SWAGGER_API_KEY`, `COPILOT_GITHUB_TOKEN` and `AUTOFIX_APP_PRIVATE_KEY`.
- [ ] Approve the `production` environment deployment during dry run 2.

## Definition of done

The handoff is complete when all of these hold:

- [ ] Every file in “Files to create” exists on `ci/swagger-design-first` and meets its “Done when” condition.
- [ ] All Phase 3 local tests pass, with output shown.
- [ ] Repository variables, the `production` environment and the `main` ruleset are configured.
- [ ] Dry run 1 (PR path) and dry run 2 (release path) behave as expected against the sandbox, with run URLs.
- [ ] The auto-fix stops after two attempts, and a code-only change skips publishing.
- [ ] No secret appears in any commit, log or file.

When finished, Claude Code reports back in this shape:

```text
Phase 1 findings      – each question, the evidence, and what changed vs the guide
Files                 – list with one line each on what it does
Local tests           – pass/fail per test
Repo configuration    – what was set, what the user still has to do
Dry runs              – result and run URL for each
Open items            – anything unresolved, with a suggested next step
```

Any Phase 1 finding that contradicts the guide should also be fed back into the [implementation guide](https://claude.ai/artifact/4i3aL53h1eY6hYsFCq1tCT), so the two stay in step.
