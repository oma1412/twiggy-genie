import { FormEvent, useEffect, useMemo, useState } from "react";

type Profile = {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
  address?: string;
  lat?: number;
  lng?: number;
};
type User = { id: string; profile: Profile; revision: number };
type Dish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes: number;
  restaurant_name: string;
  restaurant_open: boolean;
  eligible: boolean;
};
type Cart = {
  items: Array<Dish & { quantity: number; subtotal: number }>;
  total: number;
  eta_minutes: number;
  currency: string;
  budget: number;
};
type Restaurant = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
};
type Menu = { restaurant: Restaurant; dishes: Dish[] };
type Trace = {
  name: string;
  arguments: unknown;
  result: unknown;
  latency_ms: number;
  error?: string;
};
type ChatReply = {
  message: string;
  tool_calls: Trace[];
  confirmation_required: boolean;
};
type Order = {
  order_id: string;
  status: string;
  cart: Cart;
  placed_at: string;
};
type Preview = Cart & {
  confirmation_id: string;
  expires_at: string;
  requires_additional_confirmation: boolean;
};
type ChatLine = { role: "user" | "assistant"; text: string };
const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const DIETS: Profile["diet"][] = ["veg", "jain", "eggetarian", "nonveg"];
const DIET_LABELS = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};
const PROMPTS = [
  "A spicy veg dinner under ₹300",
  "Something Jain and quick",
  "Find me a dairy-free dessert",
];
const money = (n: number) => "₹" + n.toLocaleString("en-IN");
const visual = (name: string) => {
  const n = name.toLowerCase();
  if (/biryani|rice|pulao/.test(n)) return "🍚";
  if (/pizza/.test(n)) return "🍕";
  if (/burger|sandwich/.test(n)) return "🍔";
  if (/noodle|chow|ramen/.test(n)) return "🍜";
  if (/dosa|idli|uttapam/.test(n)) return "🥞";
  if (/paneer|curry|masala|dal/.test(n)) return "🍛";
  if (/cake|dessert|custard|rasmalai|sweet/.test(n)) return "🍮";
  if (/drink|lassi|shake|juice/.test(n)) return "🥤";
  return "🍽️";
};
const api = async <T,>(
  path: string,
  token?: string,
  options: RequestInit = {},
): Promise<T> => {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...options.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Object.assign(new Error(body.error || "Request failed"), {
      status: response.status,
    });
  return body as T;
};

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">✦</span>
      <span>
        Twiggy<span className="brand-accent">Genie</span>
      </span>
    </div>
  );
}

