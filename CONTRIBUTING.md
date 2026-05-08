# Contributing

This project uses pnpm and a compiled TypeScript CLI.

## Local Workflow

```bash
pnpm install
pnpm check
pnpm test
pnpm build
```

Use `pnpm dev -- <command>` while developing command behavior. Public docs should show `shopify-catalog <command>` unless they are specifically explaining development.

## Release Checks

Before publishing or opening a release PR:

```bash
pnpm check
pnpm test
pnpm build
pnpm pack --dry-run
```

Review the dry-run package contents. The package should contain compiled runtime files, README, LICENSE, and `.env.example`, not local data, reports, tests, source, or secrets.

## Code Style

Prefer small modules, clear names, typed boundaries, and tests over comments. Keep Shopify mutations plan-first and guarded by explicit confirmation flags.
