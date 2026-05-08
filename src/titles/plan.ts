import { z } from "zod";
import type { ShopifyProduct } from "../shopify/types.js";

export interface TitleDecision {
  id: string;
  handle: string;
  currentTitle: string;
  newTitle: string;
  changed: boolean;
  confidence: number;
  reason: string;
}

export interface TitlePlan {
  generatedAt: string;
  source: string;
  productCount: number;
  model: string;
  vibe: string;
  dryRun: boolean;
  decisions: TitleDecision[];
}

export const titlePlanSchema = z.object({
  generatedAt: z.string(),
  source: z.string(),
  productCount: z.number(),
  model: z.string(),
  vibe: z.string(),
  dryRun: z.boolean(),
  decisions: z.array(z.object({
    id: z.string(),
    handle: z.string(),
    currentTitle: z.string(),
    newTitle: z.string(),
    changed: z.boolean(),
    confidence: z.number(),
    reason: z.string(),
  })),
}) satisfies z.ZodType<TitlePlan>;

export function fallbackTitleDecisions(products: ShopifyProduct[], vibe: string): TitleDecision[] {
  return products.map((product) => {
    const newTitle = professionalTitle(product);
    const changed = normalizeForCompare(newTitle) !== normalizeForCompare(product.title);
    return {
      id: product.id,
      handle: product.handle,
      currentTitle: product.title,
      newTitle,
      changed,
      confidence: changed ? 0.86 : 0.99,
      reason: changed
        ? `Rule-based ${vibe} rewrite: removed supplier filler and kept the core item/specs.`
        : "Already matches the configured retail title style.",
    };
  });
}

export function professionalTitle(product: ShopifyProduct): string {
  const source = `${product.title} ${product.description ?? ""}`.toLowerCase();
  const title = product.title.toLowerCase();

  if (looksProfessional(product.title)) return product.title.trim();

  const patternTitle = fromKnownPattern(source, title);
  if (patternTitle) return patternTitle;

  return compactTitle(product.title);
}

export function looksProfessional(title: string): boolean {
  const lower = title.toLowerCase();
  if (title.length > 82) return false;
  if (/(mainland china|brand name|choice:|high-concerned|professional replacement for truck)/i.test(title)) return false;
  if (
    /(truck cover all season|pickup truck against dust|truck bed tonneau cover|triangle warning reflector|tailgate ladder tailgate|tire traction mat|car trailer wheel chock|fixed pull ring|cargo tarpaulin|100000lbs|superloud|vehicles accessories)/i.test(
      title,
    )
  ) {
    return false;
  }
  if (/( for car | auto vehicle trucks| lorry train| car modification tools| car decoration| truck truck)/i.test(` ${lower} `)) {
    return false;
  }
  if (repeatedImportantWord(lower, "truck") > 2) return false;
  if (repeatedImportantWord(lower, "tailgate") > 1 && title.length > 55) return false;
  return /[a-z]/i.test(title) && title.split(/\s+/).length <= 14;
}

