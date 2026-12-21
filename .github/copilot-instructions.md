# API work in this repository

This is a design-first API. Once `openapi.yaml` exists at the repo root, it is the contract
and the source of truth. The repo starts without it: the first API change creates it.
Swagger org: `MConneely` (default). API name: `Sandbox-AI-API` (sandbox; switches to
`swagger-ai-sdlc` at go-live).

The Swagger MCP tools are named `swagger_<tool>`.

## When asked to add or change the API
1. Change the contract first, never the code first.
   - No `openapi.yaml` yet, API already in Studio: fetch it with `swagger_get_api_definition`
     (owner `MConneely`, the API name above, the current default version, `format: "text"`).
     The result is JSON: write the value of its `definition` field to `openapi.yaml`,
     not the whole response.
   - No `openapi.yaml` yet, new API: use `swagger_create_api_from_prompt`, then fetch the
     result as above and write it to `openapi.yaml`.
   - Existing `openapi.yaml`: edit it, then save it with `swagger_create_or_update_api`.
2. Increase `info.version` (semver) whenever `openapi.yaml` changes. Never reuse a version:
   published Studio versions are read-only (`Sandbox-AI-API` 1.0.0 is already published).
3. Run `swagger_validate_api` and `swagger_scan_api_standardization` (orgName `MConneely`)
   on the file. Fix every Critical finding (see "Fixing findings" below), and fix Warnings
   where the change is small.
4. Read the saved definition back with `swagger_get_api_definition` and implement
   exactly that contract: paths, parameters, schemas, status codes, error format.
5. Add tests that call every new or changed operation and validate responses
   against `openapi.yaml`.
6. Never publish anything to Swagger Studio or Swagger Portal. CI does that after merge.

## Fixing findings
- Each finding is `{ line, description, severity }`; the description starts with the rule
  name, e.g. `operation-operationId -> Operation must have "operationId".`
- Make the smallest change that fixes each finding. Don't regenerate the spec.
- Edit `openapi.yaml` in the repo first; it is the source of truth.
- To keep the Studio draft in step, apply the same edits with `swagger_patch_api`:
  fetch the source with `swagger_get_api_definition` (format: text, no `resolved`
  or `flatten`), and anchor each `oldString` on a unique key such as a path or
  `operationId`. Don't add an edit for `info.version`.
- Only use `swagger_standardize_api` for large clean-ups, always with `newVersion`,
  and copy the result back into `openapi.yaml`.
- Re-run the scan, update the code if the contract changed, and push.
