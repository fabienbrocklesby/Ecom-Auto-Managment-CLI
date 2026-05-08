import { z } from "zod";
import type { ShopifyProduct } from "../shopify/types.js";

export interface DescriptionDecision {
  id: string;
  handle: string;
  title: string;
  currentDescription: string;
  newDescriptionHtml: string;
  changed: boolean;
  confidence: number;
  reason: string;
}

export interface DescriptionPlan {
  generatedAt: string;
  source: string;
  productCount: number;
  model: string;
  vibe: string;
  dryRun: boolean;
  decisions: DescriptionDecision[];
}

export const descriptionPlanSchema = z.object({
  generatedAt: z.string(),
  source: z.string(),
  productCount: z.number(),
  model: z.string(),
  vibe: z.string(),
  dryRun: z.boolean(),
  decisions: z.array(z.object({
    id: z.string(),
    handle: z.string(),
    title: z.string(),
    currentDescription: z.string(),
    newDescriptionHtml: z.string(),
    changed: z.boolean(),
    confidence: z.number(),
    reason: z.string(),
  })),
}) satisfies z.ZodType<DescriptionPlan>;

export function fallbackDescriptionDecisions(products: ShopifyProduct[], vibe: string): DescriptionDecision[] {
  return products.map((product) => {
    const newDescriptionHtml = professionalDescriptionHtml(product);
    const changed = normalizeDescription(product.description ?? "") !== normalizeDescription(newDescriptionHtml);
    return {
      id: product.id,
      handle: product.handle,
      title: product.title,
      currentDescription: product.description ?? "",
      newDescriptionHtml,
      changed,
      confidence: 0.84,
      reason: `Rule-based ${vibe} rewrite: Shopify-safe HTML, supplier noise removed, core specs retained where available.`,
    };
  });
}

export function professionalDescriptionHtml(product: ShopifyProduct): string {
  const facts = extractFacts(product);
  const intro = introForProduct(product, facts);
  const features = featuresForProduct(product, facts);
  const specs = specsForProduct(product, facts);
  const useCases = useCasesForProduct(product);

  return [
    `<p>${escapeHtml(intro)}</p>`,
    section("Key Features", features),
    section("Specifications", specs),
    useCases.length > 0 ? `<p><strong>Good for:</strong> ${escapeHtml(joinNatural(useCases))}.</p>` : "",
    `<p>Check the product photos and variant options before ordering to make sure the size, fitment, and configuration suit your vehicle or setup.</p>`,
  ]
    .filter(Boolean)
    .join("\n");
}

function introForProduct(product: ShopifyProduct, facts: ProductFacts): string {
  const title = product.title;
  const lower = title.toLowerCase();
  if (/rc truck|simulation jack|toy car/.test(`${lower} ${product.description ?? ""}`.toLowerCase())) {
    return `${title} for scale RC truck display, setup, and bench work. A small accessory for model vehicle hobby use rather than full-size vehicle lifting.`;
  }
  if (/light|strobe|tail light|marker/.test(lower)) {
    return `${title} for upgrading visibility on utes, trailers, 4WDs, and work vehicles. A practical lighting option for road, site, farm, and weekend use.`;
  }
  if (/recovery|tow|rope|hook|traction/.test(lower)) {
    return `${title} built for the recovery kit, trailer box, or ute tray. Designed for practical vehicle support when tracks, jobs, or weather get messy.`;
  }
  if (/\b(cover|tonneau|canopy|sunshade)\b/.test(lower)) {
    return `${title} for protecting your ute, trailer, or vehicle from everyday weather, dust, UV, and road grime. A clean upgrade for work and weekend setups.`;
  }
  if (/cargo|strap|anchor|net|chock|reflector/.test(lower)) {
    return `${title} for making load handling, towing, and trailer setup cleaner and more secure. Suits practical NZ work, farm, and weekend use.`;
  }
  if (/ladder|step|bed extender/.test(lower)) {
    return `${title} for making ute tray access and load carrying easier. A practical accessory for work vehicles, touring setups, and regular tray use.`;
  }
  return `${title} selected for practical ute, trailer, truck, and 4WD setups. Built around useful fitment, simple installation, and everyday reliability.`;
}

