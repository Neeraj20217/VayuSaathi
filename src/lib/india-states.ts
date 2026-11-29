export interface IndianStateInfo {
  name: string;
  examples: readonly string[];
  aliases?: readonly string[];
}

/**
 * Indian states and union territories whose names are primarily regions rather than
 * single cities. City-first UTs (Delhi, Chandigarh, Puducherry) are intentionally
 * omitted so direct searches for those cities resolve normally.
 */
const INDIAN_STATES: readonly IndianStateInfo[] = [
  { name: "Andhra Pradesh", examples: ["Visakhapatnam", "Vijayawada"], aliases: ["andhra"] },
  { name: "Arunachal Pradesh", examples: ["Itanagar", "Naharlagun"], aliases: ["arunachal"] },
  { name: "Assam", examples: ["Guwahati", "Silchar"] },
  { name: "Bihar", examples: ["Patna", "Gaya"] },
  { name: "Chhattisgarh", examples: ["Raipur", "Bilaspur"], aliases: ["chattisgarh"] },
  { name: "Goa", examples: ["Panaji", "Margao", "Vasco da Gama"] },
  { name: "Gujarat", examples: ["Ahmedabad", "Surat"] },
  { name: "Haryana", examples: ["Gurugram", "Faridabad"] },
  { name: "Himachal Pradesh", examples: ["Shimla", "Dharamshala"], aliases: ["himachal"] },
  { name: "Jharkhand", examples: ["Ranchi", "Jamshedpur"] },
  { name: "Karnataka", examples: ["Bengaluru", "Mysuru"] },
  { name: "Kerala", examples: ["Kochi", "Thiruvananthapuram"] },
  { name: "Madhya Pradesh", examples: ["Bhopal", "Indore"] },
  { name: "Maharashtra", examples: ["Mumbai", "Pune"] },
  { name: "Manipur", examples: ["Imphal", "Thoubal"] },
  { name: "Meghalaya", examples: ["Shillong", "Tura"] },
  { name: "Mizoram", examples: ["Aizawl", "Lunglei"] },
  { name: "Nagaland", examples: ["Kohima", "Dimapur"] },
  { name: "Odisha", examples: ["Bhubaneswar", "Cuttack"], aliases: ["orissa"] },
  { name: "Punjab", examples: ["Ludhiana", "Amritsar"] },
  { name: "Rajasthan", examples: ["Jaipur", "Udaipur"] },
  { name: "Sikkim", examples: ["Gangtok", "Namchi"] },
  { name: "Tamil Nadu", examples: ["Chennai", "Coimbatore"], aliases: ["tamilnadu"] },
  { name: "Telangana", examples: ["Hyderabad", "Warangal"] },
  { name: "Tripura", examples: ["Agartala", "Dharmanagar"] },
  { name: "Uttar Pradesh", examples: ["Lucknow", "Kanpur"] },
  { name: "Uttarakhand", examples: ["Dehradun", "Haridwar"], aliases: ["uttaranchal"] },
  { name: "West Bengal", examples: ["Kolkata", "Siliguri"] },
  {
    name: "Andaman and Nicobar Islands",
    examples: ["Sri Vijaya Puram", "Port Blair"],
    aliases: ["andaman and nicobar", "andaman nicobar", "andaman nicobar islands"],
  },
  {
    name: "Dadra and Nagar Haveli and Daman and Diu",
    examples: ["Daman", "Silvassa"],
    aliases: ["dadra and nagar haveli", "daman and diu", "dnhdd"],
  },
  {
    name: "Jammu and Kashmir",
    examples: ["Srinagar", "Jammu"],
    aliases: ["j and k", "jk", "jammu kashmir"],
  },
  { name: "Ladakh", examples: ["Leh", "Kargil"] },
  { name: "Lakshadweep", examples: ["Kavaratti"], aliases: ["laccadives"] },
];

/**
 * City-first union territories excluded from findIndianStateMatch() so direct searches
 * resolve them as cities, but still recognized as valid state/UT qualifiers.
 */
const CITY_FIRST_UT_REGION_ALIASES: readonly [string, string][] = [
  ["delhi", "delhi"],
  ["new delhi", "delhi"],
  ["national capital territory of delhi", "delhi"],
  ["nct of delhi", "delhi"],
  ["delhi nct", "delhi"],
  ["chandigarh", "chandigarh"],
  ["puducherry", "puducherry"],
  ["pondicherry", "puducherry"],
];

function normalizeStateQuery(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/&/g, " and ")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

const STATE_LOOKUP = new Map<string, IndianStateInfo>();
const REGION_QUALIFIER_LOOKUP = new Map<string, string>();
for (const entry of INDIAN_STATES) {
  const canonicalKey = normalizeStateQuery(entry.name);
  STATE_LOOKUP.set(canonicalKey, entry);
  REGION_QUALIFIER_LOOKUP.set(canonicalKey, canonicalKey);
  for (const alias of entry.aliases ?? []) {
    const aliasKey = normalizeStateQuery(alias);
    STATE_LOOKUP.set(aliasKey, entry);
    REGION_QUALIFIER_LOOKUP.set(aliasKey, canonicalKey);
  }
}
for (const [alias, canonical] of CITY_FIRST_UT_REGION_ALIASES) {
  REGION_QUALIFIER_LOOKUP.set(normalizeStateQuery(alias), canonical);
}

/**
 * Matches a search query against Indian state or union territory names so the UI
 * can guide users toward cities without misrepresenting states as cities.
 */
export function findIndianStateMatch(query: string): IndianStateInfo | null {
  const normalized = normalizeStateQuery(query);
  if (!normalized) return null;
  return STATE_LOOKUP.get(normalized) ?? null;
}

/**
 * Resolves any Indian state or union territory name (including city-first UTs like
 * Delhi, Chandigarh, and Puducherry and provider admin1 variants) to a canonical
 * lowercase region key for state-qualifier validation.
 */
export function resolveCanonicalStateRegion(value: string): string | null {
  const normalized = normalizeStateQuery(value);
  if (!normalized) return null;
  return REGION_QUALIFIER_LOOKUP.get(normalized) ?? null;
}
