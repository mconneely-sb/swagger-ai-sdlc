import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { callSwaggerTool } from "./mcp-call.mjs";

const specPath = process.argv[2] ?? "openapi.yaml";
const orgName = process.env.SWAGGER_ORG || "MConneely";
// Severities that fail the check, matched case-insensitively against countsBySeverity keys.
// The org's rules report most violations as Warning; only schema-level problems are Critical.
const BLOCKING_LABELS = (process.env.BLOCKING_SEVERITIES ?? "Critical")
  .split(",").map((s) => s.trim()).filter(Boolean);
const BLOCKING = BLOCKING_LABELS.map((s) => s.toLowerCase());

function finish(body, failed, log) {
  writeFileSync("governance-comment.md", body);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, body + "\n");
  if (log) console.log(log);
  process.exit(failed ? 1 : 0);
}

// No spec yet: the repo starts empty and Copilot creates openapi.yaml in the first API PR.
// Pass, so the required check still reports on PRs that don't add an API.
if (!existsSync(specPath)) {
  finish(
    [
      "<!-- swagger-governance -->",
      "## Swagger governance: passed (no spec yet)",
      `\`${specPath}\` does not exist in this branch, so there was nothing to scan.`,
    ].join("\n"),
    false,
    `No ${specPath}; skipping scan.`,
  );
}

let raw = "";
let callError = null;
try {
  raw = await callSwaggerTool("scan_api_standardization", {
    orgName,
    definition: readFileSync(specPath, "utf8"),
  });
} catch (err) {
  callError = err.message; // isError results (bad org, invalid YAML, empty file) land here
}

// Result shape (checked against @smartbear/mcp 0.45.0):
// { validation: [{ line, description, severity }], count, countsBySeverity: { Warning: n, Critical: n } }
let data = null;
try { data = JSON.parse(raw); } catch { /* handled below */ }

const counts = data?.countsBySeverity;
const parsed = !callError && !!counts && typeof counts === "object" && Number.isFinite(data.count);
const blockingCount = parsed
  ? Object.entries(counts)
      .filter(([sev]) => BLOCKING.includes(sev.toLowerCase()))
      .reduce((n, [, c]) => n + Number(c), 0)
  : NaN;
const failed = !parsed || blockingCount > 0; // fail closed if the result can't be read

const findings = Array.isArray(data?.validation) ? data.validation : [];
const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
const rows = findings
  .map((f) => `| ${esc(f.severity)} | ${esc(f.line)} | ${esc(f.description)} |`)
  .join("\n");

let summary;
if (callError) summary = `The scan call failed, so the check failed closed: ${esc(callError)}`;
else if (!parsed) summary = "The scan result could not be parsed, so the check failed closed. Raw output is in the job log.";
else {
  const bySev = Object.entries(counts).map(([s, c]) => `${s}: ${c}`).join(", ") || "none";
  summary = `${data.count} findings (${bySev}). Blocking: ${BLOCKING_LABELS.join(", ")}.`;
}

const body = [
  "<!-- swagger-governance -->",
  `## Swagger governance: ${failed ? "failed" : "passed"}`,
  summary,
  rows ? `\n| Severity | Line | Finding |\n| --- | --- | --- |\n${rows}` : "",
  failed
    ? `\nThe auto-fix job will try to correct \`${specPath}\`. If it can't, comment \`@copilot fix the Swagger governance findings in this PR\`.`
    : "",
].join("\n");

finish(body, failed, callError ?? raw);
