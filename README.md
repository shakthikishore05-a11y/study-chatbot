# NOVA AI

NOVA AI is a React/Vite study and chat assistant powered by a secure Express backend and the official Google Gen AI SDK. Gemini requests are streamed to the existing frontend; the API key is read only by the backend.

## Project structure

```text
src/
  App.jsx                    Main layout, navigation, and chat state
  components/ChatMessage.jsx Markdown, syntax highlighting, and response actions
  services/chatApi.js        Validated frontend request and SSE stream reader
  index.css                  Tailwind entry and responsive NOVA design system
  main.jsx                   React and router entry point
backend/
  database/schema.sql              Supabase tables, constraints, triggers, and RLS
  src/
    app.js                       Express security and API middleware
    config/                      Environment and Supabase client
    controllers/                 Chat SSE and conversation API handlers
    middleware/                  Owner scoping, validation, and errors
    repositories/                Supabase conversation and message repositories
    routes/                      Express API routes
    services/                    Gemini and conversation orchestration
    utils/                       Shared server errors
    server.js                    Backend entry point
  test/                          API, persistence, and Gemini service tests
  test-support/                  Supabase test double
```

## Install and run

Requirements: Node.js 20.19+ and npm, plus a Supabase project.

1. Install dependencies:

```bash
npm install
```

2. Create `backend/.env` from the example:

```powershell
Copy-Item .env.example backend\.env
```

3. Create a Supabase project and apply the SQL in `backend/database/schema.sql` using the Supabase SQL Editor. The migration creates `conversations`, `messages`, and `user_preferences`, enables Row Level Security on all three tables, and intentionally creates no public policies.

4. In Supabase project settings, copy the Project URL and a **secret key** (server-side key) into `backend/.env`:

- Set `GEMINI_API_KEY` to a key from Google AI Studio. Keep it in `backend/.env` only.
- Set `SUPABASE_URL` to your project URL.
- Set `SUPABASE_SECRET_KEY` to the Supabase secret key. Do not use or expose a key through a `VITE_` variable; this key stays in the backend and bypasses RLS, so never send it to the browser or commit it.
- Replace `SESSION_SECRET` with a random secret of at least 32 characters. In PowerShell, generate one with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

`.env` files are excluded from Git. `GEMINI_MODEL` defaults to `gemini-helium`; change it only to a model enabled for your Google AI project.

5. Start the API and frontend in separate terminals:

```bash
npm run dev:server
```

```bash
npm run dev
```

The backend verifies access to the Supabase schema before listening; it does not fall back to memory storage. Vite prints the frontend URL after starting. Its `/api` requests proxy to `http://127.0.0.1:5000`. The health endpoint verifies the database connection at `http://localhost:5000/api/health`. For a separately hosted frontend, set `VITE_API_BASE_URL` and configure `CORS_ORIGIN` in `backend/.env`.

Use `npm run start:server` to start the API without watch mode, `npm run build` to create the production frontend bundle, and `npm run test:server` to run backend tests.

## Chat behavior and limits

The API validates messages and applies a 20-request-per-minute IP rate limit. Chat streams use Server-Sent Events; user turns and completed Gemini responses are saved to Supabase. Context is rebuilt from prior messages in that conversation (up to 24 messages and 48,000 characters) and sent statelessly to Gemini (`store: false`). An incomplete or failed response is not saved as an assistant message. Conversation history is scoped to a signed, HTTP-only guest cookie; clearing browser cookies creates a new guest workspace. The frontend supports conversation search, continuation, rename, pin, favorite, delete, response copy, retry/regeneration, and stop.

Every conversation and message query is scoped by the owner ID from the signed guest cookie; the API never accepts an owner ID from the frontend and does not return owner identifiers. Messages use an owner-scoped client ID uniqueness constraint so retries and regeneration remain idempotent. Row Level Security is enabled without public policies; only the backend's Supabase secret key accesses these tables. Preferences are stored as JSONB for future preference settings.

The old MongoDB configuration and Mongoose dependency are retained only until a live Supabase connection has been verified; the server no longer uses MongoDB or has a memory fallback.

The selected default, `gemini-helium`, supports streaming in Google's current [model documentation](https://ai.google.dev/gemini-api/docs/models/gemini-helium) and [streaming guide](https://ai.google.dev/gemini-api/docs/streaming). Actual Gemini connectivity requires a valid key enabled for that model. Automated tests exercise conversation persistence using a Supabase test double; a live Supabase health check requires the project URL, secret key, and applied SQL schema in `backend/.env`.
