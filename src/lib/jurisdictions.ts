/**
 * Jurisdiction classification for Mexican legal codes.
 * Maps database jurisdiction values to display tiers and labels.
 */

export type JurisdictionTier = "federal" | "estatal" | "municipal";

export const JURISDICTION_TIER_LABELS: Record<JurisdictionTier, string> = {
  federal: "Federal",
  estatal: "Estatal (BC)",
  municipal: "Municipal",
};

export const JURISDICTION_TIER_ORDER: JurisdictionTier[] = [
  "federal",
  "estatal",
  "municipal",
];

// Map of DB jurisdiction values to short labels for badges
export const JURISDICTION_SHORT: Record<string, string> = {
  federal: "Federal",
  bc: "BC",
  municipal_tj: "Tijuana",
  municipal_mxl: "Mexicali",
  municipal_tec: "Tecate",
  municipal_ens: "Ensenada",
  municipal_sf: "San Felipe",
  municipal_sq: "San Quintin",
  municipal_ros: "Rosarito",
};

export function getJurisdictionTier(jurisdiction: string): JurisdictionTier {
  if (jurisdiction === "federal") return "federal";
  if (jurisdiction === "bc") return "estatal";
  return "municipal";
}

export function getJurisdictionShortLabel(jurisdiction: string): string {
  return JURISDICTION_SHORT[jurisdiction] ?? jurisdiction;
}
