# PixelMart – Server

Backend API for **PixelMart – Digital Product Marketplace**, a multi-vendor
marketplace where creators sell digital products (templates, UI kits, graphics,
fonts, code snippets and more) and buyers purchase them securely with Stripe.

- **Live URL:** https://pixel-mart-server.vercel.app
- **Client repo:** the Next.js frontend (PixelMart) that consumes this API

---

## Key Features

- **Multi-vendor marketplace** — sellers list products, admins approve them,
  buyers browse only `approved` products.
- **Reusable auth middleware** — `verifyToken`, `verifyAdmin`, `verifySeller`,
  `verifyBuyer` built on Better Auth session verification.
- **AI product recommendations** — `POST /api/ai/recommend` powered by Google
  Gemini. The model is chosen through a rotation chain
  (`gemini-3.8-flash` → `gemini-3.5-flash` → lite variants) so an exhausted
  per-model free-tier quota or a retired model never breaks the feature, with a
  local relevance-ranking fallback as the last resort.
- **Explore API** — composable search, category/price/rating/fileType filters,
  sorting (price, newest, best-selling, rating) and pagination.
- **Stripe Checkout** — checkout session creation, payment verification and a
  signature-verified webhook.
- **Reviews** — purchase-gated product reviews with seller/buyer dashboards.
- **Seller dashboards** — overview stats, product management, orders and
  earnings (90% after 10% platform commission).
- **Admin panel** — user role management, account blocking/unblocking,
  seller application approval/rejection, product moderation, order and payment
  oversight, and review moderation.
- **Account blocking** — blocked users get `403` from `verifyToken` on every
  authenticated route, so they cannot buy, sell, upload or open their dashboard
  until an admin unblocks them (admin accounts can never be blocked).
- **MongoDB indexes** on hot query paths (products, orders, users, reviews),
  created idempotently at startup.

---

## Tech Stack

| Layer      | Technology                                              |
| ---------- | ------------------------------------------------------- |
| Runtime    | Node.js (ES modules)                                    |
| Framework  | Express 5                                               |
| Database   | MongoDB (native driver)                                 |
| Auth       | Better Auth sessions (verified server-side)             |
| Payments   | Stripe Checkout + Webhooks                              |
| AI         | Google Gemini API (plain `fetch`, no extra packages)    |
| Deployment | Vercel (`vercel.json`, `@vercel/node`)                  |

---

## npm Packages

**Dependencies**

| Package                     | Version  | Purpose                                  |
| --------------------------- | -------- | ---------------------------------------- |
| `@better-auth/mongo-adapter` | ^1.7.31 | Better Auth MongoDB adapter (shared with the client app) |
| `cors`                      | ^2.8.6   | CORS with credentialed requests          |
| `dotenv`                    | ^18.0.10 | Environment variable loading             |
| `express`                   | ^5.3.0   | HTTP server & routing                    |
| `mongodb`                   | ^7.10.1  | MongoDB driver                           |
| `stripe`                    | ^23.4.0  | Stripe payments & webhook verification   |

**Dev dependencies**

| Package | Version  | Purpose                          |
| ------- | -------- | -------------------------------- |
| `tsx`   | ^4.23.16 | TypeScript execution (utilities) |

---

## Environment Variables

Copy `.env.example` to `.env` and fill in the values. **Never commit `.env`.**

| Name                  | Purpose                                                                  |
| --------------------- | ------------------------------------------------------------------------ |
| `PORT`                | Port the Express server listens on (default `5000`)                      |
| `CLIENT_URL`          | Allowed CORS origin(s) — comma-separated list of frontend URLs           |

Local development origins (`http://localhost:3000` and `http://127.0.0.1:3000`)
are always allowed in addition to `CLIENT_URL`. Unknown `/api/*` paths answer
with a JSON 404, and a global error handler returns JSON for malformed bodies,
CORS rejections and unexpected failures — clients never receive an HTML error
page.
| `AUTH_BASE_URL`       | Base URL where Better Auth is hosted; used to verify sessions            |
| `MONGODB_URI`         | MongoDB connection string                                                 |
| `STRIPE_SECRET_KEY`   | Stripe secret key for Checkout sessions                                   |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret for `/api/stripe/webhook`                 |
| `GEMINI_API_KEY`      | Google Gemini API key for `POST /api/ai/recommend`                        |

---

## Local Run

```bash
# 1. Install dependencies
npm install

# 2. Create your .env from the example and fill in the values
#    (MONGODB_URI, AUTH_BASE_URL, CLIENT_URL, STRIPE_* and GEMINI_API_KEY)

# 3. Start the server
npm run dev      # development, with node --watch
npm start        # production
```

