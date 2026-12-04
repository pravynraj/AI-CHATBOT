# Gemini Chat

A streaming Gemini chatbot built with Express, the Google Gen AI SDK, React, Vite, and MongoDB.

## Features

- Streams Gemini responses to the browser with Server-Sent Events.
- Renders Markdown and GitHub Flavored Markdown safely; raw HTML is omitted.
- Highlights fenced code blocks and provides a copy button.
- Saves conversations and messages in MongoDB, with controls to create, open, rename, and delete chats.
- Supports email/password signup, login, and logout with per-user conversation ownership.
- Stores password hashes with bcrypt and uses an expiring JWT in an `httpOnly`, `SameSite=Strict` cookie.
- Protects state-changing requests with signed double-submit CSRF tokens.
- Rate-limits signup and login attempts.
- Responsive layout with light/dark themes; the selected theme is saved in browser storage.
- Shows generation progress, supports stopping the response stream, and reports request errors.
- Validates messages, limits each prompt to 8,000 characters, and applies an in-memory limit of 20 chat requests per IP every 15 minutes.
- Sends at most the latest 20 messages and 24,000 characters of conversation history to Gemini.

Stopping a response aborts the SDK's client-side request and stops delivery to the browser. The Google Gen AI SDK notes that this does not guarantee provider-side processing or billing will stop for a request already submitted.

## Requirements

- Node.js 22 or later
- MongoDB running locally, or a MongoDB connection string
- A Gemini API key from Google AI Studio

## Setup

Install backend and frontend dependencies:

```powershell
npm install
npm install --prefix client
```

Create a local `.env` from `.env.example`:

```powershell
Copy-Item .env.example .env
```

Set the following values in `.env`:

```dotenv
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash
MONGODB_URI=mongodb://127.0.0.1:27017/gemini-chatbot
JWT_SECRET=
PORT=3000
```

Generate a unique secret for `JWT_SECRET` (at least 32 bytes) and paste the output into `.env`, for example:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Keep `.env` private and out of source control. The Gemini key and JWT secret are read only by the backend; do not add them to a `VITE_` variable or frontend code. `GEMINI_MODEL` can be changed to any model available to your API key. In production, serve the app over HTTPS; the session and CSRF cookies are marked `Secure` automatically when `NODE_ENV=production`.

Passwords must be between 8 and 72 UTF-8 bytes. Existing conversations without an `ownerId` are retained in MongoDB but are not returned or accessible through the API.

## Development

Start the backend and frontend in separate terminals:

```powershell
npm start
```

```powershell
npm run client
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/chat` and `/api` requests to the Express server on port 3000.

## Production build

Build the React app and run Express to serve the generated assets:

```powershell
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000).

## Tests

```powershell
npm test
```

The tests cover logged-out responses, password hashing, cookie flags and expiry, CSRF validation, logout, cross-user chat isolation, inaccessible legacy chats, auth/chat rate limits, message validation, and history caps.

## API

- `GET /api/auth/csrf` — creates or returns a CSRF token for the current browser.
- `POST /api/auth/signup` — creates an account; expects `{ "email": "...", "password": "..." }`.
- `POST /api/auth/login` — starts a session with the same email/password shape.
- `GET /api/auth/me` — returns the authenticated user; returns `401` if logged out or expired.
- `POST /api/auth/logout` — clears the session and CSRF cookies.
- `POST /chat` — streams a model reply; expects `{ "chatId": "...", "message": "..." }`.
- `GET /api/chats` — lists only the authenticated user's conversations.
- `POST /api/chats` — creates an empty conversation for the authenticated user.
- `GET /api/chats/:chatId` — retrieves one of the authenticated user's conversations.
- `PATCH /api/chats/:chatId` — renames an owned conversation with `{ "title": "..." }`.
- `DELETE /api/chats/:chatId` — deletes an owned conversation.

The browser obtains a CSRF token from `/api/auth/csrf` and sends it in the `X-CSRF-Token` header for every state-changing request. The server verifies the token cookie and header; authenticated requests also bind the token to the signed session. Session cookies are `httpOnly` and `SameSite=Strict`, expire after 12 hours, and use `Secure` in production.

## Deployment notes

The authentication and chat rate limiters use in-memory stores and are intended for a single server instance. Use shared stores when running multiple instances. If deployed behind a reverse proxy, configure Express proxy trust for your actual infrastructure before relying on IP-based rate limits.
