# Stack Research Notes

Checked on 2026-05-07.

- Commander fits this project because it is a small internal multi-command CLI with low framework overhead and strong ecosystem adoption.
- oclif is a good alternative for large, plugin-heavy CLIs. Its official site describes it as an open source framework for Node.js and TypeScript CLIs with subcommands, generated help, testing, docs, and plugins.
- Shopify's Admin GraphQL `products` query supports `created_at` filters, which lets this tool target only one NZT day or date range instead of reprocessing the whole catalog.
- Shopify's Admin GraphQL `productDelete` mutation permanently deletes products and associated product data, so this tool keeps delete execution separate from analysis and requires an explicit confirmation flag.
- OpenAI's current model guide recommends `gpt-5.5` for complex reasoning/coding and smaller models such as `gpt-5.4-mini` for lower-latency/cost work. The CLI defaults to `gpt-5.4-mini` for catalog triage and allows `--model` overrides.
- OpenAI structured outputs are used for duplicate decisions because schema adherence is important when turning AI judgment into deletion plans.

Sources:

- https://oclif.io/
- https://shopify.dev/docs/api/admin-graphql/latest/queries/products
- https://shopify.dev/docs/api/admin-graphql/latest/mutations/productDelete
- https://developers.openai.com/api/docs/models
- https://developers.openai.com/api/docs/guides/structured-outputs
