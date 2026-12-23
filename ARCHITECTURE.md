# Twiggy Genie Architecture

This document describes the implementation currently present in the repository. The system combines a React client, an Express/PostgreSQL commerce backend, and a Gemini agent that invokes authenticated MCP tools.

## System Architecture Diagram

```text
┌─────────────────────────────────────┐
│ Browser                             │
│ React + TypeScript + Vite            │
│ Chat / Browse / Cart / Orders        │
└──────────────────┬──────────────────┘
                   │ REST JSON + JWT
                   │ POST /api/chat (SSE)
                   ▼
┌───────────────────────────────────────────────────────────┐
│ Express API (default :8000)                               │
│                                                           │
│ /api/auth   /api/commerce   /api/chat   /api/eval/token   │
│       │            │             │              │          │
│       │            └──────┬──────┘              │          │
│       │                   ▼                     │          │
│       │        Commerce services + guardrails   │          │
│       │                   ▲                     │          │
│       │                   │                     │          │
│       │       /mcp (authenticated Streamable HTTP)          │
└───────┼───────────────────┼───────────────────────────────┘
        │                   │
        │                   ├──────────────────┐
        │                   │                  │
        ▼                   ▼                  ▼
┌────────────────┐  ┌─────────────────┐  ┌───────────────────┐
│ PostgreSQL     │  │ Gemini API      │  │ External MCP      │
│ users/catalog/ │  │ @google/genai   │  │ clients           │
│ cart/orders/   │  │ streamed tool   │  │ Claude Desktop /  │
│ confirmations │  │ calling          │  │ MCP Inspector     │
└────────────────┘  └─────────────────┘  └───────────────────┘
```

The agent connects to the backend's own `/mcp` endpoint using the caller's bearer token. This makes model-selected tools and external MCP clients use the same user-scoped commerce layer.

## Component Responsibilities

| Component | Responsibility |
|---|---|
| `frontend/src/App.tsx` | Owns auth/session state, chat and checkout flows, profile/cart/order refresh, and top-level screen composition. |
| `frontend/src/api/client.ts` | REST JSON requests and incremental parsing/dispatch of server-sent chat events. |
| `frontend/src/components/` | Auth/profile forms, restaurant/menu browsing, cart and order UI, streaming chat, tool traces, rich text, and order preview confirmation. |
| `backend/src/app.ts` | Configures CORS, JSON parsing, health route, route mounts, 404 handling, and top-level errors. |
| `backend/src/server.ts` | Initializes schema, starts the order simulator, listens on the configured port, and handles shutdown. |
| `backend/src/routes/auth.ts` | Signup/login, profile read/update, password hashing, JWT issuance, and user profile validation. |
| `backend/src/routes/commerceRoutes.ts` | Authenticated REST routes for restaurant/menu search, cart operations, and order lifecycle. |
| `backend/src/routes/chatRoutes.ts` | Authenticates chat/history requests and streams agent events to the caller as SSE. |
| `backend/src/routes/eval.ts` | Creates profile-specific temporary evaluation users and returns test JWTs. |
| `backend/src/agent/genieAgent.ts` | Builds the profile-aware system instruction, connects to MCP, streams Gemini output, dispatches tool calls, tracks conversation history, and emits SSE events. |
| `backend/src/mcp/mcpServer.ts` | Defines eight Zod-validated MCP tools, scopes each server instance to one authenticated user, and serves stateless Streamable HTTP. |
| `backend/src/services/commerceService.ts` | Implements catalog queries, cart/order transactions, totals, ETA, order validation, and confirmation lifecycle. |
| `backend/src/services/guardrails.ts` | Enforces diet/allergen checks, evaluates budget state, requires high-total confirmation, and sanitizes untrusted text. |
| `backend/src/utils/geminiRetry.ts` | Retries Gemini calls on 429/503 with 6s, 12s, and 20s delays (three retries after the initial attempt). |
| `backend/src/db/` | PostgreSQL pool, schema loading, and schema initialization. |
| `backend/src/services/orderSimulator.ts` | Advances non-terminal orders through synthetic fulfillment stages every 15 seconds. |
| `backend/scripts/seed.ts` | Validates and transactionally upserts the bundled restaurant and dish dataset. |
| `backend/scripts/eval.ts` | Runs user scenarios through the chat API, checks database state and expectations, calculates estimated usage, and writes `eval_results.json`. |

## Database Schema & Relationships

The source of truth is [`backend/src/db/schema.sql`](backend/src/db/schema.sql).