function featuresForProduct(product: ShopifyProduct, facts: ProductFacts): string[] {
  const lower = product.title.toLowerCase();
  const features = new Set<string>();

  if (/rc truck|simulation jack|toy car/.test(`${lower} ${product.description ?? ""}`.toLowerCase())) {
    features.add("Designed for scale RC/model truck use only.");
    features.add("Useful as a display, setup, or workshop-bench accessory for hobby builds.");
  } else {
    if (/light|strobe|tail light|marker/.test(lower)) {
      features.add("Improves vehicle visibility for work, towing, and low-light driving.");
      features.add("Suitable for common 12V/24V vehicle setups where listed.");
    }
    if (/\b(cover|tonneau|canopy)\b/.test(lower)) {
      features.add("Helps protect against dust, rain, UV, and day-to-day weather exposure.");
      features.add("Designed for ute, pickup, trailer, or vehicle storage setups.");
    }
    if (/recovery|tow|rope|hook|traction/.test(lower)) {
      features.add("Useful for recovery kits, towing setups, and off-road backup gear.");
      features.add("Keeps a practical option on hand for mud, sand, grass, or job-site use.");
    }
    if (/cargo|strap|anchor|net|chock/.test(lower)) {
      features.add("Helps keep gear, wheels, or loads controlled during transport.");
      features.add("Suited to ute trays, trailers, flat decks, workshops, and farm vehicles.");
    }
    if (/ladder|step|bed extender/.test(lower)) {
      features.add("Makes tray access, loading, or carrying longer items more convenient.");
      features.add("Useful for trade, touring, camping, and general ute work.");
    }
    if (/reflect/.test(lower)) {
      features.add("Adds high-visibility warning detail for trailers, gates, trucks, and roadside use.");
    }
    if (/lock/.test(lower)) {
      features.add("Adds a simple extra layer of security for trailers and towing gear.");
    }
  }
  if (facts.material && !isNoisyFact(`Material: ${facts.material}`) && isCleanShortFact(facts.material)) {
    features.add(`Made from ${facts.material}.`);
  }
  if (facts.packageIncludes && !isNoisyFact(`Package includes: ${facts.packageIncludes}`) && isCleanShortFact(facts.packageIncludes)) {
    features.add(`Package includes: ${facts.packageIncludes}.`);
  }

  features.add("Practical fitment note: check dimensions, mounting points, and variant options before ordering.");
  return [...features].slice(0, 5);
}

function specsForProduct(product: ShopifyProduct, facts: ProductFacts): string[] {
  const specs = new Set<string>();
  for (const labelled of facts.labelledSpecs ?? []) {
    if (isDisplayableSpec(labelled)) specs.add(labelled);
  }
  const hasLabelledSpecs = (facts.labelledSpecs ?? []).length > 0;
  if (!hasLabelledSpecs && facts.size && !hasLabel(specs, "Size")) specs.add(`Size: ${facts.size}`);
  if (facts.voltage && !hasLabel(specs, "Voltage")) specs.add(`Voltage: ${facts.voltage}`);
  if (!hasLabelledSpecs && facts.material && !hasLabel(specs, "Material")) specs.add(`Material: ${facts.material}`);
  if (!hasLabelledSpecs && facts.colour && !hasLabel(specs, "Colour")) specs.add(`Colour: ${facts.colour}`);
  if (!hasLabelledSpecs && facts.fitment && !hasLabel(specs, "Fitment")) specs.add(`Fitment: ${facts.fitment}`);
  if (!hasLabelledSpecs && facts.rating && !hasLabel(specs, "Rating/load")) specs.add(`Rating/load: ${facts.rating}`);
  if (facts.packageIncludes && !hasLabel(specs, "Included")) specs.add(`Included: ${facts.packageIncludes}`);
  const options = variantOptions(product);
  if (options) specs.add(`Options: ${options}`);
  return [...specs].filter(isDisplayableSpec).slice(0, 8);
}

function useCasesForProduct(product: ShopifyProduct): string[] {
  const lower = `${product.title} ${product.productType ?? ""} ${product.tags.join(" ")}`.toLowerCase();
  if (/rc truck|simulation jack|toy car/.test(`${lower} ${product.description ?? ""}`.toLowerCase())) return ["RC model setups"];
  const uses = new Set<string>();
  if (/ute|pickup|tray|tonneau|bed/.test(lower)) uses.add("utes and tray setups");
  if (/4wd|recovery|off.?road|mud|sand/.test(lower)) uses.add("4WD and recovery kits");
  if (/trailer|tow|coupler|7-pin|tail light|reflector/.test(lower)) uses.add("trailers and towing");
  if (/truck|air|volvo|nox/.test(lower)) uses.add("truck and workshop use");
  if (/camp|rv|camper|canopy/.test(lower)) uses.add("camping and touring setups");
  if (/light|strobe|marker/.test(lower)) uses.add("work vehicles and low-light visibility");
  return [...uses].slice(0, 4);
}

