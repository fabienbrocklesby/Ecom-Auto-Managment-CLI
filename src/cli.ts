#!/usr/bin/env node
import { config } from "dotenv";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Command } from "commander";
import { makeDescriptionsCommand } from "./commands/descriptions.js";
import { makeDedupeCommand } from "./commands/dedupe.js";
import { makeImagesCommand } from "./commands/images.js";
import { makePricingCommand } from "./commands/pricing.js";
import { makeProductsCommand } from "./commands/products.js";
import { makeTitlesCommand } from "./commands/titles.js";
import { envStatus } from "./config/env.js";

export function createProgram(): Command {
  const program = new Command()
    .name("shopify-catalog")
    .description("Shopify catalog automation CLI")
    .version("0.1.0");

  program
    .command("doctor")
    .description("Check local configuration without printing secrets.")
    .action(() => {
      config({ quiet: true });
      const status = envStatus();
      console.log(JSON.stringify(
        {
          ok: status.ok,
          envPath: status.envPath,
          required: status.required,
          optional: status.optional,
          shopifyAdminApiVersion: status.shopifyAdminApiVersion,
        },
        null,
        2,
      ));
      if (!status.ok) process.exitCode = 1;
    });

  program.addCommand(makeDedupeCommand());
  program.addCommand(makeProductsCommand());
  program.addCommand(makeTitlesCommand());
  program.addCommand(makeDescriptionsCommand());
  program.addCommand(makePricingCommand());
  program.addCommand(makeImagesCommand());

  return program;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  createProgram().parseAsync().catch((error: unknown) => {
    console.error((error as Error).message);
    process.exitCode = 1;
  });
}