function AuthScreen({ onAuth }: { onAuth: (token: string) => void }) {
  const [mode, setMode] = useState<"demo" | "login" | "signup">("demo");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [diet, setDiet] = useState<Profile["diet"]>("veg");
  const [city, setCity] = useState("Bengaluru");
  const [allergens, setAllergens] = useState("");
  const [address, setAddress] = useState("");
  const [budget, setBudget] = useState(500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const profile = {
        diet,
        city,
        budget,
        address,
        allergens: allergens
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
      };
      const body =
        mode === "demo"
          ? profile
          : mode === "signup"
            ? { email, password, profile }
            : { email, password };
      const path =
        mode === "demo"
          ? "/api/eval/token"
          : mode === "signup"
            ? "/api/signup"
            : "/api/login";
      const result = await api<{ token: string }>(path, undefined, {
        method: "POST",
        body: JSON.stringify(body),
      });
      onAuth(result.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not continue");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="auth-page">
      <div className="auth-shell">
        <section className="auth-art">
          <div className="auth-top">
            <Brand />
            <span className="simulation-tag">SIMULATED FOOD ORDERING</span>
          </div>
          <div className="auth-story">
            <span className="eyebrow light">YOUR TABLE, YOUR RULES</span>
            <h1>
              Cravings meet
              <br />
              <em>good judgement.</em>
            </h1>
            <p>
              Discover food that fits your diet, allergies, budget and city. Ask
              your AI genie to build an order, then you decide when to confirm.
            </p>
            <div className="auth-food">
              <span>🍛</span>
              <span>🥗</span>
              <span>🍜</span>
            </div>
          </div>
          <div className="auth-bottom">
            <span>✦ 120 restaurants</span>
            <span>✦ 3,000 dishes</span>
            <span>✦ No real purchases</span>
          </div>
        </section>
        <section className="auth-panel">
          <div className="auth-mobile-brand">
            <Brand />
          </div>
          <span className="eyebrow">WELCOME TO TWIGGY GENIE</span>
          <h2>
            {mode === "login"
              ? "Welcome back."
              : mode === "signup"
                ? "Make it yours."
                : "Let’s find your next favourite."}
          </h2>
          <p className="muted">
            A smarter way to explore, choose and order in a safe simulation.
          </p>
          <div className="auth-tabs" role="tablist" aria-label="Account mode">
            {(["demo", "login", "signup"] as const).map((x) => (
              <button
                type="button"
                role="tab"
                aria-selected={mode === x}
                className={mode === x ? "active" : ""}
                key={x}
                onClick={() => {
                  setMode(x);
                  setError("");
                }}
              >
                {x === "demo"
                  ? "Try demo"
                  : x === "login"
                    ? "Log in"
                    : "Sign up"}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="auth-form">
            {mode !== "demo" && (
              <>
                <label>
                  Email address
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </label>
                <label>
                  Password
                  <input
                    required
                    type="password"
                    minLength={mode === "signup" ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Your password"
                  />
                </label>
              </>
            )}
            {mode !== "login" && (
              <>
                <div className="field-pair">
                  <label>
                    Eating preference
                    <select
                      value={diet}
                      onChange={(e) =>
                        setDiet(e.target.value as Profile["diet"])
                      }
                    >
                      {DIETS.map((x) => (
                        <option key={x} value={x}>
                          {DIET_LABELS[x]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Your city
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    >
                      {CITIES.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  Allergens{" "}
                  <span className="label-hint">optional, comma separated</span>
                  <input
                    value={allergens}
                    onChange={(e) => setAllergens(e.target.value)}
                    placeholder="e.g. peanut, dairy"
                  />
                </label>
                <label>
                  Delivery address <span className="label-hint">optional</span>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Where should we imagine delivery?"
                  />
                </label>
                <label>
                  Default budget{" "}
                  <strong className="budget-value">{money(budget)}</strong>
                  <input
                    aria-label="Default budget"
                    type="range"
                    min="200"
                    max="3000"
                    step="100"
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                  />
                </label>
              </>
            )}
            {error && (
              <p className="error-banner" role="alert">
                {error}
              </p>
            )}
            <button className="primary-button auth-submit" disabled={busy}>
              {busy
                ? "One moment…"
                : mode === "demo"
                  ? "Start exploring"
                  : mode === "login"
                    ? "Log in"
                    : "Create account"}{" "}
              <span>→</span>
            </button>
          </form>
          <p className="auth-footnote">
            This is a food-ordering simulation. No real orders or payments.
          </p>
        </section>
      </div>
    </div>
  );
}

function FoodCard({
  dish,
  onAdd,
  onMenu,
}: {
  dish: Dish;
  onAdd: (dish: Dish) => void;
  onMenu: (id: string) => void;
}) {
  return (
    <article className="food-card">
      <div className="food-visual">
        <span>{visual(dish.name)}</span>
        <small>
          {dish.veg_type === "veg"
            ? "● VEG"
            : dish.veg_type === "egg"
              ? "● EGG"
              : "● NON-VEG"}
        </small>
      </div>
      <div className="food-body">
        <div className="food-title-row">
          <h3>{dish.name}</h3>
          <b>{money(dish.price)}</b>
        </div>
        <p>{dish.restaurant_name}</p>
        <div className="food-meta">
          <span>★ {dish.rating.toFixed(1)}</span>
          <span>◷ {dish.eta_minutes} min</span>
          <span>🌶 {dish.spice_level}/5</span>
        </div>
        <div className="food-actions">
          <button
            className="text-button"
            onClick={() => onMenu(dish.restaurant_id)}
          >
            View menu
          </button>
          <button
            className="add-button"
            onClick={() => onAdd(dish)}
            aria-label={"Add " + dish.name + " to cart"}
          >
            + Add
          </button>
        </div>
      </div>
    </article>
  );
}

function App() {
  const [token, setToken] = useState(
    () => localStorage.getItem("twiggy-token") || "",
  );
  const [user, setUser] = useState<User | null>(null);
  const [prefs, setPrefs] = useState<Profile | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [query, setQuery] = useState("");
  const [priceCap, setPriceCap] = useState(500);
  const [rating, setRating] = useState(0);
  const [eta, setEta] = useState(0);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [message, setMessage] = useState("");
  const [traces, setTraces] = useState<Trace[]>([]);
  const [chatConfirmation, setChatConfirmation] = useState(false);
  const [checkout, setCheckout] = useState<Preview | null>(null);
  const [highAcknowledged, setHighAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const itemCount = useMemo(
    () => cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0,
    [cart],
  );
  const clearSession = () => {
    localStorage.removeItem("twiggy-token");
    setToken("");
    setUser(null);
    setPrefs(null);
    setCart(null);
    setChat([]);
    setCheckout(null);
    setError("");
  };
  const onAuth = (value: string) => {
    localStorage.setItem("twiggy-token", value);
    setError("");
    setToken(value);
  };
  const fetchCatalog = async (
    cap = priceCap,
    q = query,
    minRating = rating,
    maxEta = eta,
  ) => {
    const params = new URLSearchParams({ limit: "24", max_price: String(cap) });
    if (q.trim()) params.set("query", q.trim());
    if (minRating) params.set("min_rating", String(minRating));
    if (maxEta) params.set("max_eta_minutes", String(maxEta));
    const found = await api<{ dishes: Dish[]; restaurants: Restaurant[] }>(
      "/api/restaurants?" + params.toString(),
      token,
    );
    setDishes(found.dishes);
    setRestaurants(found.restaurants);
  };
  const refreshCart = async () => setCart(await api<Cart>("/api/cart", token));
  const refreshOrder = async () => {
    try {
      setOrder(await api<Order>("/api/orders/latest", token));
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
    }
  };
  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const [profile, currentCart] = await Promise.all([
          api<User>("/api/profile", token),
          api<Cart>("/api/cart", token),
        ]);
        if (!active) return;
        setUser(profile);
        setPrefs(profile.profile);
        setPriceCap(profile.profile.budget);
        setCart(currentCart);
        setError("");
        const found = await api<{ dishes: Dish[]; restaurants: Restaurant[] }>(
          "/api/restaurants?limit=24&max_price=" + profile.profile.budget,
          token,
        );
        if (active) {
          setDishes(found.dishes);
          setRestaurants(found.restaurants);
        }
        try {
          const latest = await api<Order>("/api/orders/latest", token);
          if (active) setOrder(latest);
        } catch {}
      } catch (e) {
        if (active) {
          if ((e as { status?: number }).status === 401) clearSession();
          else setError(e instanceof Error ? e.message : "Unable to load");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);
  useEffect(() => {
    if (!token || !order || ["DELIVERED", "CANCELLED"].includes(order.status))
      return;
    const timer = setInterval(() => {
      void refreshOrder().catch(() => {});
    }, 10000);
    return () => clearInterval(timer);
  }, [token, order?.order_id, order?.status]);
  const mutateCart = async (
    dishId: string,
    quantity: number,
    mode: "add" | "set" | "remove",
  ) => {
    try {
      setError("");
      setCheckout(null);
      setHighAcknowledged(false);
      setChatConfirmation(false);
      setCart(
        await api<Cart>("/api/cart", token, {
          method: "POST",
          body: JSON.stringify({ dish_id: dishId, quantity, mode }),
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update cart");
    }
  };
  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    setChat((lines) => [...lines, { role: "user", text }]);
    setMessage("");
    try {
      const reply = await api<ChatReply>("/api/chat", token, {
        method: "POST",
        body: JSON.stringify({ message: text }),
      });
      setChat((lines) => [
        ...lines,
        { role: "assistant", text: reply.message },
      ]);
      setTraces(reply.tool_calls);
      setChatConfirmation(reply.confirmation_required);
      await refreshCart();
      await refreshOrder().catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chat failed");
      const unavailable = (e as { status?: number }).status === 503;
      setChat((lines) => [
        ...lines,
        {
          role: "assistant",
          text: unavailable
            ? "AI chat needs LLM_API_KEY and LLM_MODEL on the server. You can still explore dishes and use the cart."
            : "I could not complete that request. Please try again.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  };
  const updateProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!prefs) return;
    try {
      const updated = await api<User>("/api/profile", token, {
        method: "PUT",
        body: JSON.stringify(prefs),
      });
      setUser(updated);
      setPrefs(updated.profile);
      setPriceCap(updated.profile.budget);
      setCheckout(null);
      setChatConfirmation(false);
      setError("");
      await fetchCatalog(updated.profile.budget);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save preferences");
    }
  };
  const previewOrder = async () => {
    try {
      const preview = await api<Preview>("/api/orders/preview", token, {
        method: "POST",
      });
      setCheckout(preview);
      setHighAcknowledged(false);
      setChatConfirmation(false);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not preview order");
    }
  };
  const confirmOrder = async () => {
    if (!checkout) return;
    if (checkout.requires_additional_confirmation && !highAcknowledged) {
      setHighAcknowledged(true);
      return;
    }
    try {
      const placed = await api<Order>("/api/orders", token, {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: checkout.confirmation_id,
          confirm_high_total: checkout.requires_additional_confirmation,
        }),
      });
      setOrder(placed);
      setCheckout(null);
      setCart(
        placed.cart.items.length
          ? {
              items: [],
              total: 0,
              eta_minutes: 0,
              currency: "INR",
              budget: user?.profile.budget ?? 500,
            }
          : null,
      );
      setError("");
    } catch (e) {
      setCheckout(null);
      setError(
        (e instanceof Error ? e.message : "Could not place order") +
          " Preview your cart again.",
      );
    }
  };
  const cancelOrder = async () => {
    if (!order) return;
    try {
      setOrder(
        await api<Order>("/api/orders/" + order.order_id + "/cancel", token, {
          method: "POST",
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not cancel order");
    }
  };
  const search = (event: FormEvent) => {
    event.preventDefault();
    void fetchCatalog().catch((e) =>
      setError(e instanceof Error ? e.message : "Search failed"),
    );
  };
  if (!token) return <AuthScreen onAuth={onAuth} />;
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <Brand />
          <nav aria-label="Main navigation">
            <a href="#discover">Explore</a>
            <a href="#assistant">AI Genie</a>
            <a href="#cart">
              Cart <span className="cart-count">{itemCount}</span>
            </a>
          </nav>
          <div className="header-actions">
            <span className="city-pill">
              ⌖ {user?.profile.city || "Your city"}
            </span>
            <button className="logout-button" onClick={clearSession}>
              Log out
            </button>
          </div>
        </div>
      </header>
      <div className="announcement">
        ✦ Smart choices, delicious possibilities. Every order here is simulated.
      </div>
      {error && (
        <div className="page-width">
          <p className="error-banner" role="alert">
            {error}
          </p>
        </div>
      )}
      <main className="page-width">
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow light">GOOD FOOD, YOUR WAY</span>
            <h1>
              What are you <em>craving?</em>
            </h1>
            <p>
              Explore dishes that respect your preferences, or let the Genie
              help you choose.
            </p>
            <a href="#discover" className="hero-link">
              Explore the menu <span>↗</span>
            </a>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-plate">🍛</div>
            <span className="hero-spark one">✦</span>
            <span className="hero-spark two">✦</span>
            <span className="hero-badge">
              Made for you
              <br />
              <b>100% simulated</b>
            </span>
          </div>
        </section>
        <div className="workspace-grid">
          <aside className="profile-column">
            <section className="surface profile-card">
              <div className="section-top">
                <div>
                  <span className="eyebrow">YOUR PROFILE</span>
                  <h2>Made for you</h2>
                </div>
                <span className="round-icon">♡</span>
              </div>
              {prefs ? (
                <form onSubmit={updateProfile} className="profile-form">
                  <label>
                    City
                    <select
                      value={prefs.city}
                      onChange={(e) =>
                        setPrefs({ ...prefs, city: e.target.value })
                      }
                    >
                      {CITIES.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Diet
                    <select
                      value={prefs.diet}
                      onChange={(e) =>
                        setPrefs({
                          ...prefs,
                          diet: e.target.value as Profile["diet"],
                        })
                      }
                    >
                      {DIETS.map((x) => (
                        <option key={x} value={x}>
                          {DIET_LABELS[x]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Allergens
                    <input
                      value={prefs.allergens.join(", ")}
                      onChange={(e) =>
                        setPrefs({
                          ...prefs,
                          allergens: e.target.value
                            .split(",")
                            .map((x) => x.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="None listed"
                    />
                  </label>
                  <label>
                    Delivery address
                    <input
                      value={prefs.address || ""}
                      onChange={(e) =>
                        setPrefs({ ...prefs, address: e.target.value })
                      }
                      placeholder="Add an address"
                    />
                  </label>
                  <label>
                    Default budget{" "}
                    <strong className="budget-value">
                      {money(prefs.budget)}
                    </strong>
                    <input
                      aria-label="Profile budget"
                      type="range"
                      min="200"
                      max="3000"
                      step="100"
                      value={prefs.budget}
                      onChange={(e) =>
                        setPrefs({ ...prefs, budget: Number(e.target.value) })
                      }
                    />
                  </label>
                  <button className="outline-button" type="submit">
                    Save preferences
                  </button>
                </form>
              ) : (
                <p className="muted">
                  {loading ? "Loading profile…" : "Profile unavailable"}
                </p>
              )}
            </section>
            <section className="tip-card">
              <span className="tip-icon">✦</span>
              <h3>Ask for exactly what you want</h3>
              <p>
                “Make it two” and “less spicy” work as follow-up requests when
                the AI is configured.
              </p>
            </section>
          </aside>
          <div className="center-column">
            <section id="discover" className="discover-section">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">DISCOVER</span>
                  <h2>Find your next favourite</h2>
                  <p>Open restaurants and dishes matched to your profile.</p>
                </div>
                <span className="result-count">{dishes.length} dishes</span>
              </div>
              <form className="search-bar" onSubmit={search}>
                <label className="search-input">
                  <span>⌕</span>
                  <input
                    aria-label="Search food or restaurant"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search dishes, restaurants, cuisines…"
                  />
                </label>
                <select
                  aria-label="Minimum rating"
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                >
                  <option value={0}>Any rating</option>
                  <option value={4}>★ 4.0+</option>
                  <option value={4.5}>★ 4.5+</option>
                </select>
                <select
                  aria-label="Maximum ETA"
                  value={eta}
                  onChange={(e) => setEta(Number(e.target.value))}
                >
                  <option value={0}>Any time</option>
                  <option value={30}>Under 30 min</option>
                  <option value={45}>Under 45 min</option>
                </select>
                <button className="primary-button" type="submit">
                  Search
                </button>
              </form>
              <div className="filter-note">
                <span>✓ Diet & allergy checked</span>
                <label>
                  Max dish price <strong>{money(priceCap)}</strong>
                  <input
                    aria-label="Max dish price"
                    type="range"
                    min="100"
                    max="2000"
                    step="50"
                    value={priceCap}
                    onChange={(e) => setPriceCap(Number(e.target.value))}
                  />
                </label>
              </div>
              {dishes.length ? (
                <div className="food-grid">
                  {dishes.map((d) => (
                    <FoodCard
                      key={d.id}
                      dish={d}
                      onAdd={(d) => void mutateCart(d.id, 1, "add")}
                      onMenu={(id) =>
                        void api<Menu>(
                          "/api/restaurants/" + id + "/menu",
                          token,
                        )
                          .then(setMenu)
                          .catch((e) => setError(String(e)))
                      }
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-results">
                  <span>🍽️</span>
                  <h3>No matching dishes yet</h3>
                  <p>Try another search or a higher price limit.</p>
                </div>
              )}
              {!!restaurants.length && (
                <p className="restaurant-note">
                  From {restaurants.length} open restaurants in{" "}
                  {user?.profile.city}.
                </p>
              )}
            </section>
            <section id="assistant" className="surface assistant-card">
              <div className="assistant-heading">
                <span className="genie-icon">✦</span>
                <div>
                  <span className="eyebrow">YOUR FOOD COMPANION</span>
                  <h2>Ask the Genie</h2>
                  <p>
                    Natural conversation, verified MCP tools, your final say.
                  </p>
                </div>
                <span className="ai-pill">AI AGENT</span>
              </div>
              <div className="chat-history" aria-live="polite">
                {chat.length ? (
                  chat.map((line, i) => (
                    <div key={i} className={"chat-line " + line.role}>
                      <div className="chat-bubble">{line.text}</div>
                    </div>
                  ))
                ) : (
                  <div className="chat-welcome">
                    <span>💬</span>
                    <h3>What's on your mind?</h3>
                    <p>
                      Ask for a dish, a recommendation, or help with your cart.
                    </p>
                    <div className="prompt-list">
                      {PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          onClick={() => void send(prompt)}
                          disabled={busy}
                        >
                          {prompt} ↗
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {busy && (
                  <p className="thinking">✦ Genie is checking the menu…</p>
                )}
              </div>
              {chatConfirmation && (
                <div className="chat-confirm">
                  <div>
                    <b>Confirm this simulated order?</b>
                    <p>Review the cart total before saying yes.</p>
                  </div>
                  <div>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void send("Yes, place the simulated order now.")
                      }
                    >
                      Yes, confirm
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void send("No, do not place the order.")}
                    >
                      No
                    </button>
                  </div>
                </div>
              )}
              {!!traces.length && (
                <details className="tool-details">
                  <summary>
                    Verified tool activity · {traces.length} calls
                  </summary>
                  {traces.map((trace, i) => (
                    <div key={i}>
                      {trace.name}{" "}
                      <span>
                        {trace.latency_ms} ms {trace.error && "· error"}
                      </span>
                    </div>
                  ))}
                </details>
              )}
              <form
                className="chat-compose"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(message);
                }}
              >
                <input
                  aria-label="Message the Genie"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Ask for food, change your cart, or confirm…"
                />
                <button
                  disabled={busy || !message.trim()}
                  type="submit"
                  aria-label="Send message"
                >
                  ➤
                </button>
              </form>
            </section>
          </div>
          <aside id="cart" className="cart-column">
            <section className="surface cart-card">
              <div className="section-top">
                <div>
                  <span className="eyebrow">YOUR BAG</span>
                  <h2>Your cart</h2>
                </div>
                <span className="cart-count large">{itemCount}</span>
              </div>
              {cart?.items.length ? (
                <div className="cart-items">
                  {cart.items.map((item) => (
                    <div className="cart-item" key={item.id}>
                      <span className="cart-emoji">{visual(item.name)}</span>
                      <div className="cart-item-info">
                        <b>{item.name}</b>
                        <small>{item.restaurant_name}</small>
                        <div className="quantity-control">
                          <button
                            aria-label={"Remove one " + item.name}
                            onClick={() =>
                              void mutateCart(item.id, item.quantity - 1, "set")
                            }
                          >
                            −
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            aria-label={"Add one " + item.name}
                            onClick={() =>
                              void mutateCart(item.id, item.quantity + 1, "set")
                            }
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <strong>{money(item.subtotal)}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-cart">
                  <span>🛍️</span>
                  <h3>Your cart is waiting</h3>
                  <p>Add something delicious to get started.</p>
                </div>
              )}
              <div className="cart-summary">
                <div>
                  <span>Estimated delivery</span>
                  <b>{cart?.eta_minutes || 0} min</b>
                </div>
                <div className="total-row">
                  <span>Total</span>
                  <b>{money(cart?.total || 0)}</b>
                </div>
              </div>
              <button
                disabled={!cart?.items.length}
                className="primary-button checkout-button"
                onClick={() => void previewOrder()}
              >
                Preview order <span>→</span>
              </button>
              <p className="simulation-note">
                No payment or real delivery will occur.
              </p>
            </section>
            {checkout && (
              <section className="surface preview-card">
                <span className="eyebrow">FINAL CHECK</span>
                <h3>Ready to confirm?</h3>
                <p>
                  {itemCount} items · {money(checkout.total)} · about{" "}
                  {checkout.eta_minutes} min
                </p>
                {checkout.requires_additional_confirmation && (
                  <p className="high-total">
                    Above ₹2,000: two confirmations are required.
                  </p>
                )}
                <button
                  className="primary-button"
                  onClick={() => void confirmOrder()}
                >
                  {checkout.requires_additional_confirmation &&
                  !highAcknowledged
                    ? "Confirm high total"
                    : highAcknowledged
                      ? "Confirm again & place"
                      : "Place simulated order"}
                </button>
                <button
                  className="text-button"
                  onClick={() => setCheckout(null)}
                >
                  Keep editing cart
                </button>
              </section>
            )}
            {order && (
              <section className="surface order-card">
                <span className="eyebrow">ORDER TRACKING</span>
                <h3>{order.status.replaceAll("_", " ")}</h3>
                <p>Simulated order #{order.order_id.slice(0, 8)}</p>
                <div className="status-track">
                  <span
                    className={
                      order.status === "CANCELLED" ? "cancelled" : "active"
                    }
                  />
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                {!["DELIVERED", "CANCELLED"].includes(order.status) && (
                  <button
                    className="text-button"
                    onClick={() => void cancelOrder()}
                  >
                    Cancel order
                  </button>
                )}
              </section>
            )}
          </aside>
        </div>
      </main>
      {menu && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMenu(null);
          }}
        >
          <section
            className="menu-modal"
            role="dialog"
            aria-modal="true"
            aria-label={"Menu for " + menu.restaurant.name}
          >
            <div className="modal-head">
              <div>
                <span className="eyebrow">RESTAURANT MENU</span>
                <h2>{menu.restaurant.name}</h2>
                <p>
                  {menu.restaurant.cuisine} · ★{" "}
                  {menu.restaurant.rating.toFixed(1)}
                </p>
              </div>
              <button aria-label="Close menu" onClick={() => setMenu(null)}>
                ×
              </button>
            </div>
            <div className="modal-dishes">
              {menu.dishes.map((d) => (
                <div key={d.id}>
                  <span className="modal-food-emoji">{visual(d.name)}</span>
                  <div>
                    <b>{d.name}</b>
                    <small>
                      {d.eligible
                        ? "Fits your profile"
                        : "Does not fit your profile"}{" "}
                      · {d.eta_minutes} min
                    </small>
                  </div>
                  <strong>{money(d.price)}</strong>
                  <button
                    disabled={!d.eligible || !d.restaurant_open}
                    onClick={() => void mutateCart(d.id, 1, "add")}
                  >
                    Add
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
      <footer className="site-footer">
        Twiggy Genie · India AI Open Round 2 · A simulated food experience
      </footer>
    </div>
  );
}
export default App;
