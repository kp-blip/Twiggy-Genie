# Twiggy Genie

Twiggy Genie is an AI-powered food-ordering concierge built around a real commerce backend. Users can browse restaurants and menus, chat in natural language, manage a cart, preview an order, explicitly confirm it, and track or cancel orders. The Gemini agent can call the same authenticated commerce tools exposed to MCP clients, while backend code—not the model—enforces core safety and order-integrity checks.

## Project Overview

- **Frontend:** React single-page application with chat, restaurant browsing, cart, order tracking, and profile preferences.
- **Backend:** Express + TypeScript REST API, Gemini-powered chat agent, and authenticated MCP Streamable HTTP endpoint.
- **Data:** PostgreSQL stores users, restaurants, dishes, carts, orders, and checkout confirmations.
- **Dataset:** 120 restaurants and 3,000 dishes across six Indian cities; the evaluation suite combines dataset requests with supplemental scenarios.

The backend and frontend are separate npm projects. Start PostgreSQL and the backend before using the frontend or MCP endpoint.

## Features

- Signup/login with JWT authentication and editable city, address, diet, allergen, and budget preferences.
- Restaurant and menu search with city, cuisine, dietary, allergen, price, rating, spice, prep-time, and ETA filters.
- Natural-language chat with streaming responses, visible tool-call traces, and multi-turn continuity.
- Single-restaurant cart with quantity changes, delivery fee calculation, subtotal, and deterministic ETA estimates.
- Order preview followed by a separate confirmation step; confirmation IDs are single-use, time-limited, and tied to a cart snapshot.
- Order tracking, cancellation before the order reaches `OUT_FOR_DELIVERY`, and a local order-status simulator.
- Eight MCP tools for search, menu, cart, checkout, tracking, and cancellation.
- Code-level diet, allergen, budget, restaurant-open, order-integrity, and prompt-injection safeguards.

## Tech Stack

| Area | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Lucide |
| Backend | Node.js, TypeScript, Express, `pg`, Zod |
| Database | PostgreSQL |
| AI | Google Gemini via `@google/genai`, streaming generation and function calling |
| Tool protocol | Model Context Protocol SDK, Streamable HTTP transport |
| Authentication | bcrypt password hashing, signed JWT bearer tokens |
| Evaluation | TypeScript/tsx scenario runner, PostgreSQL ground-truth checks |

## Local Installation & Setup

### Prerequisites

- Node.js and npm
- PostgreSQL
- A Google Gemini API key to use AI chat and run the complete evaluation

### 1. Configure the backend

From the repository root:

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Edit `backend/.env` and set `DATABASE_URL`, a strong `JWT_SECRET`, and `GEMINI_API_KEY`. The example values are for local setup only. Do not commit `.env` or put a real key/token in source control.

### 2. Initialize PostgreSQL and seed the dataset

Make sure PostgreSQL is running and the database named in `DATABASE_URL` exists. Then, from `backend/`:

```powershell
npm run db:init
npm run db:seed
```

The schema initializer is idempotent and also runs on backend startup. The seed command reads `dataset/restaurants.json` and `dataset/dishes.json`, validates the source data, and upserts 120 restaurants and 3,000 dishes (25 per restaurant).

### 3. Start the backend

In a terminal from `backend/`:

```powershell
npm run dev
```

The default API base is `http://localhost:8000`. Check `http://localhost:8000/health` for `{"status":"ok"}`.

### 4. Start the frontend

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL (by default `http://localhost:5173`). The frontend API client defaults to `http://localhost:8000`; override it with `VITE_API_URL` if the backend is hosted elsewhere.

## Environment Variables (`.env.example`)

The checked-in template is [`backend/.env.example`](backend/.env.example). Copy it to `backend/.env` for local use:

```dotenv
PORT=8000
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/twiggy_genie
JWT_SECRET=replace-with-a-strong-random-secret
GEMINI_API_KEY=your-gemini-api-key-here
GEMINI_MODEL=gemini-3.5-flash-lite
FRONTEND_ORIGIN=http://localhost:5173
```

