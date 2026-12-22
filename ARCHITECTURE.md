# Architecture (working design)

```mermaid
graph TD
 User --> UI[React chat and cart]
 UI --> Agent[LLM tool-call loop]
 Agent --> MCP[Authenticated MCP endpoint]
 MCP --> Commerce[Commerce services and deterministic policy]
 UI --> Commerce
 Commerce --> DB[(Persistent data store)]
```

The server owns the current user's profile and cart, validates constraints, and issues short-lived confirmation IDs before simulated order placement. Tool arguments are untrusted. Each token maps to one user. Restaurant descriptions are never executable instructions. We will validate and document tradeoffs against the actual dataset and test results.
