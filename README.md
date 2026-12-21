# Bookshelf

A full-stack personal reading tracker built with **Next.js (App Router + TypeScript + Tailwind CSS)** and **Express + TypeScript + SQLite (`better-sqlite3`)**.

Bookshelf lets readers organize their library, track reading progress and yearly goals, explore SQL-backed reading statistics, upload custom book covers, import/export Goodreads CSVs, share a read-only public shelf, and chat with their own reading data using read-only AI tools.

---

## Features

### Phase 1 — Core Shelf & Book Management
- **Authentication & Sessions:** Email/password signup and login with `bcrypt` password hashing and `httpOnly` JWT cookies.
- **Dashboard & Library (`/`, `/books`):** Reading stats overview, currently reading carousel, recently added books, paginated library grid (`limit=8`), live title search, and status filtering (`Want to read`, `Reading`, `Finished`).
- **Book Search & Manual Entry (`/books/new`):** Debounced Open Library search with a book preview modal (fetching full work descriptions on demand), duplicate shelf detection (`On your shelf`), and manual book creation.
- **Book Details (`/books/[id]`):** Instant status switching, 1–5 star ratings, personal notes (up to 2,000 characters), favorite quotes (`book_quotes`) with page numbers, and confirmation-guarded deletion.

### Phase 2 — Organization, Analytics, Sharing & AI
- **Collections & Tags (`/collections`):** Create, rename, and delete collections (deleting a collection preserves its books), assign freeform lowercase tags, and filter `/books` by both status and collection via SQL `JOIN`s.
- **Reading Progress & Yearly Goals:** Track `page_count`, `current_page`, automatic `started_at` / `finished_at` dates, reading duration badges, and yearly reading goals with pace ("on track") calculations.
- **Reading Statistics (`/stats`):** Pure SQL aggregate queries (`COUNT`, `SUM`, `AVG`, `GROUP BY`) powering yearly summary cards, 12-month finished/added bar charts, status distribution, and top authors.
- **Profile Settings & Atomic Account Deletion (`/settings`):** Email and password changes with `token_version` session revocation (immediately invalidating other sessions on password change) and single-transaction (`db.transaction`) account deletion that atomically removes all user data and uploaded cover files.
- **Custom Cover Upload:** Per-book cover uploads (`JPEG`, `PNG`, `WebP`, up to 2 MB) stored outside the code directory with UUID filenames and automatic disk cleanup on replacement, book deletion, or account deletion.
- **CSV Import & Export:** Streaming CSV export (`csv-stringify`) and Goodreads-compatible CSV import (`csv-parse`) with quoted-field/newline support, case-insensitive `title + author` deduplication, and partial-success row error reporting.
- **Public Share Link (`/s/[token]`):** Opt-in read-only public shelf powered by cryptographically random tokens (`base64url`), instant revocation/regeneration, status filtering, and strict SQL field projection (only `title`, `author`, `cover_url`, `status`).
- **Sign in with ChatGPT (OAuth 2.0 + PKCE) & OpenAI API Key Fallback:** PKCE OAuth flow matched strictly by stable `provider_subject` (never auto-merged by email), CSRF `state` verification, token revocation on disconnect, single-login-method lock protection, and AES-256-GCM encrypted OpenAI API key storage (returning only `last4`).
- **Ask Your Shelf (`/ask`):** Server-Sent Events (SSE) streaming chat over your personal reading data using strictly allowlisted read-only tools (`search_books`, `count_books`, `get_year_stats`, `get_book_details`), `AbortController` stop/cancellation, tool lookup badges (`Looked up: ...`), per-user rate/tool/token limits, and client-side chat history storage.

---

## Security Architecture

- **Proxy-Only Browser Boundary:** The browser never talks directly to SQLite or external book/AI APIs; all requests flow through Next.js `/api/:path*` rewrites to the Express backend.
- **Session & Token Revocation:** Passwords are hashed with `bcrypt`. Sessions use `httpOnly` JWT cookies carrying `token_version`, validated against SQLite on every request so password changes and account deletions immediately revoke old sessions.
- **Parameterized SQL & Server-Side Ownership:** Every SQL query uses `?` placeholders, and every book, collection, tag, quote, and cover operation enforces `user_id` ownership from the verified JWT cookie.
- **Magic-Byte Upload Validation:** Cover uploads never trust file extensions or browser MIME headers; real file signatures (`FF D8 FF`, `89 50 4E 47`, `RIFF....WEBP`) are verified before writing UUID-named files to disk.
- **Encrypted Secrets at Rest:** OAuth tokens and user OpenAI API keys are encrypted with **AES-256-GCM** (`ENCRYPTION_KEY`) and are never logged or returned in plaintext.
- **Read-Only AI Tools & Prompt Injection Defense:** The chat model cannot execute SQL or mutate data. No tool schema accepts `user_id` (always bound server-side from `req.userId`), unknown tools are rejected, and all database text (`notes`, `quotes`, titles) is explicitly marked as untrusted data rather than instructions.

