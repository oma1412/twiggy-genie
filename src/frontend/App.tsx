import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  CloudSun,
  Flame,
  UsersRound,
  Heart,
  MapPin,
  Mic,
  MicOff,
  Minus,
  Plus,
  Search,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  UserRound,
  UtensilsCrossed,
  ClipboardList,
  X,
} from "lucide-react";
import { makeRecording, transcribeRecording, type VoiceRecording, type VoiceSignal } from "./voice.js";
import { GroupPage } from "./GroupPage.js";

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
type Suggestions = {
  meal: "breakfast" | "lunch" | "dinner";
  weather:
    | {
        available: true;
        city: string;
        temperature_c: number;
        condition: "rainy" | "hot" | "cool" | "mild";
        observed_at: string;
        source: "Open-Meteo";
      }
    | { available: false; city: string; source: "Open-Meteo" };
  dishes: Dish[];
  prompt: string;
};
type Page = "restaurants" | "menu" | "cart" | "group" | "orders" | "profile";
const PAGES: Page[] = [
  "restaurants",
  "menu",
  "cart",
  "group",
  "orders",
  "profile",
];
const pageFromHash = (): Page => {
  const hash = window.location.hash.slice(1);
  return PAGES.includes(hash as Page) ? (hash as Page) : "restaurants";
};
const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const DIETS: Profile["diet"][] = ["veg", "jain", "eggetarian", "nonveg"];
const DIET_LABELS = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};
const PROMPTS = ["Something Jain and quick", "Find me a dairy-free dessert"];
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
  busy = false,
  showMenu = true,
}: {
  dish: Dish;
  onAdd: (dish: Dish) => void;
  onMenu: (id: string) => void;
  busy?: boolean;
  showMenu?: boolean;
}) {
  return (
    <article className="food-card">
      <div className="food-visual">
        <span className="food-emoji">{visual(dish.name)}</span>
        <small className={dish.veg_type === "nonveg" ? "nonveg" : ""}>
          {dish.veg_type === "veg"
            ? "VEG"
            : dish.veg_type === "egg"
              ? "EGG"
              : "NON-VEG"}
        </small>
      </div>
      <div className="food-body">
        <div className="food-title-row">
          <h3>{dish.name}</h3>
        </div>
        <p className="food-restaurant">{dish.restaurant_name}</p>
        <div className="food-meta">
          <span>
            <Star size={14} fill="currentColor" /> {dish.rating.toFixed(1)}
          </span>
          <span>
            <Clock3 size={14} /> {dish.eta_minutes} min
          </span>
          <span>
            <Flame size={14} /> {dish.spice_level}/5
          </span>
        </div>
        <div className="food-actions">
          <strong>{money(dish.price)}</strong>
          {showMenu && (
            <button
              className="text-button"
              onClick={() => onMenu(dish.restaurant_id)}
            >
              Menu <ArrowUpRight size={14} />
            </button>
          )}
          <button
            className="add-button"
            disabled={busy || !dish.eligible || !dish.restaurant_open}
            onClick={() => onAdd(dish)}
            aria-label={"Add " + dish.name + " to cart"}
          >
            {busy ? (
              "Adding…"
            ) : (
              <>
                <Plus size={15} /> Add
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

function App() {
  const [page, setPage] = useState<Page>(pageFromHash);
  const [token, setToken] = useState(
    () => localStorage.getItem("twiggy-token") || "",
  );
  const [user, setUser] = useState<User | null>(null);
  const [prefs, setPrefs] = useState<Profile | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [directory, setDirectory] = useState<Restaurant[]>([]);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [menuBusy, setMenuBusy] = useState(false);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [cartBusy, setCartBusy] = useState<string | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [priceCap, setPriceCap] = useState(500);
  const [rating, setRating] = useState(0);
  const [eta, setEta] = useState(0);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [message, setMessage] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceStarting, setVoiceStarting] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [voiceSignal, setVoiceSignal] = useState<VoiceSignal>("waiting");
  const [voiceDevices, setVoiceDevices] = useState<MediaDeviceInfo[]>([]);
  const [voiceDevice, setVoiceDevice] = useState("");
  const [voiceDeviceName, setVoiceDeviceName] = useState("");
  const [voiceClip, setVoiceClip] = useState<{ audio: Blob; url: string; quiet: boolean } | null>(null);
  const voiceClipUrl = useRef<string | null>(null);
  const discardVoiceClip = () => {
    if (voiceClipUrl.current) URL.revokeObjectURL(voiceClipUrl.current);
    voiceClipUrl.current = null;
    setVoiceClip(null);
  };
  const [traces, setTraces] = useState<Trace[]>([]);
  const [chatConfirmation, setChatConfirmation] = useState(false);
  const [checkout, setCheckout] = useState<Preview | null>(null);
  const [highAcknowledged, setHighAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const chatScroll = useRef<HTMLDivElement>(null);
  const voiceRef = useRef<VoiceRecording | null>(null);
  const voiceEpoch = useRef(0);
  const voiceAbort = useRef<AbortController | null>(null);
  const voiceSupported = !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
  const refreshVoiceDevices = async () => {
    try {
      const devices = await navigator.mediaDevices?.enumerateDevices();
      setVoiceDevices((devices ?? []).filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications"));
    } catch { /* no device list until permission is granted */ }
  };
  useEffect(() => { if (voiceSupported) void refreshVoiceDevices(); }, [voiceSupported]);
  const cancelVoice = () => {
    voiceEpoch.current++;
    voiceRef.current?.cancel();
    voiceRef.current = null;
    voiceAbort.current?.abort();
    voiceAbort.current = null;
  };
  useEffect(() => () => {
    cancelVoice();
    if (voiceClipUrl.current) URL.revokeObjectURL(voiceClipUrl.current);
  }, []);
  const sendVoiceClip = async () => {
    if (!voiceClip || listening || voiceStarting || transcribing || busy) return;
    const epoch = voiceEpoch.current;
    setVoiceError("");
    setTranscribing(true);
    const abort = new AbortController();
    voiceAbort.current = abort;
    try {
      const draft = await transcribeRecording(voiceClip.audio, token, abort.signal);
      if (epoch === voiceEpoch.current) { setMessage(draft); discardVoiceClip(); }
    } catch (e) {
      if (epoch === voiceEpoch.current) setVoiceError(e instanceof Error ? e.message : "Transcription unavailable. Try again or type.");
    } finally {
      if (epoch === voiceEpoch.current) { voiceAbort.current = null; setTranscribing(false); }
    }
  };
  const toggleVoice = async () => {
    if (listening) {
      voiceRef.current?.stop();
      return;
    }
    if (!voiceSupported || voiceStarting || transcribing || busy) return;
    const epoch = ++voiceEpoch.current;
    discardVoiceClip();
    setVoiceStarting(true);
    setVoiceError("");
    setVoiceSignal("waiting");
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: voiceDevice ? { deviceId: { exact: voiceDevice } } : true });
      if (epoch !== voiceEpoch.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      setVoiceDeviceName(stream.getAudioTracks()[0]?.label || "Selected microphone");
      void refreshVoiceDevices();
      const failed = (message: string) => {
        if (epoch !== voiceEpoch.current) return;
        voiceRef.current = null;
        setListening(false);
        setVoiceError(message);
      };
      voiceRef.current = makeRecording(stream, (audio, quiet) => {
        if (epoch !== voiceEpoch.current) return;
        voiceRef.current = null;
        setListening(false);
        const url = URL.createObjectURL(audio);
        voiceClipUrl.current = url;
        setVoiceClip({ audio, url, quiet });
        if (quiet) setVoiceError("Very quiet input detected. Play your recording to check the microphone.");
      }, failed, (signal) => { if (epoch === voiceEpoch.current) setVoiceSignal(signal); });
      setListening(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (epoch === voiceEpoch.current) setVoiceError("Microphone could not start. Check permission or type.");
    } finally {
      if (epoch === voiceEpoch.current) setVoiceStarting(false);
    }
  };
  const navigate = (next: Page) => {
    if (window.location.hash !== `#${next}`)
      window.history.pushState(null, "", `#${next}`);
    setPage(next);
    setError("");
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    const sync = () => setPage(pageFromHash());
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => window.scrollTo(0, 0));
    return () => cancelAnimationFrame(frame);
  }, [page, loading]);
  useEffect(() => {
    if (chatScroll.current)
      chatScroll.current.scrollTop = chatScroll.current.scrollHeight;
  }, [chat, busy, chatConfirmation]);
  const itemCount = useMemo(
    () => cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0,
    [cart],
  );
  const mealPrompt = useMemo(() => {
    const hour = new Date().getHours();
    const meal = hour < 11 ? "breakfast" : hour < 16 ? "lunch" : "dinner";
    const diet =
      user?.profile.diet === "jain"
        ? "Jain"
        : user?.profile.diet === "nonveg"
          ? "non-vegetarian"
          : user?.profile.diet === "eggetarian"
            ? "eggetarian"
            : "vegetarian";
    const article = diet === "eggetarian" ? "an" : "a";
    return `Suggest ${article} ${diet} ${meal} under ${money(user?.profile.budget ?? 500)}`;
  }, [user?.profile.diet, user?.profile.budget]);
  const clearSession = () => {
    cancelVoice();
    discardVoiceClip();
    setListening(false);
    setVoiceStarting(false);
    setTranscribing(false);
    setVoiceError("");
    setMessage("");
    localStorage.removeItem("twiggy-token");
    setToken("");
    setUser(null);
    setPrefs(null);
    setCart(null);
    setOrder(null);
    setDishes([]);
    setRestaurants([]);
    setQuery("");
    setSubmittedQuery("");
    setTraces([]);
    setChatConfirmation(false);
    setHighAcknowledged(false);
    setChat([]);
    setSuggestions(null);
    setDirectory([]);
    setMenu(null);
    setCheckout(null);
    setError("");
  };
  const onAuth = (value: string) => {
    localStorage.setItem("twiggy-token", value);
    setError("");
    setToken(value);
    navigate(
      new URLSearchParams(window.location.search).has("group")
        ? "group"
        : "restaurants",
    );
  };
  const fetchCatalog = async (
    cap = priceCap,
    q = query,
    minRating = rating,
    maxEta = eta,
  ) => {
    setCatalogBusy(true);
    const params = new URLSearchParams({ limit: "24", max_price: String(cap) });
    if (q.trim()) params.set("query", q.trim());
    if (minRating) params.set("min_rating", String(minRating));
    if (maxEta) params.set("max_eta_minutes", String(maxEta));
    try {
      const found = await api<{ dishes: Dish[]; restaurants: Restaurant[] }>(
        "/api/restaurants?" + params.toString(),
        token,
      );
      const term = q.trim().toLocaleLowerCase();
      setDishes(
        term
          ? [...found.dishes].sort(
              (a, b) =>
                Number(b.name.toLocaleLowerCase().includes(term)) -
                Number(a.name.toLocaleLowerCase().includes(term)),
            )
          : found.dishes,
      );
      setRestaurants(found.restaurants);
    } finally {
      setCatalogBusy(false);
    }
  };
  const openMenu = async (id: string) => {
    setMenuBusy(true);
    navigate("menu");
    try {
      setMenu(await api<Menu>("/api/restaurants/" + id + "/menu", token));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load menu");
    } finally {
      setMenuBusy(false);
    }
  };
  const refreshCart = async () => setCart(await api<Cart>("/api/cart", token));
  const refreshOrder = async () => {
    try {
      setOrder(await api<Order>("/api/orders/latest", token));
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
      setOrder(null);
    }
  };
  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const [profile, currentCart, cityRestaurants] = await Promise.all([
          api<User>("/api/profile", token),
          api<Cart>("/api/cart", token),
          api<Restaurant[]>("/api/restaurant-directory", token),
        ]);
        if (!active) return;
        setUser(profile);
        setPrefs(profile.profile);
        setPriceCap(profile.profile.budget);
        setCart(currentCart);
        setDirectory(cityRestaurants);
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
        } catch {
          if (active) setOrder(null);
        }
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
  useEffect(() => {
    if (!token || !user) return;
    let active = true;
    setSuggestions(null);
    void api<Suggestions>("/api/suggestions", token)
      .then((result) => {
        if (active) setSuggestions(result);
      })
      .catch(() => {
        if (active) setSuggestions(null);
      });
    return () => {
      active = false;
    };
  }, [
    token,
    user?.profile.city,
    user?.profile.diet,
    user?.profile.budget,
    user?.profile.allergens.join(","),
  ]);
  const mutateCart = async (
    dishId: string,
    quantity: number,
    mode: "add" | "set" | "remove",
  ) => {
    setCartBusy(dishId);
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
    } finally {
      setCartBusy(null);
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
    setProfileBusy(true);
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
      setMenu(null);
      setError("");
      await Promise.all([
        api<Restaurant[]>("/api/restaurant-directory", token).then(
          setDirectory,
        ),
        fetchCatalog(updated.profile.budget),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save preferences");
    } finally {
      setProfileBusy(false);
    }
  };
  const previewOrder = async () => {
    setPreviewBusy(true);
    try {
      const preview = await api<Preview>("/api/orders/preview", token, {
        method: "POST",
      });
      setCheckout(preview);
      setHighAcknowledged(false);
      setChatConfirmation(false);
      setError("");
      navigate("cart");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not preview order");
    } finally {
      setPreviewBusy(false);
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
      navigate("orders");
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
    setSubmittedQuery(query.trim());
    navigate("restaurants");
    window.scrollTo({ top: 0, behavior: "auto" });
    void fetchCatalog().catch((e) =>
      setError(e instanceof Error ? e.message : "Search failed"),
    );
  };
  if (!token) return <AuthScreen onAuth={onAuth} />;
  const navigation = [
    { id: "restaurants" as Page, label: "Restaurants", icon: Store },
    { id: "menu" as Page, label: "Menu", icon: UtensilsCrossed },
    { id: "cart" as Page, label: "Cart", icon: ShoppingBag },
    { id: "group" as Page, label: "Group order", icon: UsersRound },
    { id: "orders" as Page, label: "Orders", icon: ClipboardList },
    { id: "profile" as Page, label: "Profile", icon: UserRound },
  ];
  const stages = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ];
  const stageIndex = order ? stages.indexOf(order.status) : -1;
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <button
            className="brand-button"
            onClick={() => navigate("restaurants")}
            aria-label="Twiggy Genie home"
          >
            <Brand />
          </button>
          <form className="header-search" onSubmit={search} role="search">
            <Search size={20} aria-hidden="true" />
            <input
              aria-label="Search dishes, restaurants or cuisines"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dishes, restaurants or cuisines"
            />
            <button type="submit" disabled={catalogBusy}>
              {catalogBusy ? "Searching…" : "Search"}
              <ArrowRight size={16} />
            </button>
          </form>
          <div className="header-actions">
            <button
              className="location-button"
              onClick={() => navigate("profile")}
            >
              <MapPin size={18} />
              <span>
                <small>DELIVERING IN</small>
                {user?.profile.city ?? "Your city"}
              </span>
            </button>
            <button
              className="header-bag"
              onClick={() => navigate("cart")}
              aria-label={`Cart with ${itemCount} items`}
            >
              <ShoppingBag size={21} />
              <span>{itemCount}</span>
            </button>
            <button className="logout-button" onClick={clearSession}>
              Log out
            </button>
          </div>
        </div>
        <nav className="nav-row" aria-label="Main navigation">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={page === id ? "active" : ""}
              aria-current={page === id ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={18} strokeWidth={1.9} />
              {label}
              {id === "cart" && itemCount > 0 && (
                <span className="nav-count">{itemCount}</span>
              )}
            </button>
          ))}
        </nav>
      </header>

      <div className="workspace-shell">
        <main className="main-page" id="main-content">
          {error && (
            <div className="error-banner" role="alert">
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss error">
                <X size={16} />
              </button>
            </div>
          )}
          {loading ? (
            <div className="loading-page" role="status">
              <div className="loading-orb">
                <Sparkles size={27} />
              </div>
              <h2>Preparing your table</h2>
              <p>Checking your profile and the local menu…</p>
            </div>
          ) : page === "restaurants" ? (
            <>
              {!submittedQuery && (
                <>
                  <section className="page-hero">
                    <div className="hero-copy">
                      <span className="eyebrow">GOOD FOOD, MADE PERSONAL</span>
                      <h1>
                        Find something <em>worth craving.</em>
                      </h1>
                      <p>
                        Explore open restaurants and dishes chosen for your
                        diet, city and budget.
                      </p>
                      <div className="hero-buttons">
                        <button
                          className="primary-button"
                          onClick={() => void openMenu(directory[0]?.id ?? "")}
                          disabled={!directory.length}
                        >
                          Explore a menu <ArrowRight size={17} />
                        </button>
                        <span>
                          <Check size={16} /> Every order is simulated
                        </span>
                      </div>
                    </div>
                    <div className="hero-art" aria-hidden="true">
                      <div className="hero-plate">🍛</div>
                      <div className="hero-spark one">✦</div>
                      <div className="hero-spark two">✦</div>
                      <span className="hero-badge">
                        Fresh picks
                        <br />
                        <strong>for you</strong>
                      </span>
                    </div>
                  </section>
                  <section className="page-section">
                    <div className="section-heading">
                      <div>
                        <span className="eyebrow">EXPLORE YOUR CITY</span>
                        <h2>Restaurants in {user?.profile.city}</h2>
                        <p>
                          Open kitchens and familiar favorites, all in one
                          place.
                        </p>
                      </div>
                      <span className="result-count">
                        {directory.length} open
                      </span>
                    </div>
                    <div className="restaurant-grid">
                      {directory.map((restaurant, index) => (
                        <button
                          key={restaurant.id}
                          className="restaurant-card"
                          onClick={() => void openMenu(restaurant.id)}
                        >
                          <span className={`restaurant-art tone-${index % 4}`}>
                            <UtensilsCrossed size={29} strokeWidth={1.5} />
                          </span>
                          <span className="restaurant-info">
                            <small>{restaurant.cuisine}</small>
                            <strong>{restaurant.name}</strong>
                            <span>
                              <Star size={14} fill="currentColor" />{" "}
                              {restaurant.rating.toFixed(1)} <i />{" "}
                              {restaurant.city}
                            </span>
                          </span>
                          <ArrowUpRight
                            className="restaurant-arrow"
                            size={19}
                          />
                        </button>
                      ))}
                    </div>
                  </section>
                </>
              )}
              <section
                className={submittedQuery ? "search-results" : "page-section"}
              >
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">
                      {submittedQuery ? "SEARCH RESULTS" : "CURATED FOR YOU"}
                    </span>
                    <h2>
                      {submittedQuery
                        ? `Results for “${submittedQuery}”`
                        : "Explore the menu"}
                    </h2>
                    <p>Every dish shown respects your profile restrictions.</p>
                  </div>
                  <div className="search-result-actions">
                    {submittedQuery && (
                      <button
                        className="text-button"
                        onClick={() => {
                          setQuery("");
                          setSubmittedQuery("");
                          void fetchCatalog(priceCap, "").catch((err) =>
                            setError(String(err)),
                          );
                        }}
                      >
                        <X size={15} /> Clear search
                      </button>
                    )}
                    <span className="result-count">{dishes.length} dishes</span>
                  </div>
                </div>
                <div className="filter-row">
                  <span className="filter-label">
                    <SlidersHorizontal size={17} /> Filters
                  </span>
                  <label>
                    Price
                    <select
                      aria-label="Max dish price"
                      value={priceCap}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setPriceCap(value);
                        void fetchCatalog(value).catch((err) =>
                          setError(String(err)),
                        );
                      }}
                    >
                      <option value="300">Under ₹300</option>
                      <option value="500">Under ₹500</option>
                      <option value="800">Under ₹800</option>
                      <option value="1200">Under ₹1,200</option>
                      <option value="2000">Any price</option>
                    </select>
                  </label>
                  <label>
                    Rating
                    <select
                      aria-label="Minimum rating"
                      value={rating}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setRating(value);
                        void fetchCatalog(priceCap, query, value, eta).catch(
                          (err) => setError(String(err)),
                        );
                      }}
                    >
                      <option value="0">Any rating</option>
                      <option value="4">4.0+</option>
                      <option value="4.5">4.5+</option>
                    </select>
                  </label>
                  <label>
                    Delivery
                    <select
                      aria-label="Maximum ETA"
                      value={eta}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setEta(value);
                        void fetchCatalog(priceCap, query, rating, value).catch(
                          (err) => setError(String(err)),
                        );
                      }}
                    >
                      <option value="0">Any time</option>
                      <option value="30">Under 30 min</option>
                      <option value="45">Under 45 min</option>
                    </select>
                  </label>
                  <span className="filter-safe">
                    <Check size={15} /> Diet and allergy checked
                  </span>
                </div>
                {catalogBusy ? (
                  <div className="food-grid">
                    {Array.from({ length: 4 }, (_, i) => (
                      <div className="food-skeleton" key={i} />
                    ))}
                  </div>
                ) : dishes.length ? (
                  <div className="food-grid">
                    {dishes.map((dish) => (
                      <FoodCard
                        key={dish.id}
                        dish={dish}
                        busy={cartBusy === dish.id}
                        onAdd={(value) => void mutateCart(value.id, 1, "add")}
                        onMenu={(id) => void openMenu(id)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <Search size={31} />
                    <h3>No matching dishes</h3>
                    <p>Try a different search or relax a filter.</p>
                  </div>
                )}
              </section>
            </>
          ) : page === "menu" ? (
            <>
              <div className="page-heading">
                <button
                  className="back-link"
                  onClick={() => navigate("restaurants")}
                >
                  <ArrowLeft size={17} /> Restaurants
                </button>
                <span className="eyebrow">RESTAURANT MENU</span>
                <h1>{menu?.restaurant.name ?? "Choose a restaurant"}</h1>
                <p>
                  {menu
                    ? `${menu.restaurant.cuisine} · ${menu.restaurant.city} · ${menu.restaurant.rating.toFixed(1)} stars`
                    : "Select a restaurant to browse its full menu."}
                </p>
              </div>
              {menuBusy ? (
                <div className="loading-page">
                  <div className="loading-orb">
                    <UtensilsCrossed size={26} />
                  </div>
                  <h2>Loading menu</h2>
                </div>
              ) : menu ? (
                <>
                  <div className="menu-summary">
                    <span>
                      <Star size={17} fill="currentColor" />{" "}
                      {menu.restaurant.rating.toFixed(1)} rating
                    </span>
                    <span>
                      <MapPin size={17} /> {menu.restaurant.city}
                    </span>
                    <span>
                      <Check size={17} />{" "}
                      {menu.restaurant.is_open ? "Open now" : "Closed"}
                    </span>
                  </div>
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">FRESH FROM THE KITCHEN</span>
                      <h2>What looks good?</h2>
                      <p>Unavailable or incompatible dishes cannot be added.</p>
                    </div>
                    <span className="result-count">
                      {menu.dishes.length} dishes
                    </span>
                  </div>
                  <div className="food-grid">
                    {menu.dishes.map((dish) => (
                      <FoodCard
                        key={dish.id}
                        dish={dish}
                        showMenu={false}
                        busy={cartBusy === dish.id}
                        onAdd={(value) => void mutateCart(value.id, 1, "add")}
                        onMenu={() => {}}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <div className="restaurant-grid">
                  {directory.map((restaurant, index) => (
                    <button
                      key={restaurant.id}
                      className="restaurant-card"
                      onClick={() => void openMenu(restaurant.id)}
                    >
                      <span className={`restaurant-art tone-${index % 4}`}>
                        <UtensilsCrossed size={29} />
                      </span>
                      <span className="restaurant-info">
                        <small>{restaurant.cuisine}</small>
                        <strong>{restaurant.name}</strong>
                        <span>
                          <Star size={14} fill="currentColor" />{" "}
                          {restaurant.rating.toFixed(1)}
                        </span>
                      </span>
                      <ChevronRight size={19} />
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : page === "group" ? (
            user ? (
              <GroupPage token={token} userId={user.id} />
            ) : (
              <div className="loading-page" role="status">
                Loading group…
              </div>
            )
          ) : page === "cart" ? (
            <>
              <div className="page-heading">
                <span className="eyebrow">YOUR SELECTION</span>
                <h1>Your cart</h1>
                <p>Take a final look before placing a simulated order.</p>
              </div>
              {cart?.items.length ? (
                <div className="checkout-layout">
                  <section className="surface cart-page-card">
                    <div className="section-heading compact">
                      <div>
                        <h2>Items in your cart</h2>
                        <p>
                          {itemCount} {itemCount === 1 ? "item" : "items"}
                        </p>
                      </div>
                    </div>
                    <div className="cart-items">
                      {cart.items.map((item) => (
                        <div className="cart-item" key={item.id}>
                          <span className="cart-emoji">
                            {visual(item.name)}
                          </span>
                          <div className="cart-item-info">
                            <b>{item.name}</b>
                            <small>
                              {item.restaurant_name} · {item.eta_minutes} min
                            </small>
                            <div className="quantity-control">
                              <button
                                disabled={cartBusy === item.id}
                                aria-label={`Remove one ${item.name}`}
                                onClick={() =>
                                  void mutateCart(
                                    item.id,
                                    item.quantity - 1,
                                    "set",
                                  )
                                }
                              >
                                <Minus size={15} />
                              </button>
                              <span>{item.quantity}</span>
                              <button
                                disabled={cartBusy === item.id}
                                aria-label={`Add one ${item.name}`}
                                onClick={() =>
                                  void mutateCart(
                                    item.id,
                                    item.quantity + 1,
                                    "set",
                                  )
                                }
                              >
                                <Plus size={15} />
                              </button>
                            </div>
                          </div>
                          <strong>{money(item.subtotal)}</strong>
                        </div>
                      ))}
                    </div>
                    <button
                      className="text-button"
                      onClick={() => navigate("restaurants")}
                    >
                      <ArrowLeft size={16} /> Add more food
                    </button>
                  </section>
                  <div className="checkout-side">
                    <section className="surface summary-card">
                      <span className="eyebrow">ORDER SUMMARY</span>
                      <div>
                        <span>Items</span>
                        <b>{itemCount}</b>
                      </div>
                      <div>
                        <span>Estimated delivery</span>
                        <b>{cart.eta_minutes} min</b>
                      </div>
                      <div className="summary-total">
                        <span>Total</span>
                        <b>{money(cart.total)}</b>
                      </div>
                      <button
                        className="primary-button"
                        disabled={previewBusy || !!cartBusy}
                        onClick={() => void previewOrder()}
                      >
                        {previewBusy ? "Preparing preview…" : "Preview order"}
                        <ArrowRight size={17} />
                      </button>
                      <p>No payment or real delivery will occur.</p>
                    </section>
                    {checkout && (
                      <section className="surface preview-card">
                        <span className="eyebrow">CONFIRMATION</span>
                        <h3>Ready when you are</h3>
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
                  </div>
                </div>
              ) : (
                <div className="empty-state">
                  <ShoppingBag size={39} />
                  <h2>Your cart is waiting</h2>
                  <p>Browse the menu and add something you love.</p>
                  <button
                    className="primary-button"
                    onClick={() => navigate("restaurants")}
                  >
                    Explore restaurants <ArrowRight size={17} />
                  </button>
                </div>
              )}
            </>
          ) : page === "orders" ? (
            <>
              <div className="page-heading">
                <span className="eyebrow">ORDER TRACKING</span>
                <h1>Your orders</h1>
                <p>Follow the status of your latest simulated order.</p>
              </div>
              {order ? (
                <div className="orders-layout">
                  <section className="surface order-page-card">
                    <div className="order-heading">
                      <span className="order-icon">
                        <ShoppingBag size={24} />
                      </span>
                      <div>
                        <span className="eyebrow">
                          ORDER #{order.order_id.slice(0, 8)}
                        </span>
                        <h2>{order.status.replaceAll("_", " ")}</h2>
                        <p>
                          Placed {new Date(order.placed_at).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    {order.status === "CANCELLED" ? (
                      <div className="cancelled-note">
                        This simulated order was cancelled.
                      </div>
                    ) : (
                      <div className="order-timeline">
                        {stages.map((stage, index) => (
                          <div
                            className={index <= stageIndex ? "complete" : ""}
                            key={stage}
                          >
                            <span>
                              {index <= stageIndex ? (
                                <Check size={14} />
                              ) : (
                                index + 1
                              )}
                            </span>
                            <div>
                              <strong>{stage.replaceAll("_", " ")}</strong>
                              <small>
                                {index <= stageIndex ? "Completed" : "Upcoming"}
                              </small>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {!["DELIVERED", "CANCELLED"].includes(order.status) && (
                      <button
                        className="outline-button danger"
                        onClick={() => void cancelOrder()}
                      >
                        Cancel order
                      </button>
                    )}
                  </section>
                  <section className="surface order-receipt">
                    <span className="eyebrow">ORDER DETAILS</span>
                    {order.cart.items.map((item) => (
                      <div key={item.id}>
                        <span>
                          {item.quantity} × {item.name}
                        </span>
                        <b>{money(item.subtotal)}</b>
                      </div>
                    ))}
                    <div className="summary-total">
                      <span>Total</span>
                      <b>{money(order.cart.total)}</b>
                    </div>
                    <p>Every order on Twiggy Genie is a simulation.</p>
                  </section>
                </div>
              ) : (
                <div className="empty-state">
                  <ClipboardList size={39} />
                  <h2>No orders yet</h2>
                  <p>
                    When you confirm a simulated order, it will appear here.
                  </p>
                  <button
                    className="primary-button"
                    onClick={() => navigate("restaurants")}
                  >
                    Find something good <ArrowRight size={17} />
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="page-heading">
                <span className="eyebrow">MADE FOR YOU</span>
                <h1>Your profile</h1>
                <p>
                  Keep your food preferences and delivery details up to date.
                </p>
              </div>
              <div className="profile-layout">
                <section className="surface profile-page-card">
                  <div className="section-heading compact">
                    <div>
                      <h2>Food preferences</h2>
                      <p>Used to filter every dish and protect your cart.</p>
                    </div>
                    <span className="profile-icon">
                      <Heart size={21} />
                    </span>
                  </div>
                  {prefs && (
                    <form onSubmit={updateProfile} className="profile-form">
                      <label>
                        City
                        <select
                          value={prefs.city}
                          onChange={(e) =>
                            setPrefs({ ...prefs, city: e.target.value })
                          }
                        >
                          {CITIES.map((city) => (
                            <option key={city}>{city}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Eating preference
                        <select
                          value={prefs.diet}
                          onChange={(e) =>
                            setPrefs({
                              ...prefs,
                              diet: e.target.value as Profile["diet"],
                            })
                          }
                        >
                          {DIETS.map((diet) => (
                            <option key={diet} value={diet}>
                              {DIET_LABELS[diet]}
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
                                .map((item) => item.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="e.g. peanut, dairy"
                        />
                      </label>
                      <label>
                        Delivery address
                        <input
                          value={prefs.address || ""}
                          onChange={(e) =>
                            setPrefs({ ...prefs, address: e.target.value })
                          }
                          placeholder="Where should we imagine delivery?"
                        />
                      </label>
                      <label className="full-field">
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
                            setPrefs({
                              ...prefs,
                              budget: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                      <button
                        className="primary-button"
                        disabled={profileBusy}
                        type="submit"
                      >
                        {profileBusy ? "Saving…" : "Save preferences"}
                        <ArrowRight size={17} />
                      </button>
                    </form>
                  )}
                </section>
                <aside className="profile-help">
                  <Sparkles size={23} />
                  <h3>Thoughtful by default</h3>
                  <p>
                    Diet, allergens and city are checked by the server before a
                    dish can enter your cart. Profile changes also invalidate an
                    older order preview.
                  </p>
                </aside>
              </div>
            </>
          )}
        </main>

        <aside className="genie-panel" aria-label="AI Genie chat">
          <div className="genie-panel-head">
            <div className="genie-avatar">
              <Sparkles size={23} />
            </div>
            <div>
              <span className="eyebrow">YOUR FOOD COMPANION</span>
              <h2>AI Genie</h2>
              <p>Ask, choose, and stay in control.</p>
            </div>
            <span className="genie-online" title="Connected to MCP tools" />
          </div>
          <div className="genie-messages" ref={chatScroll} aria-live="polite">
            {chat.length ? (
              chat.map((line, index) => (
                <div key={index} className={`chat-line ${line.role}`}>
                  <div className="chat-bubble">{line.text}</div>
                </div>
              ))
            ) : (
              <div className="chat-welcome">
                <span className="welcome-icon">
                  <Sparkles size={27} />
                </span>
                <h3>What sounds good?</h3>
                <p>
                  I can help you find food, build a cart and check your choices.
                </p>
                <div className="prompt-list">
                  {[suggestions?.prompt ?? mealPrompt, ...PROMPTS].map(
                    (prompt) => (
                      <button
                        key={prompt}
                        onClick={() => void send(prompt)}
                        disabled={busy}
                      >
                        {prompt}
                        <ArrowUpRight size={14} />
                      </button>
                    ),
                  )}
                </div>
                {suggestions && suggestions.dishes.length > 0 && (
                  <div className="context-picks">
                    <div className="context-picks-head">
                      <CloudSun size={17} />
                      <div>
                        <strong>
                          {suggestions.weather.available
                            ? `${suggestions.weather.city}: ${Math.round(suggestions.weather.temperature_c)}°C, ${suggestions.weather.condition}`
                            : `Ideas for ${suggestions.meal}`}
                        </strong>
                        <small>
                          {suggestions.weather.available
                            ? "Current conditions · Open-Meteo"
                            : "Time and profile based"}
                        </small>
                      </div>
                    </div>
                    {suggestions.dishes.map((dish) => (
                      <button
                        key={dish.id}
                        className="context-pick"
                        onClick={() => void mutateCart(dish.id, 1, "add")}
                        disabled={!!cartBusy}
                      >
                        <span>{visual(dish.name)}</span>
                        <span>
                          <strong>{dish.name}</strong>
                          <small>
                            {dish.restaurant_name} · {money(dish.price)}
                          </small>
                        </span>
                        <Plus size={15} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {busy && (
              <div className="thinking">
                <span className="thinking-dots">
                  <i />
                  <i />
                  <i />
                </span>{" "}
                Genie is checking the menu…
              </div>
            )}
            {!!traces.length && (
              <details className="tool-details">
                <summary>
                  Verified tool activity · {traces.length} calls
                </summary>
                {traces.map((trace, index) => (
                  <div key={index}>
                    {trace.name}
                    <span>
                      {trace.latency_ms} ms {trace.error && "· error"}
                    </span>
                  </div>
                ))}
              </details>
            )}
          </div>
          {chatConfirmation && (
            <div className="chat-confirm">
              <div>
                <strong>Ready to confirm?</strong>
                <p>Review your cart total before saying yes.</p>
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
          <form
            className="chat-compose"
            onSubmit={(event) => {
              event.preventDefault();
              void send(message);
            }}
          >
            <input
              aria-label="Message the Genie"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Ask the Genie anything about food…"
              maxLength={4000}
            />
            <button
              className={`mic-button ${listening ? "listening" : ""}`}
              disabled={!voiceSupported || busy || voiceStarting || transcribing}
              onClick={toggleVoice}
              type="button"
              aria-label={listening ? "Stop voice recording" : "Start voice recording"}
              aria-pressed={listening}
              title={voiceSupported ? "Record speech; stop to preview locally" : "Microphone unavailable in this browser"}
            >
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
            <button
              disabled={busy || !message.trim()}
              type="submit"
              aria-label="Send message"
            >
              <Send size={19} />
            </button>
          </form>
          <div className="voice-meta" aria-live="polite">
            {voiceSupported ? (
              <span>
                {voiceError || (voiceStarting ? "Waiting for microphone permission..." : listening ? (voiceSignal === "heard" ? "Input detected! Tap stop to review your recording." : voiceSignal === "quiet" ? "Recording: no signal yet. Speak close to the microphone." : "Recording. Tap stop to review (30s max).") : transcribing ? "Transcribing with Groq Whisper..." : "Record Hindi + English, then preview locally before sending to Groq.")}
              </span>
            ) : (
              <span>Microphone unavailable here. You can still type.</span>
            )}
          </div>
          {voiceSupported && <div className="voice-device">
            <label htmlFor="genie-microphone">Microphone</label>
            <select id="genie-microphone" value={voiceDevice} onChange={(e) => { setVoiceDevice(e.target.value); setVoiceError(""); }} disabled={listening || voiceStarting || transcribing}>
              <option value="">System default</option>
              {voiceDevices.map((device, i) => <option key={device.deviceId} value={device.deviceId}>{device.label || ("Microphone " + (i + 1))}</option>)}
            </select>
          </div>}
          {listening && voiceDeviceName && <p className="voice-device-name">Using: {voiceDeviceName}</p>}
          {voiceClip && <div className="voice-preview">
            <span>Listen to your recording before sending it to Groq.</span>
            <audio controls src={voiceClip.url} preload="metadata" aria-label="Local microphone recording" />
            <div className="voice-preview-actions">
              <button type="button" onClick={discardVoiceClip} disabled={transcribing}>Discard</button>
              <button type="button" onClick={sendVoiceClip} disabled={transcribing || busy}>{transcribing ? "Transcribing..." : "Transcribe with Groq"}</button>
            </div>
            {voiceClip.quiet && <span>If you cannot hear your voice, check Windows input volume or select another microphone.</span>}
          </div>}
          <p className="genie-footnote">
            <Check size={13} /> Verified tools · Simulated orders only
          </p>
        </aside>
      </div>
      <footer className="site-footer">
        Twiggy Genie · India AI Open Round 2 · A simulated food experience
      </footer>
    </div>
  );
}
export default App;