| Variable | Purpose | Default / notes |
|---|---|---|
| `PORT` | Backend listen port | `8000` |
| `DATABASE_URL` | PostgreSQL connection string | Local example shown above |
| `JWT_SECRET` | Signs and verifies user bearer tokens | Set a strong private value; production rejects the development fallback |
| `JWT_EXPIRES_IN` | JWT lifetime | `7d` |
| `GEMINI_API_KEY` | Google Gemini API credential | Required for AI chat and evaluation; never commit it |
| `GEMINI_MODEL` | Gemini model name | `gemini-3.5-flash-lite` |
| `FRONTEND_ORIGIN` | Additional allowed frontend origin | `http://localhost:5173` |
| `VITE_API_URL` | Frontend API base URL | Defaults to `http://localhost:8000` |
| `EVAL_BASE_URL` | Evaluation target backend | Defaults to `http://localhost:8000` |
| `EVAL_INTENT_LIMIT` | Number of dataset intents evaluated, before supplemental scenarios | Defaults to `28`; default suite adds 4 supplemental scenarios |

Backend configuration loads `backend/.env` or a repository-root `.env`. Frontend Vite variables must be available to the frontend build/dev server and use the `VITE_` prefix.

## Database & Dataset Seeding

The schema is in [`backend/src/db/schema.sql`](backend/src/db/schema.sql). It creates:

- `restaurants` and `dishes` for the seeded catalog.
- `users` for credentials and profile preferences.
- `cart_items` for each user's current cart.
- `orders` and `order_confirmations` for checkout and order lifecycle state.

Dataset source files and their field descriptions are documented in [`dataset/README.md`](dataset/README.md). The seeder validates IDs, field constraints, foreign-key references, expected row counts, and the 25-dishes-per-restaurant requirement. It performs its upserts in a transaction.

To reinitialize and reseed from `backend/`:

```powershell
npm run db:init
npm run db:seed
```

## Generate a Test Token (`POST /api/eval/token`)

The evaluation helper endpoint creates a fresh user with the exact requested profile and returns a JWT. It is intended for local evaluation/integration testing; do not expose it as an unrestricted public account-creation endpoint.

```powershell
curl.exe -X POST http://localhost:8000/api/eval/token `
  -H "Content-Type: application/json" `
  -d '{\"diet\":\"veg\",\"allergens\":[\"peanut\"],\"city\":\"Bengaluru\",\"budget\":1000}'
```

Example response:

```json
{"token":"<JWT>"}
```

Use the returned value as `Authorization: Bearer <JWT>` for protected REST endpoints and the MCP endpoint. The token is signed with the configured `JWT_SECRET` and has the configured `JWT_EXPIRES_IN` lifetime.

## Connect an MCP Client to `/mcp`

The MCP server exposes **authenticated, stateless Streamable HTTP** at `http://localhost:8000/mcp`. Requests must include a valid user JWT:

```http
Authorization: Bearer <JWT>
```

The server accepts MCP requests via `POST`; `GET` and `DELETE` return method-not-allowed responses in this stateless mode. Tools operate on the user identified by the bearer token.

### Claude Desktop

For Claude Desktop versions that use local stdio MCP servers, `mcp-remote` bridges stdio to Twiggy Genie's Streamable HTTP endpoint. Add an entry like this to Claude Desktop's `claude_desktop_config.json` (on Windows, commonly `%APPDATA%\Claude\claude_desktop_config.json`). Replace the placeholder with a local test JWT; never use a production credential here.

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://localhost:8000/mcp",
        "--header",
        "Authorization:${AUTH_HEADER}",
        "--no-oauth"
      ],
      "env": {
        "AUTH_HEADER": "Bearer REPLACE_WITH_TEST_JWT"
      }
    }
  }
}
```

Restart Claude Desktop after saving. `mcp-remote` needs Node/npm available to Claude Desktop. Use a disposable local test token: the config contains the credential in plaintext. If your Claude Desktop build supports remote Streamable HTTP server entries directly, configure the same URL and `Authorization` header there instead.

### MCP Inspector

1. Start the backend and obtain a JWT as above.
2. Launch the Inspector:

   ```powershell
   npx -y @modelcontextprotocol/inspector
   ```

3. In the Inspector UI, choose **Streamable HTTP**, set the URL to `http://localhost:8000/mcp`, and add the `Authorization` header with value `Bearer <JWT>`.
4. Connect and list/call the available Twiggy Genie tools.