The server prints `PixelMart server is running on port 5000` and
`MongoDB connected successfully!` when ready. Health check: `GET /`.

---

## API Route Summary

| Method | Route                                        | Access        | Description                                   |
| ------ | -------------------------------------------- | ------------- | --------------------------------------------- |
| GET    | `/`                                          | Public        | Server status                                  |
| GET    | `/api/categories`                            | Public        | Active categories                              |
| GET    | `/api/products`                              | Public        | Approved products: search/filter/sort/paginate |
| GET    | `/api/products/:id`                          | Public        | Single approved product                        |
| GET    | `/api/creators`                              | Public        | 4 featured creators                            |
| GET    | `/api/creators/all`                          | Public        | All creators                                   |
| GET    | `/api/creators/:sellerId`                    | Public        | Creator profile + their products               |
| POST   | `/api/ai/recommend`                          | Public        | Gemini AI product recommendations (`{ query }`) |
| GET    | `/api/reviews/product/:productId`            | Public        | Reviews for one product                        |
| GET    | `/api/reviews/featured`                      | Public        | Homepage review grid                           |
| POST   | `/api/reviews/product/:productId`            | Auth          | Submit a review (purchase required)            |
| PATCH  | `/api/reviews/:reviewId`                     | Auth          | Edit your own review                           |
| DELETE | `/api/reviews/:reviewId`                     | Auth          | Delete your own review                         |
| GET    | `/api/reviews/my-reviews`                    | Auth          | Your submitted reviews                         |
| GET    | `/api/reviews/seller-reviews`                | Seller        | Reviews on your products                       |
| GET    | `/api/orders`                                | Public        | Orders API health check                        |
| GET    | `/api/orders/my-orders`                      | Auth          | Buyer purchases + dashboard stats              |
| POST   | `/api/orders/checkout-session`               | Auth          | Create Stripe Checkout session                 |
| GET    | `/api/orders/verify-payment`                 | Auth          | Verify a Stripe payment                        |
| POST   | `/api/stripe/webhook`                        | Stripe        | Signature-verified payment events              |
| GET    | `/api/sellers/overview`                      | Seller        | Seller dashboard statistics                    |
| GET    | `/api/sellers/my-products`                   | Seller        | Your products (search/status/pagination)       |
| POST   | `/api/sellers/my-products`                   | Seller        | Submit a product for approval                  |
| DELETE | `/api/sellers/my-products/:productId`        | Seller        | Delete your own product                        |
| GET    | `/api/sellers/my-orders`                     | Seller        | Orders containing your products + earnings     |
| GET    | `/api/sellers/profile`                       | Seller        | Your seller profile                            |
| PATCH  | `/api/sellers/profile`                       | Seller        | Update your seller profile                     |
| GET    | `/api/sellers/my-application`                | Auth          | Your seller application                        |
| GET    | `/api/sellers/monthly-stats`                 | Seller        | 12-month sales/earnings series + summary       |
| POST   | `/api/sellers/apply`                         | Buyer         | Apply to become a seller                       |
| GET    | `/api/admin/overview`                        | Admin         | Platform statistics                            |
| GET    | `/api/admin/order-status-summary`            | Admin         | Payment status counts                          |
| GET    | `/api/admin/users`                           | Admin         | Users: search/role filter/pagination           |
| PATCH  | `/api/admin/users/:userId/role`              | Admin         | Change a buyer/seller role                     |
| PATCH  | `/api/admin/users/:userId/block`             | Admin         | Block a user (403 on all auth routes for them) |
| PATCH  | `/api/admin/users/:userId/unblock`           | Admin         | Unblock a previously blocked user              |
| GET    | `/api/admin/seller-applications`             | Admin         | Pending seller applications                    |
| PATCH  | `/api/admin/seller-applications/:userId/approve` | Admin     | Approve a seller application                   |
| PATCH  | `/api/admin/seller-applications/:userId/reject`  | Admin     | Reject a seller application                    |
| GET    | `/api/admin/products`                        | Admin         | All products: search/status filter             |
| PATCH  | `/api/admin/products/:productId/approve`     | Admin         | Approve a pending product                      |
| PATCH  | `/api/admin/products/:productId/reject`      | Admin         | Reject a pending product                       |
| GET    | `/api/admin/orders`                         | Admin         | All orders: search/status filter/pagination    |
| GET    | `/api/admin/payments`                       | Admin         | All payments: search/status filter/pagination  |
| GET    | `/api/admin/reviews`                        | Admin         | All reviews: search/rating filter/pagination   |
| DELETE | `/api/admin/reviews/:reviewId`              | Admin         | Remove a review (reason required in body)      |
| GET    | `/api/admin/stats/charts`                   | Admin         | Monthly sales/users + category distribution    |

