# Shopify Catalog Automation

A plan-first CLI for cleaning up Shopify product catalogs. It helps turn rough supplier imports into more trustworthy listings by planning title rewrites, description rewrites, pricing updates, image cleanup, duplicate removal, and product exports before anything is written back to Shopify.

The tool is deliberately boring where it matters: small Node/TypeScript codebase, Commander commands, explicit `.env` configuration, JSON plans you can inspect, and confirmation flags for Shopify mutations.

## Requirements

- Node.js 22.18 or newer
- pnpm 10 or newer
- A Shopify custom app Admin API access token
- Optional OpenAI API key for AI-assisted title, description, duplicate, and image review workflows

## Install

```bash
pnpm install
pnpm build
```

For local development as a real command:

```bash
pnpm add -g .
shopify-catalog --help
```

If pnpm has not been configured for global binaries yet, run `pnpm setup` first and restart your shell.

For source-level development without global installation:

```bash
pnpm dev -- --help
pnpm dev -- products list --added-today
```

## Configuration

Create `.env` from `.env.example`:

```bash
cp .env.example .env
```

Supported variables are intentionally narrow:

```bash
SHOPIFY_ADMIN_API_DOMAIN=your-store.myshopify.com
SHOPIFY_ADMIN_API_ACCESS_TOKEN=shpat_...
SHOPIFY_ADMIN_API_VERSION=2026-04
OPENAI_API_KEY=sk-...
```

`SHOPIFY_ADMIN_API_DOMAIN` and `SHOPIFY_ADMIN_API_ACCESS_TOKEN` are required for live Shopify commands. `SHOPIFY_ADMIN_API_VERSION` defaults to `2026-04`. `OPENAI_API_KEY` is optional; commands with deterministic fallbacks can still produce conservative plans without it.

Check configuration without printing secrets:

```bash
shopify-catalog doctor
```

## First Safe Run

Start with a read-only command:

```bash
shopify-catalog products list --added-today
```

Then run a planner:

```bash
shopify-catalog titles rewrite --added-today --out reports/title-plan.json
```

Open the generated JSON plan and review the proposed changes. Apply only when satisfied:

```bash
shopify-catalog titles rewrite --added-today --out reports/title-plan.json --confirm-update
```

## Common Commands

List or export products:

```bash
shopify-catalog products list --added-today
shopify-catalog products export --query "status:active" --out data/products.json
```

Rewrite titles:

```bash
shopify-catalog titles rewrite --added-today
shopify-catalog titles rewrite --added-today --confirm-update
```

Rewrite descriptions:

```bash
shopify-catalog descriptions rewrite --added-today
shopify-catalog descriptions rewrite --added-today --confirm-update
```

Plan cost-aware pricing:

```bash
shopify-catalog pricing update --query "status:active" --limit 100
shopify-catalog pricing update --query "status:active" --limit 100 --confirm-update
```

Review supplier-looking images:

```bash
shopify-catalog images clean --added-today
shopify-catalog images clean --added-today --confirm-delete
```

Find duplicate imports from a Shopify bulk JSONL export:

```bash
shopify-catalog dedupe analyze --input fixtures/bulk-sample.jsonl --out reports/dedupe-plan.json
shopify-catalog dedupe delete --plan reports/dedupe-plan.json --confirm-delete
```

## Product Selection

Live commands share product selectors:

```bash
--added-today
--added-since 2026-05-08
--added-before 2026-05-09
--query "status:active vendor:Acme"
--all --limit 250
```

Date shortcuts use `Pacific/Auckland` by default. Override with `--timezone`.

## Plan And Apply

Every destructive workflow follows the same shape:

1. Select products from Shopify or `--input`.
2. Write a JSON plan to `reports/`.
3. Review the plan.
4. Apply with `--confirm-update` or `--confirm-delete`.

Apply commands also validate plan JSON before talking to Shopify, so malformed or wrong-shape plan files fail early.

## Safety

- Shopify writes require explicit confirmation flags.
- Product and image deletion commands are separate from analysis commands.
- Image cleanup keeps at least one image per product by default.
- `doctor` reports whether secrets are configured without printing secret values.
- The CLI accepts one Shopify auth contract: `SHOPIFY_ADMIN_API_ACCESS_TOKEN`.

## Development

```bash
pnpm install
pnpm check
pnpm test
pnpm build
pnpm pack --dry-run
```

The package publishes compiled runtime files from `dist/`, plus `README.md`, `LICENSE`, and `.env.example`.