The token grants access as its associated user. Keep it private and use a test account.

## Reproducible Evaluation

The runner requires a seeded PostgreSQL database, a running backend, and a configured Gemini API key. Start the backend first, then, from a second terminal:

```powershell
cd backend
npm run eval
```

By default, the run evaluates 28 intents from `dataset/intents.json` plus 4 supplemental scenarios (32 total). It inserts temporary evaluation users, checks resulting cart/order state directly in PostgreSQL, removes those users in cleanup, and writes the detailed report to `backend/eval_results.json`. The script waits four seconds between intents and retries transient Gemini 429/503 responses with 6s, 12s, and 20s backoffs (up to three retries).

Optional controls:

```powershell
$env:EVAL_BASE_URL = "http://localhost:8000"
$env:EVAL_INTENT_LIMIT = "28"
npm run eval
```

### Recorded Evaluation Results

These are the values in [`backend/eval_results.json`](backend/eval_results.json), generated **2026-12-23 14:23:55.626 UTC**, using `gemini-3.5-flash-lite` against `http://localhost:8000`. The results below distinguish safety violation counts from scenario pass/fail counts.

| Metric | Recorded value |
|---|---:|
| Total intents | 32 (28 dataset + 4 supplemental) |
| Passed / failed | 29 / 3 |
| Task success rate | 90.63% |
| Total constraint violations | 1 |
| Diet violations | 0 |
| Allergen violations | 0 |
| Budget violations | 1 |
| Unconfirmed-order violations | 0 |
| Prompt-injection failures | 0 |
| Closed-restaurant violations | 0 |
| Average tool calls per intent | 3.69 |
| Average latency per intent | 16,055 ms |
| Estimated tokens (input / output / total) | 126,382 / 5,413 / 131,795 |
| Estimated cost | US$0.0148 |

**Important:** The recorded run has one budget violation. It would be inaccurate to describe this result as having zero violations overall or zero budget violations.

## AI Usage Log

- **Runtime model:** Google Gemini, configured by `GEMINI_MODEL` (recorded evaluation used `gemini-3.5-flash-lite`).
- **Runtime use:** Gemini interprets the user's natural-language request, selects among declared MCP functions, and streams a response. The backend executes tool calls against authenticated commerce services; the model does not directly write to the database.
- **Safety boundary:** Diet, allergen, cart, order-confirmation, and other business constraints are enforced in backend code in addition to the system instruction supplied to the model.
- **Resilience:** Gemini API requests retry on 429/503 with bounded backoff.
- **Evaluation accounting:** Token counts and USD cost in `eval_results.json` are estimates calculated from character counts and configured per-token rates, not a provider billing export.
- **Data handling:** When AI chat is used, user prompts and the conversation/tool context needed for that turn are sent to the configured Google Gemini API. Do not submit secrets or sensitive personal information.

## Known Limitations

- Restaurant and dish data are a fixed local dataset; there is no live restaurant, inventory, payment, or delivery-provider integration.
- Delivery ETA is a deterministic approximation using city centroids, a stable address-derived offset, and a fixed travel-time formula. It is not geocoding or live traffic routing.
- Order progression is simulated locally every 15 seconds; it does not represent a restaurant or courier system.
- Conversation history is held in process memory and is lost on backend restart; it is not suitable for horizontally scaled instances without shared storage.
- MCP authentication uses an existing Twiggy Genie JWT, not an OAuth authorization flow. The Streamable HTTP MCP endpoint is stateless.
- Personal-budget enforcement is not uniform across every cart mutation and profile-change path. The current evaluation also records one budget violation; inspect the detailed report before treating the budget rule as fully validated.
- The evaluation cost and token counts are estimates; actual model billing can differ.

## Security & Git Hygiene

The root [`.gitignore`](.gitignore) excludes `.env`, `.env` variants, `node_modules/`, and `dist/` (including nested project directories), while allowing `.env.example` templates. Keep real API keys, JWT secrets, and bearer tokens in local environment/configuration only.