**Access legend** — *Public*: no auth; *Auth*: any valid session
(`verifyToken`); *Seller* / *Buyer* / *Admin*: valid session **and** matching
role in the database.

### Public product listing query params (`GET /api/products`)

All params compose via URL query string:

| Param       | Description                                                              |
| ----------- | ------------------------------------------------------------------------ |
| `search`    | Case-insensitive regex across `name`, `description`, `shortDescription`, `tags` |
| `category`  | Exact category match                                                      |
| `minPrice`, `maxPrice` | Price range bounds                                              |
| `rating` / `minRating` | Minimum `averageRating`                                          |
| `fileType`  | Exact file type match                                                     |
| `sort`      | `price-asc`, `price-desc`, `newest`, `bestSelling` (aliases: `price-low`, `price-high`, `best-selling`, `rating`) |
| `page`, `limit` | Pagination (limit capped at 50)                                       |

Response: `{ success, products, total, page, totalPages, pageSize, pagination }`.
Only products with `status: "approved"` are ever returned to the public.

### AI recommendation request (`POST /api/ai/recommend`)

```jsonc
// Request
{ "query": "show me UI kits between $10 and $30" }

// Success — product intent (Gemini parsed the request)
{
  "success": true,
  "responseType": "products",
  "aiFallback": false,           // true when the local ranking fallback was used
  "recommendations": [
    { "name": "Dashboard UI Kit", "reason": "Matches your request through kits, ...", ... }
  ]
}

// Success — marketplace help intent
{
  "success": true,
  "responseType": "help",
  "aiFallback": false,
  "answer": "To create a PixelMart account, click Register in the navbar."
}
```

Gemini is called through a model-rotation chain (`gemini-3.8-flash` →
`gemini-3.5-flash` → lite variants) with a 10s timeout; when every model is
unavailable the route degrades to a local keyword/price ranking
(`aiFallback: true`) instead of failing. A missing `GEMINI_API_KEY`
responds `503`.

---

## How Better Auth is verified by the Express backend

Better Auth issues and stores sessions on the client (cookies) and exposes a
`GET /api/auth/get-session` endpoint. The Express backend **never trusts**
client-provided bodies, queries or headers for identity — it re-verifies every
authenticated request through the `verifyToken` middleware in
`middleware/authMiddleware.js`:

1. **Forward the cookie.** `verifyToken` reads the raw incoming
   `Cookie` header from the request. If none is present it responds
   `401 { "success": false, "message": "Please log in to continue." }`.
2. **Ask Better Auth.** It performs a server-side
   `GET ${AUTH_BASE_URL}/api/auth/get-session` with that cookie header
   (`cache: "no-store"`). If `AUTH_BASE_URL` is not configured it logs the
   problem and responds `500` with a JSON message.
3. **Validate the session.** A non-OK response → `401 "Unable to verify your
   session."`. A response without `user.id` (expired/invalid session) →
   `401 "Your session has expired. Please log in again."`. Any unexpected
   error → `500` with a JSON message. The API key / config values are never
   leaked in responses.
4. **Enforce account status.** The owning user document is loaded from
   MongoDB by the verified user id. If `accountStatus === "blocked"` the
   request is rejected with `403 { "success": false, "message": "Your
   account has been blocked by an administrator." }` — blocking therefore
   applies to *every* authenticated route at once. The document is attached
   as `req.dbUser` for handlers to reuse.
5. **Attach identity.** On success the Better Auth session user is stored on
   `req.user` and `next()` is called, so route handlers only ever see the
   server-verified identity.
6. **Role checks.** `verifyAdmin`, `verifySeller` and `verifyBuyer` are built
   on `verifyToken`: after the session is verified they reuse `req.dbUser`
   (or look up the owning user document) and check `user.role`.
   The role is read from that database document — never from the client. A
   missing or mismatching role responds `403 { "success": false, "message":
   "<Role> access required." }`.
7. **Ownership checks stay in the handlers.** Role middlewares only gate
   *who* may call an endpoint; checks such as "a seller may only modify their
   own products/orders/reviews" remain as explicit queries inside the route
   handlers (e.g. `productsCollection.findOne({ _id, sellerId: userId })`).

The default export of `middleware/authMiddleware.js` remains `verifyToken`, so
existing `import authMiddleware from ...` imports keep working.