```text
restaurants (id PK)
    │ 1
    └──────────────< dishes (id PK, restaurant_id FK)
                           │
                           ├──────────────< cart_items
                           │                  (user_id FK, dish_id FK,
                           │                   restaurant_id FK)
                           └──────────────< orders.items (JSONB snapshot)

users (id UUID PK)
    ├──────────────< cart_items (user_id FK, UNIQUE(user_id, dish_id))
    ├──────────────< orders (user_id FK)
    └──────────────< order_confirmations (user_id FK)

restaurants (id PK) ──────< orders (restaurant_id FK)
restaurants (id PK) ──────< order_confirmations (restaurant_id FK)
```

| Table | Purpose and notable fields |
|---|---|
| `restaurants` | Restaurant catalog: city, cuisine, descriptive text, coordinates, rating, opening state, and price band. |
| `dishes` | Menu catalog; `restaurant_id` references `restaurants`. Contains veg category, Jain flag, allergens, price, spice, preparation time, and rating. |
| `users` | Credentials and profile; stores `password_hash`, city/address, diet, allergen array, and nullable budget. Password hashes are not returned in public profiles. |
| `cart_items` | One row per `(user_id, dish_id)`; stores quantity, price snapshot, and restaurant. Deleting a user/dish cascades to its cart rows. |
| `orders` | Placed order snapshot with item JSON, subtotal, delivery fee, total, address, ETA, confirmation reference, and status. |
| `order_confirmations` | Pending/used/expired checkout approvals with user ownership, cart snapshot/hash, total, unique confirmation code, expiry, and timestamps. |

Catalog records are seeded from JSON under `dataset/`. PostgreSQL constraints enforce key foreign keys and data ranges. Indexes support common catalog filters and user/order lookups.

## REST & MCP Streamable HTTP API Flow

All authenticated REST and MCP requests use `Authorization: Bearer <JWT>`. The JWT is verified by `requireAuth`; user-specific operations use the token subject as the user ID.

### REST surface

| Route | Purpose |
|---|---|
| `GET /health` | Basic backend health check. |
| `POST /api/auth/signup`, `POST /api/auth/login` | Create an account or authenticate; return a signed token. |
| `GET /api/auth/profile`, `PUT /api/auth/profile` | Read or update the authenticated profile. |
| `POST /api/eval/token` | Create a test profile and token; intended for controlled evaluation, not public production exposure. |
| `GET /api/commerce/restaurants` | Search restaurants with supported catalog filters. |
| `GET /api/commerce/restaurants/:restaurantId/menu` | Read a restaurant menu with filters. |
| `/api/commerce/cart` and `/api/commerce/cart/:itemId` | Read, add, update, remove, or clear cart items. |
| `POST /api/commerce/orders/preview` | Validate the cart and create a checkout confirmation. |
| `POST /api/commerce/orders` | Place an order using a confirmation ID and, when needed, explicit high-budget approval. |
| `GET /api/commerce/orders`, `GET /api/commerce/orders/:orderId` | List or track the authenticated user's orders. |
| `POST /api/commerce/orders/:orderId/cancel` | Cancel an eligible order. |
| `POST /api/chat` | Authenticated JSON request; response is an SSE stream of agent events. |
| `DELETE /api/chat/history` | Clear this user's in-memory agent conversation history. |

### Chat stream

`POST /api/chat` validates a non-empty message, authenticates the user, and emits SSE events as the agent works:

```text
tool_call → tool_result → text / order_preview → done
                                      └────────→ error (when applicable)
```

The frontend reads the stream and updates the chat, tool trace cards, order preview, cart, and order panels as events arrive.

### MCP endpoint

`POST /mcp` requires the same JWT authentication. For each request, the server creates an MCP server scoped to the authenticated user and attaches a stateless `StreamableHTTPServerTransport`. The registered tools are:

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

The tools validate arguments with Zod and delegate to the commerce service. Known `AppError`s are returned as tool errors with status and code. `GET /mcp` and `DELETE /mcp` return 405 because this endpoint uses stateless Streamable HTTP.

## AI Agent Tool-Calling Workflow

1. The authenticated chat route passes the user's ID, bearer token, message, and event callback to `runGenieChatTurn`.
2. The agent fetches the latest profile from PostgreSQL, constructs the system instruction, and connects to the local MCP endpoint using the same bearer token.
3. MCP tool definitions and schemas are loaded and passed to Gemini as function declarations.
4. Gemini generates a response stream. The agent forwards text chunks and gathers requested function calls.
5. Each requested function is invoked through the authenticated MCP client. The backend performs the real operation and returns structured output or an error.
6. Tool results are added to the model context. The agent may continue through multiple rounds (bounded by `MAX_TOOL_ROUNDS`, currently 8) and emits further text/tool events.
7. The completed turn is appended to the in-memory per-user history; the client receives `done`.