function fromKnownPattern(source: string, title: string): string | null {
  if (/truck cover all season.*w\/ fluorescent|car cover w\/ fluorescent/i.test(title)) {
    return "All-Weather Ute Cover with Reflective Strip";
  }
  if (/^universal truck cover all season|universal.*pickup truck against dust/i.test(title)) {
    return "Universal All-Weather Ute Cover";
  }
  if (/truck cover all season|pickup truck against dust/i.test(title)) {
    return "All-Weather Ute Cover - M/L";
  }
  if (/soft roll up truck bed tonneau.*ford|f-150 2004-2023|ranger t6t7t8t9/i.test(title)) {
    return "Ford/Ranger Soft Roll-Up Tonneau Cover";
  }
  if (/waterproof pvc soft truck bed tonneau|all pickups/i.test(title)) {
    return "Universal Soft Ute Tonneau Cover";
  }

  const rules: Array<[RegExp, string]> = [
    [/tailgate extension extended|tacoma 2005-2016.*26in/, "Tacoma Ute Bed Extender - 2005-2021"],
    [/bed extender.*tailgate extender|tailgate extension extended|pickup truck extender/, "Adjustable Ute Bed Extender"],
    [/2pc triangle warning reflector|4pcs.*2pcs/, "Triangle Warning Reflectors - 2/4 Pack"],
    [/red trailer triangle reflectors|gate posts, trailer accessories/, "Red Trailer Triangle Reflectors"],
    [/triangle warning reflector|warning reflector triangle/, "Triangle Warning Reflectors"],
    [/corner protectors.*straps|vehicle corner protector/, "Cargo Strap Corner Protectors - 2 Pack"],
    [/spare tire cover|wheel covers dust-proof/, "Trailer Spare Wheel Cover - 14-17 Inch"],
    [/4x4 truck canopy tent|pickup truck canopy/, "Aluminium Ute Canopy Tent"],
    [/wheel chock|tire stop block|parking wedges/, "Wheel Chock Blocks - Pair"],
    [/fixed pull ring|bed ring|cargo fixed hook/, "Tie-Down Anchor Rings - 10mm"],
    [/100000lbs|tow hook trailer connector|towing bars/, "Heavy Duty Recovery Tow Hook"],
    [/reflective strips night safety|red and white reflector/, "Red/White Reflective Safety Tape"],
    [/retractable sunshade curtain|sun protection heat insulation/, "Retractable Windscreen Sunshade"],
    [/rgb colorful driving lights|devil's eye/, "12V/24V LED Tail Lights - RGB"],
    [/double j-hook ratchet strap|trailer lead rope/, "Double J-Hook Ratchet Strap"],
    [/hand fuel pump|fuel transfer sucker|syphon suction/, "Manual Fuel Transfer Pump"],
    [/sliding liftable pickup truck camper|converted travel trailer/, "Lift-Up Ute Camper Trailer"],
    [/air tank air intake connector|connecting pipe for dump truck/, "Truck Air Tank Connector Pipe"],
    [/air dryer repair kit|20884121/, "Volvo Truck Air Dryer Repair Kit"],
    [/trailer hook 10 ton|load-bearing rescue trailer hook/, "10T Trailer Recovery Hook"],
    [/nox sensor tester|urea pump tester/, "NOx Sensor & Urea Pump Tester"],
    [/floor mats.*heel pad|driver floor mat/, "Heavy Duty Truck Floor Mat"],
    [/20led taillight|brake stop turn signal indicator/, "12V LED Trailer Tail Light"],
    [/folding truck bed step|anti-slip truck step/, "Folding Ute Bed Step - 2 Pack"],
    [/tailgate ladder|tailgate ladder step/, "Foldable Ute Tailgate Ladder"],
    [/elastic truck trunk net|high-strength cargo net|flexible transportation safety net/, "Elastic Ute Cargo Net"],
    [/135db loud air horn|superloud trumpet air horn/, "135dB Truck Air Horn - 12/24V"],
    [/7 pin aluminium alloy plug|towing electrics 12v connector/, "7-Pin Aluminium Trailer Plug - 12V"],
    [/tire traction mat|unstuck vehicle from snow|mud sand/, "All-Weather Tyre Traction Mats - Pair"],
    [/atypical lock trailer lock|trailer coupler lock cylinder/, "Heavy Duty Trailer Coupler Lock"],
    [/round rear lights truck 24v|position stop \/ reversing/, "24V Round LED Trailer Tail Lights"],
    [/retractable rear entry step|entry platform with anti slip/, "Retractable Rear Entry Step"],
    [/simulation jack stands|remote toy car truck/, "RC Truck Jack Stand Set"],
    [/7 pin trailer cable|seven-core line assembly/, "7-Pin Coiled Trailer Cable"],
    [/reflective warning sticker|reflective warning tape|reflective strips/, "Reflective Warning Tape - Red/White"],
  ];

  for (const [pattern, title] of rules) {
    if (pattern.test(source)) return title;
  }
  return null;
}

function compactTitle(title: string): string {
  let next = title
    .replace(/\b(Mainland China|Brand Name|Choice|High-concerned chemical|Professional Replacement)\b/gi, "")
    .replace(/\b(car|auto vehicle|lorry|train)\b/gi, "")
    .replace(/\bfor\s+(pickup\s+)?truck(s)?\b/gi, "")
    .replace(/\btruck\b(\s+\btruck\b)+/gi, "Truck")
    .replace(/[,\s]+/g, " ")
    .trim();

  next = titleCase(next);
  if (next.length > 78) {
    next = next.slice(0, 78).replace(/\s+\S*$/, "").trim();
  }
  return normalizeAcronyms(next);
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/\s+/)
    .map((word) => {
      if (/^\d/.test(word) || /^[a-z]+[0-9]+$/i.test(word)) return normalizeAcronyms(word);
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function normalizeAcronyms(value: string): string {
  return value
    .replace(/\b4wd\b/gi, "4WD")
    .replace(/\b4x4\b/gi, "4x4")
    .replace(/\bled\b/gi, "LED")
    .replace(/\brgb\b/gi, "RGB")
    .replace(/\bnox\b/gi, "NOx")
    .replace(/\brv\b/gi, "RV")
    .replace(/\bpvc\b/gi, "PVC")
    .replace(/\babs\b/gi, "ABS")
    .replace(/\b12v\b/gi, "12V")
    .replace(/\b24v\b/gi, "24V")
    .replace(/\b135db\b/gi, "135dB");
}

function normalizeForCompare(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function repeatedImportantWord(value: string, word: string): number {
  return value.split(/\b/).filter((token) => token === word).length;
}
