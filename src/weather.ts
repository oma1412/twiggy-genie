import { z } from "zod";
import { CITY_COORDINATES, Commerce, User } from "./commerce.js";

type Condition = "rainy" | "hot" | "cool" | "mild";
export type Weather =
  | {
      available: true;
      city: string;
      temperature_c: number;
      weather_code: number;
      condition: Condition;
      observed_at: string;
      source: "Open-Meteo";
    }
  | { available: false; city: string; source: "Open-Meteo" };

const responseSchema = z.object({
  current: z.object({
    time: z.string(),
    temperature_2m: z.number().min(-50).max(65),
    weather_code: z.number().int().min(0).max(99),
  }),
});

function condition(code: number, temperature: number): Condition {
  if ((code >= 51 && code <= 82) || code >= 95) return "rainy";
  if (temperature >= 32) return "hot";
  if (temperature <= 20) return "cool";
  return "mild";
}

export class WeatherService {
  private cache = new Map<string, { expires: number; value: Weather }>();
  constructor(
    private request: typeof fetch = fetch,
    private now: () => number = Date.now,
  ) {}

  async current(city: string): Promise<Weather> {
    const coordinates = CITY_COORDINATES[city];
    if (!coordinates) return { available: false, city, source: "Open-Meteo" };
    const cached = this.cache.get(city);
    if (cached && cached.expires > this.now()) return cached.value;
    let value: Weather = { available: false, city, source: "Open-Meteo" };
    try {
      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.searchParams.set("latitude", String(coordinates[0]));
      url.searchParams.set("longitude", String(coordinates[1]));
      url.searchParams.set("current", "temperature_2m,weather_code");
      url.searchParams.set("timezone", "UTC");
      const response = await this.request(url, {
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error("Weather service unavailable");
      const current = responseSchema.parse(await response.json()).current;
      const observedAt = Date.parse(current.time + "Z");
      if (
        !Number.isFinite(observedAt) ||
        Math.abs(this.now() - observedAt) > 3 * 60 * 60_000
      )
        throw new Error("Weather observation is stale");
      value = {
        available: true,
        city,
        temperature_c: current.temperature_2m,
        weather_code: current.weather_code,
        condition: condition(current.weather_code, current.temperature_2m),
        observed_at: new Date(observedAt).toISOString(),
        source: "Open-Meteo",
      };
    } catch {
      // The UI falls back to time-based suggestions without a weather claim.
    }
    this.cache.set(city, {
      expires: this.now() + (value.available ? 10 : 1) * 60_000,
      value,
    });
    return value;
  }
}

export function mealAt(now: Date): "breakfast" | "lunch" | "dinner" {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Kolkata",
    }).format(now),
  );
  return hour < 11 ? "breakfast" : hour < 16 ? "lunch" : "dinner";
}

const mealWords = {
  breakfast: /idli|dosa|poha|upma|paratha|vada|uttapam|sandwich/i,
  lunch: /rice|biryani|thali|dal|paneer|curry|roti|wrap/i,
  dinner: /khichdi|soup|dal|paneer|curry|dosa|rice|noodle/i,
};
const weatherWords = {
  rainy: /soup|khichdi|chai|tea|pakora|samosa|dal|curry/i,
  hot: /salad|lassi|juice|shake|custard|fruit|chaat|ice/i,
  cool: /soup|khichdi|chai|tea|curry|dal|hot/i,
  mild: /./,
};

export function contextSuggestions(
  commerce: Commerce,
  user: User,
  weather: Weather,
  now = new Date(),
) {
  const meal = mealAt(now);
  const dishes = commerce.dishes
    .filter((dish) => {
      const restaurant = commerce.rest.get(dish.restaurant_id)!;
      return (
        restaurant.is_open &&
        restaurant.city === user.profile.city &&
        dish.price <= user.profile.budget &&
        commerce.eligible(user, dish)
      );
    })
    .map((dish) => {
      const score =
        (mealWords[meal].test(dish.name) ? 4 : 0) +
        (weather.available && weatherWords[weather.condition].test(dish.name)
          ? 3
          : 0) +
        dish.rating / 10;
      return { dish: commerce.dishInfo(user, dish), score };
    })
    .sort((a, b) => b.score - a.score || a.dish.price - b.dish.price)
    .slice(0, 3)
    .map(({ dish }) => dish);
  const diet =
    user.profile.diet === "jain"
      ? "Jain"
      : user.profile.diet === "nonveg"
        ? "non-vegetarian"
        : user.profile.diet === "eggetarian"
          ? "eggetarian"
          : "vegetarian";
  const article = diet === "eggetarian" ? "an" : "a";
  const weatherPhrase = weather.available
    ? weather.condition === "rainy"
      ? " for a rainy day"
      : weather.condition === "hot"
        ? " for hot weather"
        : weather.condition === "cool"
          ? " for cool weather"
          : ""
    : "";
  return {
    meal,
    weather,
    dishes,
    prompt: `Suggest ${article} ${diet} ${meal}${weatherPhrase} in ${user.profile.city} under ₹${user.profile.budget}`,
  };
}
