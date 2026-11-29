import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { resolveCity, searchCities } from "@/lib/server/geocoding";
import { findIndianStateMatch } from "@/lib/india-states";

const place = (id: number, name: string, extra: object = {}) => ({
  id, name, country_code: "IN", feature_code: "PPL", admin1: "Madhya Pradesh",
  latitude: 24.63427, longitude: 81.58003, ...extra,
});

afterEach(() => vi.unstubAllGlobals());

describe("Indian city search", () => {
  it("ranks the major exact match first, merges close duplicates and labels distinct namesakes", async () => {
    const capital = place(1273294, "Delhi", { admin1: "National Capital Territory of Delhi", population: 11034555 });
    const mangawan = place(10532476, "Delhi", { admin2: "Rewa", admin3: "Mangawan", admin3_id: 12686044 });
    const sirmour = place(10531612, "Delhi", {
      admin2: "Rewa", admin3: "Sirmour", admin3_id: 12686045, latitude: 24.73392, longitude: 81.32847,
    });
    const nearDuplicate = { ...mangawan, id: 10532517, latitude: 24.6444, longitude: 81.57507 };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [
      mangawan, nearDuplicate, sirmour, capital, capital,
      place(50, "Delhi Cantonment", { population: 110351 }),
    ] })));

    expect(await searchCities("Delhi")).toMatchObject([
      { id: capital.id, region: "National Capital Territory of Delhi" },
      { id: mangawan.id, region: "Madhya Pradesh", locality: "Mangawan, Rewa" },
      { id: sirmour.id, region: "Madhya Pradesh", locality: "Sirmour, Rewa" },
      { id: 50, name: "Delhi Cantonment" },
    ]);
  });

  it("preserves small settlements, qualified searches and distinct towns with no population field", async () => {
    const provider = vi.fn(async (url: URL) => {
      expect(url.searchParams.get("name")).toBe("Chanderi, Madhya Pradesh");
      expect(url.searchParams.get("countryCode")).toBe("IN");
      return Response.json({ results: [
        place(31, "Chanderi", { admin3: "Khargapur", longitude: 79.26, population: null }),
        place(32, "Chanderi", { admin3: "Chanderi", population: 33081 }),
        place(33, "Chanderi", { feature_code: "MT" }),
        place(34, "Chanderi", { country_code: "NP" }),
        { name: "Malformed result" },
      ] });
    });
    vi.stubGlobal("fetch", provider);

    expect(await searchCities("Chanderi, Madhya Pradesh")).toMatchObject([
      { id: 32, name: "Chanderi", locality: "Chanderi" },
      { id: 31, name: "Chanderi", locality: "Khargapur" },
    ]);
  });

  it("preserves the provider ID and coordinates for the air-quality lookup", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
      expect(url.searchParams.get("id")).toBe("32");
      return Response.json(place(32, "Chanderi"));
    }));
    expect(await resolveCity(32)).toEqual({
      id: 32, name: "Chanderi", region: "Madhya Pradesh", latitude: 24.63427, longitude: 81.58003,
    });
  });

  it("supports partial case-insensitive prefixes and excludes state administrative records", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [
      { id: 1270101, name: "Rajasthan", country_code: "IN", feature_code: "ADM1", admin1: "Rajasthan", latitude: 26.5, longitude: 73.8, population: 68548437 },
      place(6301043, "Rajkot Airport", { feature_code: "AIRP", admin1: "Gujarat" }),
      place(999, "Maharaja Nagar", { admin1: "Tamil Nadu", population: 5000000 }),
      place(1258932, "Rajahmundry", { admin1: "Andhra Pradesh", population: 376333 }),
      place(1258847, "Rajkot", { admin1: "Gujarat", population: 1390640 }),
    ] })));

    expect(await searchCities("raj")).toMatchObject([
      { id: 1258847, name: "Rajkot", region: "Gujarat" },
      { id: 1258932, name: "Rajahmundry", region: "Andhra Pradesh" },
      { id: 999, name: "Maharaja Nagar", region: "Tamil Nadu" },
    ]);
  });

  it("identifies Indian state and union territory names and common variants without misclassifying city-states", () => {
    expect(findIndianStateMatch("Maharashtra")?.name).toBe("Maharashtra");
    expect(findIndianStateMatch("  tamil   nadu ")?.name).toBe("Tamil Nadu");
    expect(findIndianStateMatch("Jammu & Kashmir")?.name).toBe("Jammu and Kashmir");
    expect(findIndianStateMatch("J&K")?.name).toBe("Jammu and Kashmir");
    expect(findIndianStateMatch("Chattisgarh")?.name).toBe("Chhattisgarh");
    expect(findIndianStateMatch("Andaman and Nicobar")?.name).toBe("Andaman and Nicobar Islands");
    expect(findIndianStateMatch("Goa")?.examples).toEqual(["Panaji", "Margao", "Vasco da Gama"]);
    expect(findIndianStateMatch("Raj")).toBeNull();
    expect(findIndianStateMatch("Delhi")).toBeNull();
    expect(findIndianStateMatch("Chandigarh")).toBeNull();
    expect(findIndianStateMatch("Puducherry")).toBeNull();
  });

  it("resolves Panaji/Panjim and Margao/Madgaon aliases including Goa-qualified queries", async () => {
    const panjim = place(1260607, "Panjim", {
      admin1: "Goa", feature_code: "PPLA", latitude: 15.49574, longitude: 73.82624, population: 70991,
    });
    const madgaonGoa = place(1264588, "Madgaon", {
      admin1: "Goa", latitude: 15.27501, longitude: 73.95786, population: 87650,
    });
    const madgaonMp = place(11023054, "Madgaon", {
      admin1: "Madhya Pradesh", population: null,
    });

    vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
      const name = url.searchParams.get("name");
      if (name === "Panjim") return Response.json({ results: [panjim] });
      if (name === "Madgaon") return Response.json({ results: [madgaonMp, madgaonGoa] });
      return Response.json({ results: [] });
    }));

    expect(await searchCities("Panaji")).toMatchObject([
      { id: 1260607, name: "Panjim", region: "Goa", latitude: 15.49574, longitude: 73.82624 },
    ]);
    expect(await searchCities("Panaji, Goa")).toMatchObject([
      { id: 1260607, name: "Panjim", region: "Goa" },
    ]);
    expect(await searchCities("Panjim")).toMatchObject([
      { id: 1260607, name: "Panjim", region: "Goa" },
    ]);
    expect(await searchCities("Margao")).toMatchObject([
      { id: 1264588, name: "Madgaon", region: "Goa", latitude: 15.27501, longitude: 73.95786 },
      { id: 11023054, name: "Madgaon", region: "Madhya Pradesh" },
    ]);
    expect(await searchCities("Margao, Goa")).toEqual([
      { id: 1264588, name: "Madgaon", region: "Goa", latitude: 15.27501, longitude: 73.95786 },
    ]);
    expect(await searchCities("Madgaon")).toMatchObject([
      { id: 1264588, name: "Madgaon", region: "Goa" },
      { id: 11023054, name: "Madgaon", region: "Madhya Pradesh" },
    ]);
  });

  it("excludes out-of-state homonyms when searching a state name like Goa", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [
      place(10314149, "Goa", { admin1: "Rajasthan", latitude: 24.60243, longitude: 72.72583, population: null }),
      place(10725402, "Goā", { admin1: "Himachal Pradesh", population: null }),
    ] })));

    expect(await searchCities("Goa")).toEqual([]);
  });

  it("resolves Pan-India city aliases, validates state qualifiers, and rejects conflicting states", async () => {
    const aliasFixtures: Record<string, object[]> = {
      Bengaluru: [place(1277333, "Bengaluru", { admin1: "Karnataka", population: 5104047 })],
      Mumbai: [place(1275339, "Mumbai", { admin1: "Maharashtra", population: 12691836 })],
      Kolkata: [place(1275004, "Kolkata", { admin1: "West Bengal", population: 4631392 })],
      Chennai: [place(1264527, "Chennai", { admin1: "Tamil Nadu", population: 4328063 })],
      Kochi: [place(1273874, "Kochi", { admin1: "Kerala", population: 604696 })],
      Thiruvananthapuram: [place(1254163, "Thiruvananthapuram", { admin1: "Kerala", population: 784153 })],
      Puducherry: [place(1259425, "Puducherry", { admin1: "Puducherry", population: 227411 })],
      Visakhapatnam: [place(1253102, "Visakhapatnam", { admin1: "Andhra Pradesh", population: 1063178 })],
      Gurugram: [place(1270642, "Gurugram", { admin1: "Haryana", population: 197340 })],
      Varanasi: [place(1253405, "Varanasi", { admin1: "Uttar Pradesh", population: 1164404 })],
      Vadodara: [place(1253573, "Vadodara", { admin1: "Gujarat", population: 1409476 })],
      Pune: [place(1259229, "Pune", { admin1: "Maharashtra", population: 2935744 })],
      Prayagraj: [place(1278994, "Prayagraj", { admin1: "Uttar Pradesh", population: 1073438 })],
      Ahmedabad: [place(1279233, "Ahmedabad", { admin1: "Gujarat", population: 3719710 })],
      Dharamsala: [
        place(1272832, "Dharamsala", { admin1: "Himachal Pradesh", population: 19034 }),
        place(9913455, "Dharamsāla", { admin1: "Haryana", population: 0 }),
      ],
      "Port Blair": [place(1259385, "Port Blair", { admin1: "Andaman and Nicobar", population: 112050 })],
      Manali: [
        place(1263968, "Manali", { admin1: "Tamil Nadu", population: 29972 }),
        place(1263967, "Manali", { admin1: "Himachal Pradesh", population: 6265 }),
      ],
      Bilaspur: [
        place(1275637, "Bilāspur", { admin1: "Chhattisgarh", population: 265178 }),
        place(1275631, "Bilaspur", { admin1: "Himachal Pradesh", population: 13654 }),
      ],
      Srinagar: [
        place(1255634, "Srinagar", { admin1: "Jammu and Kashmir", population: 975857 }),
        place(1255633, "Srinagar", { admin1: "Uttarakhand", population: 20115 }),
      ],
      "Mumbai, Karnataka": [place(1275339, "Mumbai", { admin1: "Maharashtra", population: 12691836 })],
      "Delhi, Uttar Pradesh": [place(1273294, "Delhi", { admin1: "National Capital Territory of Delhi", population: 11034555 })],
    };

    vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
      const name = url.searchParams.get("name") ?? "";
      return Response.json({ results: aliasFixtures[name] ?? [] });
    }));

    const aliasExpectations: [string, number, string][] = [
      ["Bangalore", 1277333, "Karnataka"],
      ["Bombay", 1275339, "Maharashtra"],
      ["Calcutta", 1275004, "West Bengal"],
      ["Madras", 1264527, "Tamil Nadu"],
      ["Cochin", 1273874, "Kerala"],
      ["Trivandrum", 1254163, "Kerala"],
      ["Pondicherry", 1259425, "Puducherry"],
      ["Vishakhapatnam", 1253102, "Andhra Pradesh"],
      ["Gurgaon", 1270642, "Haryana"],
      ["Banaras", 1253405, "Uttar Pradesh"],
      ["Baroda", 1253573, "Gujarat"],
      ["Poona", 1259229, "Maharashtra"],
      ["Allahabad", 1278994, "Uttar Pradesh"],
      ["Ahmadabad", 1279233, "Gujarat"],
      ["Dharamshala", 1272832, "Himachal Pradesh"],
      ["Sri Vijaya Puram", 1259385, "Andaman and Nicobar"],
    ];

    for (const [query, expectedId, expectedRegion] of aliasExpectations) {
      const results = await searchCities(query);
      expect(results[0]).toMatchObject({ id: expectedId, region: expectedRegion });
    }

    // Qualified historical queries resolve cleanly when state matches
    expect(await searchCities("Dharamshala, Himachal Pradesh")).toEqual([
      expect.objectContaining({ id: 1272832, name: "Dharamsala", region: "Himachal Pradesh" }),
    ]);
    expect(await searchCities("Sri Vijaya Puram, Andaman and Nicobar Islands")).toEqual([
      expect.objectContaining({ id: 1259385, name: "Port Blair", region: "Andaman and Nicobar" }),
    ]);
    expect(await searchCities("Bangalore, Karnataka")).toEqual([
      expect.objectContaining({ id: 1277333, name: "Bengaluru", region: "Karnataka" }),
    ]);
    expect(await searchCities("Bilaspur, Chattisgarh")).toEqual([
      expect.objectContaining({ id: 1275637, region: "Chhattisgarh" }),
    ]);
    expect(await searchCities("Srinagar, J&K")).toEqual([
      expect.objectContaining({ id: 1255634, name: "Srinagar", region: "Jammu and Kashmir" }),
    ]);

    // Conflicting state qualifiers must never silently return a city in another state
    expect(await searchCities("Bangalore, Tamil Nadu")).toEqual([]);
    expect(await searchCities("Panaji, Rajasthan")).toEqual([]);
    expect(await searchCities("Mumbai, Karnataka")).toEqual([]);
    expect(await searchCities("Delhi, Uttar Pradesh")).toEqual([]);

    // Legitimate duplicates across states remain visible with distinct state labels
    expect(await searchCities("Manali")).toMatchObject([
      { id: 1263968, name: "Manali", region: "Tamil Nadu" },
      { id: 1263967, name: "Manali", region: "Himachal Pradesh" },
    ]);
  });

  it("resolves 'Delhi, National Capital Territory of Delhi' using the city lookup and validates the canonical region", async () => {
    const delhiNct = place(1273294, "Delhi", {
      admin1: "National Capital Territory of Delhi",
      population: 11034555,
    });
    const delhiMp = place(10532476, "Delhi", {
      admin1: "Madhya Pradesh",
      population: null,
    });

    const fetchMock = vi.fn(async (url: URL) => {
      const name = url.searchParams.get("name");
      if (name === "Delhi") {
        return Response.json({ results: [delhiMp, delhiNct] });
      }
      return Response.json({ results: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await searchCities("Delhi, National Capital Territory of Delhi");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]?.searchParams.get("name")).toBe("Delhi");
    expect(results).toEqual([
      {
        id: 1273294,
        name: "Delhi",
        region: "National Capital Territory of Delhi",
        latitude: 24.63427,
        longitude: 81.58003,
      },
    ]);
  });
});

