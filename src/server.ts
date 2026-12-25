import "dotenv/config";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Commerce, Problem } from "./commerce.js";
import { makeMcp } from "./mcp.js";
import { createAgentSession, AgentSession } from "./agent.js";
import { contextSuggestions, WeatherService } from "./weather.js";
import { GroupOrders } from "./group.js";
import { transcribeAudio, MAX_AUDIO_BYTES, type Transcriber } from "./transcribe.js";
export function voiceHourlyLimit(raw = process.env.VOICE_REQUESTS_PER_HOUR): number {
  const value = Number(raw ?? 10);
  return Number.isInteger(value) && value >= 1 && value <= 60 ? value : 10;
}

export function createApp(c: Commerce, weather = new WeatherService(), transcriber: Transcriber = transcribeAudio) {
  const app = express();
  const groups = new GroupOrders(c);
  app.disable("x-powered-by");
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 0));
  app.use(express.json({ limit: "64kb" }));
  const limiter = (limit: number, message = "Too many requests. Please try again later.") =>
    rateLimit({
      windowMs: 60 * 60_000,
      limit,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      handler: (_req, res) =>
        res
          .status(429)
          .json({ error: message }),
    });
  const accountLimiter = limiter(60);
  const chatLimiter = limiter(60);
  const auth = (req: express.Request) =>
    c.authenticate(req.get("authorization"));
  const agents = new Map<string, AgentSession>();
  const voiceLimit = voiceHourlyLimit();
  const speechLimiter = limiter(voiceLimit, `Twiggy voice limit reached (${voiceLimit} recordings per hour). Try again later, or type your request.`);
  app.post("/api/voice/transcribe",
    (req, _res, next) => { auth(req); next(); }, speechLimiter,
    express.raw({ type: ["audio/webm", "audio/ogg", "audio/mp4", "audio/wav", "audio/mpeg"], limit: MAX_AUDIO_BYTES }),
    async (req, res) => {
      const mime = (req.get("content-type") ?? "").split(";")[0].toLowerCase();
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        throw new Problem(400, "A short audio recording is required");
      const text = await transcriber(req.body, mime);
      res.json({ text });
    },
  );
  app.get("/health", (_req, res) =>
    res.json({
      ok: true,
      restaurants: c.restaurants.length,
      dishes: c.dishes.length,
    }),
  );
  app.post("/api/eval/token", accountLimiter, (req, res) =>
    res.json({ token: c.create(req.body).token }),
  );
  app.post("/api/signup", accountLimiter, (req, res) => {
    const a = z
      .object({
        email: z.string().email(),
        password: z.string().min(8).max(128),
        profile: z.unknown(),
      })
      .parse(req.body);
    res.status(201).json(c.create(a.profile, a.email, a.password));
  });
  app.post("/api/login", accountLimiter, (req, res) => {
    const a = z
      .object({ email: z.string().email(), password: z.string().max(128) })
      .parse(req.body);
    res.json(c.login(a.email, a.password));
  });
  app.get("/api/profile", (req, res) => res.json(auth(req)));
  app.put("/api/profile", (req, res) =>
    res.json(c.updateProfile(auth(req), req.body)),
  );
  app.get("/api/restaurant-directory", (req, res) => {
    const user = auth(req);
    res.json(
      c.restaurants
        .filter(
          (restaurant) =>
            restaurant.city === user.profile.city && restaurant.is_open,
        )
        .sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name))
        .map((restaurant) => c.publicRestaurant(restaurant)),
    );
  });
  app.get("/api/suggestions", async (req, res) => {
    const user = auth(req);
    res.json(
      contextSuggestions(c, user, await weather.current(user.profile.city)),
    );
  });
  app.get("/api/groups/latest", (req, res) =>
    res.json(groups.latest(auth(req))),
  );
  app.post("/api/groups", (req, res) => {
    const v = z
      .object({ budget: z.number(), name: z.string() })
      .parse(req.body);
    res.status(201).json(groups.create(auth(req), v.budget, v.name));
  });
  app.post("/api/groups/join", (req, res) => {
    const v = z.object({ code: z.string(), name: z.string() }).parse(req.body);
    res.json(groups.join(auth(req), v.code, v.name));
  });
  app.get("/api/groups/:id", (req, res) =>
    res.json(groups.get(auth(req), req.params.id)),
  );
  app.post("/api/groups/:id/members", (req, res) =>
    res.status(201).json(groups.addGuest(auth(req), req.params.id, req.body)),
  );
  app.put("/api/groups/:id/budget", (req, res) => {
    const v = z.object({ budget: z.number() }).parse(req.body);
    res.json(groups.updateBudget(auth(req), req.params.id, v.budget));
  });
  app.get("/api/groups/:id/suggestions", (req, res) => {
    const v = z
      .object({ member_id: z.string(), query: z.string().default("") })
      .parse(req.query);
    res.json(
      groups.suggestions(auth(req), req.params.id, v.member_id, v.query),
    );
  });
  app.put("/api/groups/:id/items", (req, res) => {
    const v = z
      .object({
        member_id: z.string(),
        dish_id: z.string(),
        quantity: z.number().int(),
      })
      .parse(req.body);
    res.json(
      groups.setItem(
        auth(req),
        req.params.id,
        v.member_id,
        v.dish_id,
        v.quantity,
      ),
    );
  });
  app.post("/api/groups/:id/preview", (req, res) =>
    res.json(groups.preview(auth(req), req.params.id)),
  );
  app.post("/api/groups/:id/place", (req, res) => {
    const v = z
      .object({
        confirmation_id: z.string(),
        confirm_high_total: z.boolean().default(false),
      })
      .parse(req.body);
    res.json(
      groups.place(
        auth(req),
        req.params.id,
        v.confirmation_id,
        v.confirm_high_total,
      ),
    );
  });
  app.get("/api/restaurants", (req, res) =>
    res.json(c.search(auth(req), req.query)),
  );
  app.get("/api/restaurants/:id/menu", (req, res) =>
    res.json(c.getMenu(auth(req), req.params.id)),
  );
  app.get("/api/cart", (req, res) => res.json(c.cart(auth(req))));
  app.post("/api/cart", (req, res) => {
    const v = z
      .object({
        dish_id: z.string(),
        quantity: z.number().int().min(0).max(100).default(1),
        mode: z.enum(["add", "set", "remove"]).default("add"),
      })
      .parse(req.body);
    res.json(c.add(auth(req), v.dish_id, v.quantity, v.mode));
  });
  app.post("/api/orders/preview", (req, res) => res.json(c.preview(auth(req))));
  app.post("/api/orders", (req, res) => {
    const v = z
      .object({
        confirmation_id: z.string(),
        confirm_high_total: z.boolean().default(false),
      })
      .parse(req.body);
    res.json(c.place(auth(req), v.confirmation_id, v.confirm_high_total));
  });
  app.get("/api/orders/latest", (req, res) => {
    const user = auth(req);
    try {
      res.json(c.track(user));
    } catch (error) {
      if (error instanceof Problem && error.status === 404) res.json(null);
      else throw error;
    }
  });
  app.get("/api/orders/:id", (req, res) =>
    res.json(c.track(auth(req), req.params.id)),
  );
  app.post("/api/orders/:id/cancel", (req, res) =>
    res.json(c.cancel(auth(req), req.params.id)),
  );
  app.post("/api/chat", chatLimiter, async (req, res, next) => {
    try {
      const v = z
        .object({ message: z.string().min(1).max(4000) })
        .parse(req.body);
      const u = auth(req);
      let agent = agents.get(u.id);
      if (!agent) {
        agent = createAgentSession(c, u);
        agents.set(u.id, agent);
      }
      res.json(await agent.chat(v.message));
    } catch (err) {
      next(err);
    }
  });
  app.post("/api/chat/reset", (req, res) => {
    agents.delete(auth(req).id);
    res.json({ ok: true });
  });
  app.post("/mcp", async (req, res) => {
    const u = auth(req);
    const server = makeMcp(c, u);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.get("/mcp", (req, res) => {
    auth(req);
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "GET not available for stateless transport",
      },
      id: null,
    });
  });
  app.delete("/mcp", (req, res) => {
    auth(req);
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "DELETE not available for stateless transport",
      },
      id: null,
    });
  });
  if (existsSync(resolve("dist"))) app.use(express.static(resolve("dist")));
  app.use(
    (
      err: any,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (res.headersSent) return;
      const providerLimited = req.path === "/api/chat" && err?.status === 429;
      const providerDisconnected =
        req.path === "/api/chat" && err?.constructor?.name === "APIConnectionError";
      const status =
        providerLimited || providerDisconnected
          ? 503
          : err instanceof Problem
          ? err.status
          : err instanceof z.ZodError
            ? 400
            : [400, 413, 415].includes(err.status)
              ? 400
              : 500;
      if (status === 500) {
        // Provider messages may contain request content. Keep operational logs metadata-only.
        console.error("Unhandled API error", {
          type: err?.constructor?.name ?? "UnknownError",
          provider_status: typeof err?.status === "number" ? err.status : undefined,
          provider_code: typeof err?.code === "string" ? err.code : undefined,
        });
      }
      res
        .status(status)
        .json({
          error: providerLimited
            ? "The AI provider's rate limit has been reached. Please try again later; catalog and cart features remain available."
            : providerDisconnected
              ? "The AI provider is temporarily unreachable. Please try again later; catalog and cart features remain available."
              : status === 500
                ? "Internal error"
                : err.message,
        });
    },
  );
  return app;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(import.meta.filename)
) {
  const c = new Commerce();
  const port = Number(process.env.PORT ?? 3001);
  createApp(c).listen(port, "0.0.0.0", () =>
    console.log("Twiggy Genie on port " + port),
  );
}