interface ProductFacts {
  labelledSpecs?: string[];
  size?: string;
  voltage?: string;
  material?: string;
  colour?: string;
  fitment?: string;
  rating?: string;
  packageIncludes?: string;
}

function extractFacts(product: ShopifyProduct): ProductFacts {
  const text = cleanSupplierText(`${product.title}. ${product.description ?? ""}`);
  const labelledSpecs = extractLabelledSpecs(text);
  return {
    labelledSpecs,
    size: findFirst(text, [
      /\b(?:size|length|dimensions?)[:\s]+([^.;\n]{2,90})/i,
      /\b(\d+(?:\.\d+)?\s?(?:cm|mm|m|inch|in|ft|")\s?(?:x|\/|-|to)?\s?\d*(?:\.\d+)?\s?(?:cm|mm|m|inch|in|ft|")?[^.;,\n]{0,60})/i,
    ]),
    voltage: findFirst(text, [/\b(12V\/24V|12V ?\/ ?24V|24V|12V)\b/i]),
    material: findFirst(text, [/\bmaterial(?: type)?[:\s]+([^.;\n]{2,70})/i, /\bmade of ([^.;\n]{2,70})/i]),
    colour: findFirst(text, [/\bcolou?r[:\s]+([^.;\n]{2,50})/i]),
    fitment: findFirst(text, [/\bfit(?:ment)?(?: for|s for|:) ?([^.;\n]{2,120})/i, /\breplacement for ([^.;\n]{2,120})/i]),
    rating: findFirst(text, [/\b(\d+(?:,\d+)?\s?(?:lb|lbs|kg|ton|tons|tonne|tonnes|t)\b[^.;,\n]{0,40})/i]),
    packageIncludes: findFirst(text, [/\bpackage includes?[:\s]+([^.;\n]{2,100})/i, /\bpacking list[:\s]+([^.;\n]{2,100})/i]),
  };
}

const SPEC_LABELS = [
  "Quantity",
  "Size",
  "Length",
  "Power",
  "Beam",
  "Lens",
  "Body",
  "Voltage",
  "Rating",
  "Mounts",
  "Mount",
  "Material",
  "Colour",
  "Color",
  "Style",
  "LEDs",
  "Functions",
  "Fitment",
  "Package",
  "Package Includes",
  "Packing List",
  "Load",
  "Operation",
];

function extractLabelledSpecs(text: string): string[] {
  const specs: string[] = [];
  const labels = SPEC_LABELS.join("|");
  for (const label of SPEC_LABELS) {
    const pattern = new RegExp(`\\b${escapeRegex(label)}\\s*:\\s*([\\s\\S]{2,160}?)(?=\\b(?:${labels})\\s*:|$)`, "i");
    const match = text.match(pattern);
    if (!match?.[1]) continue;
    const value = tidyFact(match[1]);
    const normalizedLabel = label === "Color" ? "Colour" : label;
    const spec = `${normalizedLabel}: ${value}`;
    if (value && !isNoisyFact(value) && spec.length <= 125) specs.push(spec);
  }
  return [...new Set(specs)].slice(0, 5);
}

function findFirst(text: string, patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const raw = match?.[1] ?? match?.[0];
    const value = raw ? tidyFact(raw) : "";
    if (value && !isNoisyFact(value)) return value;
  }
  return undefined;
}

