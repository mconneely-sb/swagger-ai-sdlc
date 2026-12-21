#!/usr/bin/env bash
# Saves the spec to Swagger Studio as a private version, marks it Published and makes it
# the default. Writes published=true|false and version=<v> to $GITHUB_OUTPUT.
# Endpoints checked against api.swaggerhub.com: GET .../{version}/settings/lifecycle returns
# {"published":true|false} (404 for an unknown version); GET .../settings/default returns {"version":"x"}.
set -euo pipefail
: "${SWAGGER_ORG:?}" "${SWAGGER_API_NAME:?}" "${SWAGGER_API_KEY:?}"
spec="${1:-openapi.yaml}"
out="${GITHUB_OUTPUT:-/dev/null}"

if [ ! -f "$spec" ]; then
  echo "No $spec in the repo yet; nothing to publish."
  echo "published=false" >> "$out"; exit 0
fi

BASE="https://api.swaggerhub.com/apis/${SWAGGER_ORG}/${SWAGGER_API_NAME}"
AUTH=(-H "Authorization: ${SWAGGER_API_KEY}")
VERSION=$(yq '.info.version' "$spec")
echo "version=$VERSION" >> "$out"

state=$(curl -sS "${AUTH[@]}" "$BASE/$VERSION/settings/lifecycle" || true)
if grep -q '"published"[[:space:]]*:[[:space:]]*true' <<<"$state"; then
  echo "Version $VERSION is already published; nothing to do."
  echo "published=false" >> "$out"; exit 0
fi

# 1. Save the merged spec (overwrites the agent's unpublished draft of this version)
curl -fsS -o /dev/null -X POST "${AUTH[@]}" -H "Content-Type: application/yaml" \
  --data-binary "@$spec" "$BASE?isPrivate=true&force=true"

# 2. Publish (makes the version read-only)
curl -fsS -o /dev/null -X PUT "${AUTH[@]}" -H "Content-Type: application/json" \
  -d '{"published":true}' "$BASE/$VERSION/settings/lifecycle"

# 3. Make it the default version shown in Studio
curl -fsS -o /dev/null -X PUT "${AUTH[@]}" -H "Content-Type: application/json" \
  -d "{\"version\":\"$VERSION\"}" "$BASE/settings/default"

echo "Published $SWAGGER_ORG/$SWAGGER_API_NAME $VERSION (private)"
echo "published=true" >> "$out"
