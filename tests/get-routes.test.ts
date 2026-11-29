import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getCities } from "@/app/api/cities/route";
import { GET as getAir } from "@/app/api/air-quality/route";
import { searchCities, resolveCity } from "@/lib/server/geocoding";
import { getAirQuality } from "@/lib/server/air-quality";
import type { AirQuality } from "@/lib/contracts";

vi.mock("@/lib/server/geocoding", () => ({ searchCities: vi.fn(), resolveCity: vi.fn() }));
vi.mock("@/lib/server/air-quality", () => ({ getAirQuality: vi.fn() }));

const city = { id: 42, name: "Delhi", region: null, latitude: 28, longitude: 77 };
const request = (path: string) => new Request("http://localhost/api/" + path);

beforeEach(() => vi.resetAllMocks());

describe("GET /api/cities", () => {
  it.each(["", "?q=%20", "?q=a", "?q=" + "a".repeat(81)])("rejects invalid query %s before calling the provider", async (query) => {
    expect((await getCities(request("cities" + query))).status).toBe(400);
    expect(searchCities).not.toHaveBeenCalled();
  });

  it("trims the query and returns provider matches", async () => {
    vi.mocked(searchCities).mockResolvedValue([city]);
    const response = await getCities(request("cities?q=%20Delhi%20"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ cities: [city] });
    expect(searchCities).toHaveBeenCalledExactlyOnceWith("Delhi");
  });

  it("returns a sanitized 502 on provider failure", async () => {
    vi.mocked(searchCities).mockRejectedValue(new Error("private upstream details"));
    const response = await getCities(request("cities?q=Delhi"));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "City search is temporarily unavailable. Try again shortly." });
  });
});

describe("GET /api/air-quality", () => {
  it.each(["", "?cityId=-1", "?cityId=3.5", "?cityId=x", "?cityId=2147483648"])("rejects invalid ID %s before geocoding", async (query) => {
    expect((await getAir(request("air-quality" + query))).status).toBe(400);
    expect(resolveCity).not.toHaveBeenCalled();
  });

  it("returns 404 without fetching readings when geocoding finds no city", async () => {
    vi.mocked(resolveCity).mockResolvedValue(null);
    expect((await getAir(request("air-quality?cityId=42"))).status).toBe(404);
    expect(getAirQuality).not.toHaveBeenCalled();
  });

  it("returns independent data-source statuses for the resolved city", async () => {
    vi.mocked(resolveCity).mockResolvedValue(city);
    const payload: AirQuality = {
      city,
      measured: { status: "unavailable", readings: [] },
      modeled: { status: "no-data", readings: [] },
    };
    vi.mocked(getAirQuality).mockResolvedValue(payload);
    const response = await getAir(request("air-quality?cityId=42"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(payload);
    expect(getAirQuality).toHaveBeenCalledExactlyOnceWith(city);
  });

  it("returns a sanitized 502 on geocoding failure", async () => {
    vi.mocked(resolveCity).mockRejectedValue(new Error("private upstream details"));
    const response = await getAir(request("air-quality?cityId=42"));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "The selected city could not be verified. Try again shortly." });
  });
});
