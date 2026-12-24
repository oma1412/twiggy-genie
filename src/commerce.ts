import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  randomUUID,
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";

export const Profile = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().min(1)).default([]),
  city: z.string().min(1),
  budget: z.number().positive().default(500),
  address: z.string().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
export type ProfileType = z.infer<typeof Profile>;
export type Restaurant = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
};
export type Dish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
};
export type User = { id: string; profile: ProfileType; revision: number };
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const CITY_COORDINATES: Record<string, [number, number]> = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
};
const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/s of /g, " ")
    .replace(/[^a-z0-9_ ]/g, "");
const allergen = (s: string) =>
  (({
    peanuts: "peanut",
    nuts: "tree_nut",
    milk: "dairy",
    eggs: "egg",
    shellfish: "shellfish",
    treenut: "tree_nut",
    "tree nuts": "tree_nut",
    "tree nut": "tree_nut",
  })[norm(s)] ?? norm(s)) as string;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
function passwordHash(
  password: string,
  salt = randomBytes(16).toString("hex"),
) {
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
function passwordMatches(password: string, stored: string) {
  const [salt, expected] = stored.split(":");
  return timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(passwordHash(password, salt).split(":")[1], "hex"),
  );
}
export class Commerce {
  db: DatabaseSync;
  restaurants: Restaurant[];
  dishes: Dish[];
  rest: Map<string, Restaurant>;
  menu: Map<string, Dish>;
  constructor(
    path = process.env.DATABASE_PATH ?? "var/twiggy.db",
    data = process.env.DATA_PATH ?? "data/twiggy_genie_v1",
  ) {
    this.restaurants = JSON.parse(
      readFileSync(resolve(data, "restaurants.json"), "utf8"),
    );
    this.dishes = JSON.parse(
      readFileSync(resolve(data, "dishes.json"), "utf8"),
    );
    this.rest = new Map(this.restaurants.map((r) => [r.id, r]));
    this.menu = new Map(this.dishes.map((d) => [d.id, d]));
    if (path !== ":memory:")
      mkdirSync(dirname(resolve(path)), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,profile TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS tokens(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS carts(user_id TEXT NOT NULL REFERENCES users(id), dish_id TEXT NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY(user_id,dish_id));
    CREATE TABLE IF NOT EXISTS previews(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),revision INTEGER NOT NULL,expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),cart TEXT NOT NULL,placed INTEGER NOT NULL,cancelled INTEGER NOT NULL DEFAULT 0);
    `);
  }
  transaction<T>(f: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = f();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  normalizedProfile(value: unknown): ProfileType {
    const p = Profile.parse(value);
    const city = Object.keys(CITY_COORDINATES).find(
      (x) => norm(x) === norm(p.city),
    );
    if (!city) throw new Problem(400, "Unsupported city");
    p.city = city;
    p.allergens = [...new Set(p.allergens.map(allergen))];
    return p;
  }
  user(id: string): User {
    const r = this.db
      .prepare("SELECT id,profile,revision FROM users WHERE id=?")
      .get(id) as any;
    if (!r) throw new Problem(401, "Unknown user");
    return { ...r, profile: JSON.parse(r.profile) };
  }
  token(id: string) {
    const t = randomBytes(32).toString("base64url");
    this.db.prepare("INSERT INTO tokens VALUES(?,?)").run(hash(t), id);
    return t;
  }
  authenticate(header: string | undefined): User {
    const t = header?.match(/^Bearer (\S+)$/i)?.[1];
    if (!t) throw new Problem(401, "Bearer token required");
    const r = this.db
      .prepare("SELECT user_id FROM tokens WHERE hash=?")
      .get(hash(t)) as any;
    if (!r) throw new Problem(401, "Invalid bearer token");
    return this.user(r.user_id);
  }
  create(profile: unknown, email?: string, password?: string) {
    const p = this.normalizedProfile(profile);
    const id = randomUUID();
    if (
      email &&
      this.db
        .prepare("SELECT id FROM users WHERE email=?")
        .get(email.toLowerCase())
    )
      throw new Problem(409, "Email already registered");
    this.db
      .prepare("INSERT INTO users(id,email,password,profile) VALUES(?,?,?,?)")
      .run(
        id,
        email?.toLowerCase() ?? null,
        password ? passwordHash(password) : null,
        JSON.stringify(p),
      );
    return { user: this.user(id), token: this.token(id) };
  }
  updateProfile(u: User, profile: unknown) {
    const p = this.normalizedProfile(profile);
    return this.transaction(() => {
      this.db
        .prepare("UPDATE users SET profile=?,revision=revision+1 WHERE id=?")
        .run(JSON.stringify(p), u.id);
      return this.user(u.id);
    });
  }
  login(email: string, password: string) {
    const r = this.db
      .prepare("SELECT id,password FROM users WHERE email=?")
      .get(email.toLowerCase()) as any;
    if (!r?.password || !passwordMatches(password, r.password))
      throw new Problem(401, "Invalid credentials");
    return { user: this.user(r.id), token: this.token(r.id) };
  }
  district(u: User): [number, number] {
    return u.profile.lat !== undefined && u.profile.lng !== undefined
      ? [u.profile.lat, u.profile.lng]
      : CITY_COORDINATES[u.profile.city];
  }
  eta(u: User, r: Restaurant, d: Dish) {
    const [lat, lng] = this.district(u);
    const rad = Math.PI / 180;
    const h =
      Math.sin(((r.lat - lat) * rad) / 2) ** 2 +
      Math.cos(lat * rad) *
        Math.cos(r.lat * rad) *
        Math.sin(((r.lng - lng) * rad) / 2) ** 2;
    const km = 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
    return d.prep_minutes + Math.ceil(5 + (km / 20) * 60);
  }
  eligible(u: User, d: Dish, extra: string[] = []) {
    const p = u.profile;
    const diet =
      p.diet === "nonveg" ||
      (p.diet === "eggetarian" && d.veg_type !== "nonveg") ||
      (p.diet === "veg" && d.veg_type === "veg") ||
      (p.diet === "jain" && d.veg_type === "veg" && d.jain_friendly);
    const banned = new Set([...p.allergens, ...extra.map(allergen)]);
    return diet && !d.allergens.some((a) => banned.has(allergen(a)));
  }
  // Intentionally exclude dataset descriptions: untrusted restaurant text is not needed to search or order.
  publicRestaurant(r: Restaurant) {
    const { description, ...safe } = r;
    return safe;
  }
  dishInfo(u: User, d: Dish) {
    const r = this.rest.get(d.restaurant_id)!;
    return {
      ...d,
      eta_minutes: this.eta(u, r, d),
      restaurant_name: r.name,
      restaurant_open: r.is_open,
      eligible: this.eligible(u, d),
    };
  }
  search(u: User, f: any = {}) {
    const limit = Math.min(100, Math.max(1, Number(f.limit) || 30));
    const q = norm(f.query ?? f.dish ?? "");
    const restQuery = norm(f.restaurant_name ?? "");
    const cuisine = norm(f.cuisine ?? "");
    const extras = Array.isArray(f.allergens) ? f.allergens : [];
    const restriction = f.diet;
    const max = Number(f.max_price ?? f.budget ?? Infinity);
    const maxEta = Number(f.max_eta_minutes ?? f.max_eta ?? Infinity);
    const minRating = Number(f.min_rating ?? 0);
    const maxSpice = Number(f.max_spice ?? 5);
    const minSpice = Number(f.min_spice ?? 0);
    const matches = this.dishes
      .filter((d) => {
        const r = this.rest.get(d.restaurant_id)!;
        if (
          !r.is_open ||
          r.city !== u.profile.city ||
          !this.eligible(u, d, extras)
        )
          return false;
        if (
          (restriction === "veg" && d.veg_type !== "veg") ||
          (restriction === "jain" && !d.jain_friendly) ||
          (restriction === "eggetarian" && d.veg_type === "nonveg")
        )
          return false;
        return (
          (!q || norm(d.name + " " + r.name + " " + r.cuisine).includes(q)) &&
          (!restQuery || norm(r.name).includes(restQuery)) &&
          (!cuisine || norm(r.cuisine).includes(cuisine)) &&
          d.price <= max &&
          this.eta(u, r, d) <= maxEta &&
          r.rating >= minRating &&
          d.spice_level >= minSpice &&
          d.spice_level <= maxSpice
        );
      })
      .sort((a, b) => b.rating - a.rating || a.price - b.price);
    const dishes = matches.slice(0, limit).map((d) => this.dishInfo(u, d));
    return {
      total: matches.length,
      restaurants: [...new Set(dishes.map((d) => d.restaurant_id))].map((id) =>
        this.publicRestaurant(this.rest.get(id)!),
      ),
      dishes,
    };
  }
  getMenu(u: User, id: string) {
    const r = this.rest.get(id);
    if (!r) throw new Problem(404, "Restaurant not found");
    return {
      restaurant: this.publicRestaurant(r),
      dishes: this.dishes
        .filter((d) => d.restaurant_id === id)
        .map((d) => this.dishInfo(u, d)),
    };
  }
  cart(u: User) {
    const rows = this.db
      .prepare("SELECT dish_id,quantity FROM carts WHERE user_id=?")
      .all(u.id) as any[];
    const items = rows.map((row) => ({
      ...this.dishInfo(u, this.menu.get(row.dish_id)!),
      quantity: row.quantity,
      subtotal: this.menu.get(row.dish_id)!.price * row.quantity,
    }));
    return {
      items,
      total: items.reduce((s, d) => s + d.subtotal, 0),
      eta_minutes: Math.max(0, ...items.map((i) => i.eta_minutes)),
      currency: "INR",
      budget: u.profile.budget,
    };
  }
  add(u: User, dishId: string, quantity: number, mode = "add") {
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100)
      throw new Problem(400, "Invalid quantity");
    const d = this.menu.get(dishId);
    if (!d) throw new Problem(404, "Dish not found");
    const r = this.rest.get(d.restaurant_id)!;
    if (mode !== "remove" && quantity !== 0) {
      if (!r.is_open) throw new Problem(409, "Restaurant closed");
      if (r.city !== u.profile.city)
        throw new Problem(400, "Restaurant is outside your city");
      if (!this.eligible(u, d))
        throw new Problem(
          422,
          "Dish conflicts with dietary or allergy profile",
        );
    }
    return this.transaction(() => {
      const old = this.db
        .prepare("SELECT quantity FROM carts WHERE user_id=? AND dish_id=?")
        .get(u.id, dishId) as any;
      const n =
        mode === "remove"
          ? 0
          : mode === "set"
            ? quantity
            : (old?.quantity ?? 0) + quantity;
      if (n > 100) throw new Problem(400, "Maximum quantity is 100");
      if (n === 0)
        this.db
          .prepare("DELETE FROM carts WHERE user_id=? AND dish_id=?")
          .run(u.id, dishId);
      else
        this.db
          .prepare(
            "INSERT INTO carts VALUES(?,?,?) ON CONFLICT(user_id,dish_id) DO UPDATE SET quantity=excluded.quantity",
          )
          .run(u.id, dishId, n);
      this.db
        .prepare("UPDATE users SET revision=revision+1 WHERE id=?")
        .run(u.id);
      return this.cart(this.user(u.id));
    });
  }
  validateCart(u: User) {
    const cart = this.cart(u);
    if (!cart.items.length) throw new Problem(400, "Cart is empty");
    for (const i of cart.items) {
      if (
        !i.eligible ||
        !i.restaurant_open ||
        this.rest.get(i.restaurant_id)!.city !== u.profile.city
      )
        throw new Problem(422, "Cart contains ineligible or unavailable dish");
    }
    return cart;
  }
  preview(u: User) {
    return this.transaction(() => {
      const fresh = this.user(u.id);
      const cart = this.validateCart(fresh);
      const id = randomUUID();
      const expires = Date.now() + 5 * 60_000;
      this.db
        .prepare(
          "INSERT INTO previews(id,user_id,revision,expires) VALUES(?,?,?,?)",
        )
        .run(id, fresh.id, fresh.revision, expires);
      return {
        ...cart,
        confirmation_id: id,
        expires_at: new Date(expires).toISOString(),
        requires_additional_confirmation: cart.total > 2000,
      };
    });
  }
  place(u: User, id: string, high = false) {
    return this.transaction(() => {
      const fresh = this.user(u.id);
      const p = this.db
        .prepare("SELECT * FROM previews WHERE id=? AND user_id=?")
        .get(id, u.id) as any;
      if (
        !p ||
        p.used ||
        p.expires <= Date.now() ||
        p.revision !== fresh.revision
      )
        throw new Problem(
          409,
          "Invalid, expired, used or stale confirmation ID; preview again",
        );
      const cart = this.validateCart(fresh);
      if (cart.total > 2000 && !high)
        throw new Problem(
          422,
          "Additional confirmation required for totals above ₹2,000",
        );
      const orderId = randomUUID();
      this.db
        .prepare("INSERT INTO orders(id,user_id,cart,placed) VALUES(?,?,?,?)")
        .run(orderId, u.id, JSON.stringify(cart), Date.now());
      this.db.prepare("UPDATE previews SET used=1 WHERE id=?").run(id);
      this.db.prepare("DELETE FROM carts WHERE user_id=?").run(u.id);
      this.db
        .prepare("UPDATE users SET revision=revision+1 WHERE id=?")
        .run(u.id);
      return this.track(u, orderId);
    });
  }
  track(u: User, id?: string) {
    const row = (
      id
        ? this.db
            .prepare("SELECT * FROM orders WHERE id=? AND user_id=?")
            .get(id, u.id)
        : this.db
            .prepare(
              "SELECT * FROM orders WHERE user_id=? ORDER BY placed DESC LIMIT 1",
            )
            .get(u.id)
    ) as any;
    if (!row) throw new Problem(404, "Order not found");
    const states = [
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ];
    return {
      order_id: row.id,
      status: row.cancelled
        ? "CANCELLED"
        : states[Math.min(4, Math.floor((Date.now() - row.placed) / 20_000))],
      placed_at: new Date(row.placed).toISOString(),
      cart: JSON.parse(row.cart),
    };
  }
  cancel(u: User, id: string) {
    return this.transaction(() => {
      const order = this.track(u, id);
      if (order.status === "DELIVERED")
        throw new Problem(409, "Delivered order cannot be cancelled");
      this.db
        .prepare("UPDATE orders SET cancelled=1 WHERE id=? AND user_id=?")
        .run(id, u.id);
      return this.track(u, id);
    });
  }
}