function cleanSupplierText(value: string): string {
  return value
    .replace(/SPECIFICATIONS/gi, " ")
    .replace(/Brand Name:\s*NONE/gi, " ")
    .replace(/Origin:\s*Mainland China/gi, " ")
    .replace(/High-concerned chemical:\s*None/gi, " ")
    .replace(/Choice:\s*yes/gi, " ")
    .replace(/semi_Choice:\s*yes/gi, " ")
    .replace(/Welcome to .*?Store/gi, " ")
    .replace(/Dear buyer.*$/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tidyFact(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\bChina Mainland\b/gi, "")
    .replace(/\bMainland China\b/gi, "")
    .replace(/\bsemi_\b/gi, "")
    .replace(/\bitem transfer\b/gi, "load transfer")
    .replace(/\b(?:Package Includes?|Package include|Packing List|Weight|Characteristics|Applicable models|Special Features|Product shape|Type|Wire|Fasteners|Plug|Pattern|Style|High|Wide|Item|Model|Distance between|Includes?|Packaged)\b:?.*$/i, "")
    .replace(/(?:Best for|Package|Item|Weight|Suitable for|Picku|FordCar|Car applied).*$/i, "")
    .replace(/(?:height|thickness|distance between).*$/i, "")
    .replace(/(?:note|dear buyer|welcome).*$/i, "")
    .replace(/[,;:.-]+$/g, "")
    .trim();
}

function isNoisyFact(value: string): boolean {
  return (
    /^(none|yes|no|mainland china|china mainland|available|avaliable)$/i.test(value) ||
    /customer service|follow the store|5-star|picture customer|looking for|and wattage|colour: difference|color: difference|model number|semi_|truck partssemi|size: is up to|most pink-up|package weight|highinstallation|volta$|material:.*size:|size:.*volta|font|#|==|dropshipping|hign|noneMaterial|color:|colour:|sales unit|usage:|item type|item weight|item width|item height|model name|many questions|depond|notice|update|alien|customized services|allowed within the normal range|\b\d+px\b|\bpx\b|product name|ragner|trtion|packing list|package include|characteristics|applicable models|as shown|before purchasing|for at least|away\)|trucks \(|\bwire\b|product shape|special features|without retail|distance between|fixing holes|single retractable|nitrogen|db15|main unit|freezin|\bcan\s+[a-z]?\b|\bto\s*$|\bfo\s*$|cmPackage|inWeight|Item|\bMade of\b$|FordCar|Car applied|\bStyle:|trailer hitch lock|product box|identical keys|aluminum alloy ant/i.test(
      value,
    ) ||
    /[^\x00-\x7F]/.test(value) ||
    value.length > 130
  );
}

function variantOptions(product: ShopifyProduct): string {
  const options = new Set<string>();
  for (const variant of product.variants.slice(0, 10)) {
    if (variant.title && variant.title !== "Default Title") options.add(cleanVariantOption(variant.title));
    for (const option of variant.selectedOptions) {
      if (option.value && option.value !== "Default Title") options.add(cleanVariantOption(option.value));
    }
  }
  return [...options]
    .filter((option) => option.length > 0 && !/china mainland|cn|default|option\s+\d/i.test(option))
    .filter((option) => !isNoisyFact(option))
    .slice(0, 8)
    .join(", ");
}

function section(title: string, items: string[]): string {
  if (items.length === 0) return "";
  return `<h3>${escapeHtml(title)}</h3>\n<ul>\n${items.map((item) => `  <li>${escapeHtml(item)}</li>`).join("\n")}\n</ul>`;
}

function hasLabel(specs: Set<string>, label: string): boolean {
  return [...specs].some((spec) => spec.toLowerCase().startsWith(`${label.toLowerCase()}:`));
}

function joinNatural(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isCleanShortFact(value: string): boolean {
  return (
    value.length <= 70 &&
    !/[#:={}]/.test(value) &&
    !/^(?:made of|made from)$/i.test(value) &&
    !/\b(?:item|model|package|font|choice|origin|which|resistant|practical|suitable|best for|only)\b/i.test(value) &&
    !isNoisyFact(value)
  );
}

function isDisplayableSpec(spec: string): boolean {
  const value = spec.replace(/^[^:]+:\s*/, "");
  if (!value || isNoisyFact(spec) || isNoisyFact(value)) return false;
  if (/^(Size|Length|Material|Fitment):\s*(away|before|for|as shown|trucks|with|of)\b/i.test(spec)) return false;
  if (/^(Size|Length):\s*\d{1,4}$/i.test(spec)) return false;
  if (/^Size:\s*(?:\d{1,2}|Length:|.*\b(item|model year|pickup trucks|package|weight|suitable for)\b)/i.test(spec)) return false;
  if (/^Size:\s*[a-z\s]+$/i.test(spec)) return false;
  if (/^Material:\s*.*\b(which|resistant|practical|durable and can|anti|only)\b/i.test(spec)) return false;
  if (/^Included:\s*.*(?:without retail package|main unit|test cable|cigarette lighter)/i.test(spec)) return false;
  return spec.length <= 125;
}

function cleanVariantOption(value: string): string {
  return value
    .replace(/\b(\d+)\s*pcs?\b/gi, "$1 pack")
    .replace(/\s*\/\s*/g, " / ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDescription(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|quot|lt|gt);/g, " ")
    .replace(/[^a-z0-9]+/gi, " ")
    .toLowerCase()
    .trim();
}