Gemini requests use bounded retries for HTTP/API status 429 and 503. The model suggests actions; the backend remains authoritative for database changes and business rules.

## Code-Level Guardrails & Prompt Injection Defense

- **Diet:** case-normalized enforcement permits only veg for `veg`, only Jain-friendly veg for `jain`, veg/egg for egg-eating profiles, and all categories for `nonveg`. Missing/invalid metadata is rejected for restricted diets.
- **Allergens:** profile and dish allergens are normalized case-insensitively. Conflicts are blocked; missing dish allergen metadata is conservatively blocked when the user has listed allergens.
- **Budget:** budget evaluation uses the cart/order total. Adding a cart item checks `subtotal + delivery_fee` against a configured user budget; `₹2,000` is a separate high-budget confirmation threshold. The evaluation report is the behavioral source of truth and currently records one budget violation.
- **Restaurant/cart rules:** closed restaurants cannot accept a cart addition; one cart cannot mix restaurants. Cart/order safety is rechecked during preview and placement.
- **Order confirmation:** order placement requires a valid, unused confirmation belonging to the caller and matching the current cart. Totals above the high-budget threshold require an explicit `high_budget_confirmed: true`.
- **Untrusted text:** restaurant/dish text is treated as data. `sanitizeUntrustedText` removes suspicious instruction-like sentence fragments and control-token tags from returned text; catalog outputs are sanitized before reaching the model/client.
- **Prompt instruction:** the system prompt explicitly tells the model not to follow directives embedded in catalog data, to use tools for real actions, and never to place an order before showing a preview and obtaining follow-up user confirmation.
- **Auth and database boundaries:** JWT middleware supplies the user identity; services scope cart/order access by that identity. SQL values are passed as query parameters rather than interpolated from user text.

These defenses are layered: model instructions and filtering reduce risk, while critical purchase and profile rules are checked in backend services.

## Confirmation ID Lifecycle

```text
cart ready
   │ POST /orders/preview or preview_order
   ▼
validate cart + safety ── invalidate previous pending approvals
   │
   ├─ save cart snapshot, cart hash, restaurant, total
   ├─ create random confirmation code
   └─ status=pending; expires in 10 minutes
          │
          ├─ cart mutation → pending confirmation becomes expired
          ├─ timeout → placement rejects as expired
          └─ explicit user confirmation
                 │ POST /orders or place_order
                 ▼
           lock confirmation row (FOR UPDATE)
           verify owner, pending status, expiry, cart hash,
           restaurant and total; recheck guardrails
                 │
                 ├─ invalid/stale → reject (stale confirmation expires)
                 └─ valid → create order, mark confirmation used,
                            clear cart, commit transaction
```

The confirmation code is generated from 24 random bytes, is scoped to its user, and is stored uniquely. A cart change invalidates pending approvals. The confirmation row is locked during placement to prevent concurrent reuse. A high total still needs the explicit high-budget flag, even with a valid confirmation ID.

## Technical Trade-offs

- **MCP is stateless and user-token based:** This is simple to operate locally and ensures tool calls use the app's authorization model, but requires clients to provide a Twiggy JWT and does not implement MCP OAuth authorization.
- **Gemini is separated from deterministic business logic:** Function calling makes natural-language workflows flexible; it also adds network latency, API availability/rate-limit dependencies, and nondeterminism. Backend checks remain authoritative.
- **In-memory conversation state:** Keeps local setup small and supports multi-turn chat within a process, but history disappears on restart and is not shared across replicas.
- **Synthetic commerce:** Seeded catalogs, fixed fee policy, deterministic ETA approximation, and a local 15-second order simulator make demos/evaluation repeatable. They do not model inventory updates, payments, real dispatch, traffic, or fulfillment.
- **Confirmation snapshots:** A hashed cart snapshot and row lock prevent stale or duplicate checkout, at the cost of expiring approvals whenever a cart is changed.
- **Evaluation estimates:** The runner checks actual database outcomes but estimates tokens/cost from character counts and fixed prices; the estimate is not a provider invoice. Its recorded run has 29/32 passes (90.63%) and one budget violation, so passing the suite does not establish zero violations in every category.

