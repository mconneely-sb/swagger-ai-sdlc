// Finds the Portal product by name (creating it if missing), makes sure it has an API
// reference entry for this spec version, then publishes the product.
//
// Checked against @smartbear/mcp 0.45.0 (Phase 1, check 6):
// - list_portal_products / list_portal_product_sections / list_table_of_contents return { page, items }.
// - API reference entries are pinned to one version:
//   content { type: "apiUrl", url: ".../apis/{org}/{api}/{version}/swagger.json", apiSpec }.
//   A versionless URL 404s, and there is no tool to update an entry, so each version gets its own.
// - create_portal_product: slug 3-22 chars; create_table_of_contents: title 3-40, slug 3-22.
// The create responses were not exercised in Phase 1 (they write); the ID is read defensively
// and the job fails if it can't be found.
import { existsSync, readFileSync, appendFileSync } from "node:fs";
import { openSwaggerSession } from "./mcp-call.mjs";

const specPath = process.argv[2] ?? "openapi.yaml";
const env = (k, d) => process.env[k] || d;
const org = env("SWAGGER_ORG", "MConneely");
const apiName = process.env.SWAGGER_API_NAME;
const portal = env("PORTAL_NAME", "mconneely");
const productName = env("PORTAL_PRODUCT_NAME", "swagger-ai-sdlc-product");
const productSlug = env("PORTAL_PRODUCT_SLUG", "swagger-ai-sdlc");
const preview = env("PORTAL_PREVIEW", "true") !== "false"; // preview unless explicitly turned off

if (!apiName) throw new Error("SWAGGER_API_NAME is not set");
if (!existsSync(specPath)) {
  console.log(`No ${specPath}; nothing to publish to the Portal.`);
  process.exit(0);
}

// The workflow passes SPEC_VERSION / SPEC_TITLE / SPEC_FORMAT read with yq. Without them,
// fall back to a light scan of the top of the file (no YAML dependency). Values may be quoted.
const specText = readFileSync(specPath, "utf8");
const field = (re) => specText.match(re)?.[1]?.trim().replace(/^['"]|['"]$/g, "");
const infoBlock = specText.match(/^info:\s*\n((?:[ \t]+.*\n?)*)/m)?.[1] ?? "";
const infoField = (k) => infoBlock.match(new RegExp(`^ {2}${k}:\\s*(.+)$`, "m"))?.[1]?.trim().replace(/^['"]|['"]$/g, "");
const version = process.env.SPEC_VERSION || infoField("version");
const title = process.env.SPEC_TITLE || infoField("title") || apiName;
const oas = process.env.SPEC_FORMAT ? null : field(/^openapi:\s*(.+)$/m);
const asyncapi = process.env.SPEC_FORMAT ? null : field(/^asyncapi:\s*(.+)$/m);
if (!version) throw new Error(`Could not read info.version from ${specPath}`);
const apiSpec = process.env.SPEC_FORMAT
  || (oas ? `openapi-${oas}` : asyncapi ? `asyncapi-${asyncapi}` : null);

const items = (text) => {
  const d = JSON.parse(text);
  return Array.isArray(d) ? d : d.items ?? [];
};
const idOf = (text) => {
  const d = JSON.parse(text);
  return d.id ?? d.item?.id ?? d.data?.id ?? d.product?.id ?? null;
};
const clip = (s, n) => (s.length > n ? s.slice(0, n) : s);

const s = await openSwaggerSession();
try {
  // 1. Find or create the product
  let product = items(await s.call("list_portal_products", { portalId: portal }))
    .find((p) => p.name === productName);
  let productId = product?.id;
  if (productId) {
    console.log(`Found product "${productName}" (${productId}).`);
  } else {
    const created = await s.call("create_portal_product", {
      portalId: portal,
      type: "new",
      name: productName,
      slug: productSlug,
      description: clip(`API reference for ${title}`, 110),
      public: false,
    });
    productId = idOf(created);
    if (!productId) throw new Error(`create_portal_product returned no id: ${created}`);
    console.log(`Created product "${productName}" (${productId}).`);
  }

  // 2. Make sure there is an API reference entry for this version
  const sections = items(await s.call("list_portal_product_sections", { productId }));
  if (sections.length === 0) throw new Error(`Product ${productId} has no sections to hold the API reference`);
  const section = sections[0];

  const url = `https://api.swaggerhub.com/apis/${org}/${apiName}/${version}/swagger.json`;
  const walk = (nodes, out = []) => {
    for (const n of nodes) { out.push(n); walk(n.children ?? [], out); }
    return out;
  };
  const toc = walk(items(await s.call("list_table_of_contents", { sectionId: section.id })));
  const existing = toc.find((e) => e.content?.type === "apiUrl" && e.content.url === url);
  if (existing) {
    console.log(`API reference for ${version} already present (${existing.slug}).`);
  } else {
    const slug = clip(`v-${version}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"), 22);
    await s.call("create_table_of_contents", {
      sectionId: section.id,
      type: "new",
      title: clip(`${title} v. ${version}`, 40),
      slug: slug.length >= 3 ? slug : `${slug}-api`,
      order: toc.length,
      parentId: null,
      content: { type: "apiUrl", url, apiSpec },
    });
    console.log(`Added API reference ${url} to section "${section.slug}".`);
  }

  // 3. Publish
  await s.call("publish_portal_product", { productId, preview });
  const msg = `Published Portal product "${productName}" (${productId}) ${preview ? "as preview" : "live"} with ${apiName} ${version}.`;
  console.log(msg);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, msg + "\n");
} finally {
  await s.close();
}