---

## Project Structure

```text
bookshelf/
├── api/                 # Express + TypeScript + better-sqlite3 backend
│   ├── src/
│   │   ├── lib/         # AES-256-GCM encryption
│   │   ├── middleware/  # httpOnly JWT + token_version auth
│   │   ├── routes/      # auth, books, collections, tags, goals, stats, share, chat, chatgptAuth, aiSettings
│   │   ├── services/    # Open Library search, uploads, CSV import/export, read-only chatTools
│   │   └── db.ts        # SQLite schema & safe PRAGMA migrations
│   ├── tests/           # Vitest + Supertest integration & security tests
│   ├── Dockerfile       # Production container for Fly.io
│   └── fly.toml         # Fly.io config with /data persistent volume
├── web/                 # Next.js 15 App Router + TypeScript + Tailwind CSS v4 frontend
│   ├── src/
│   │   ├── app/         # /, /books, /books/new, /books/[id], /collections, /stats, /ask, /settings, /s/[token], /login, /signup
│   │   ├── components/  # PageShell, AppHeader, AuthGuard, AuthSplitCard, BookPreviewModal
│   │   └── lib/         # Typed credentialed API client
│   └── tests/           # Vitest + React Testing Library tests
└── .env.example
```

---

## Environment Variables

Copy `.env.example` into `api/.env` and `web/.env.local` as needed:

| Variable | Scope | Description |
| --- | --- | --- |
| `PORT` | `/api` | Backend port (default: `4000`) |
| `DATABASE_PATH` | `/api` | SQLite database file path (local: `./data/bookshelf.db`, Fly.io: `/data/bookshelf.db`) |
| `UPLOAD_DIR` | `/api` | Directory for uploaded book covers (local: `./data/uploads`, Fly.io: `/data/uploads`) |
| `JWT_SECRET` | `/api` | Secret key for signing `httpOnly` session JWTs |
| `ENCRYPTION_KEY` | `/api` | Secret key for AES-256-GCM encryption of API keys and OAuth tokens |
| `FRONTEND_URL` | `/api` | Public frontend URL (default: `http://localhost:3000`) |
| `OPENAI_OAUTH_CLIENT_ID` | `/api` | Optional OpenAI OAuth client ID for Sign in with ChatGPT |
| `OPENAI_OAUTH_CLIENT_SECRET` | `/api` | Optional OpenAI OAuth client secret |
| `OPENAI_OAUTH_REDIRECT_URI` | `/api` | OAuth callback URL (default: `http://localhost:3000/api/auth/chatgpt/callback`) |
| `OPENAI_CHAT_MODEL` | `/api` | OpenAI model name for Ask your shelf (default: `gpt-4o-mini`) |
| `NEXT_PUBLIC_API_URL` | `/web` | Backend origin used by Next.js `/api/:path*` rewrites (default: `http://localhost:4000`) |

---

## Local Development

### 1. Install Dependencies
```bash
npm install --prefix api
npm install --prefix web
```

### 2. Configure Environment
```bash
cp api/.env.example api/.env
cp web/.env.example web/.env.local
```

### 3. Run Both Servers
```bash
# Terminal 1 — Backend API (http://localhost:4000)
npm run dev --prefix api

# Terminal 2 — Next.js Frontend (http://localhost:3000)
npm run dev --prefix web
```

---

## Testing & Verification

```bash
# Backend (/api): TypeScript check, Vitest + Supertest suite, production build
npm run typecheck --prefix api
npm test --prefix api
npm run build --prefix api

# Frontend (/web): TypeScript check, Vitest + React Testing Library suite, production build
npm run typecheck --prefix web
npm test --prefix web
npm run build --prefix web
```

---

## Production Deployment

### Backend on Fly.io (`/api`)
1. Create a persistent volume mounted at `/data` (stores both `/data/bookshelf.db` and `/data/uploads`):
   ```bash
   cd api
   fly volumes create bookshelf_data --region ams --size 1
   ```
2. Set production secrets:
   ```bash
   fly secrets set \
     JWT_SECRET="$(openssl rand -hex 32)" \
     ENCRYPTION_KEY="$(openssl rand -hex 32)" \
     FRONTEND_URL="https://your-bookshelf-web.vercel.app"
   ```
3. Deploy:
   ```bash
   fly deploy
   ```

### Frontend on Vercel (`/web`)
- Set Root Directory to `web`.
- Set `NEXT_PUBLIC_API_URL` to your Fly.io backend URL (e.g. `https://bookshelf-api.fly.dev`).
- Next.js rewrites `/api/:path*` to the backend automatically so `httpOnly` auth cookies stay first-party.
