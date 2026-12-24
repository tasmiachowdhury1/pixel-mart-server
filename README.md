# PixelMart 🛍️

**PixelMart** is a full-stack **digital product marketplace** where creators sell digital goods (templates, UI kits, graphics, fonts, code snippets and more) and buyers discover, purchase and review them through secure Stripe checkout. The platform ships with role-based dashboards for **buyers**, **sellers** and **administrators**, plus a **Gemini-powered AI assistant** that turns a plain English request into matched product recommendations.

---

## 🌐 Project Links

| Resource | URL |
|---|---|
| **Live Website** | [pixel-mart-yiv8.vercel.app](https://pixel-mart-yiv8.vercel.app) |
| **Backend API** | [pixel-mart-server.vercel.app](https://pixel-mart-server.vercel.app) |
| **Client repo** | [github.com/tasmiachowdhury1/pixel-mart](https://github.com/tasmiachowdhury1/pixel-mart) |
| **Server repo** | [github.com/tasmiachowdhury1/pixel-mart-server](https://github.com/tasmiachowdhury1/pixel-mart-server) |

---

## ✨ Key Features

### 👤 Authentication & User Management

- Email/password authentication and sessions via **Better Auth** (MongoDB adapter).
- Google social login.
- Server-side **role-based access control** (`admin` / `seller` / `buyer`), enforced on the Express API — never trusted from the client.
- Guest redirects for protected routes, and login/register pages that bounce authenticated users to their dashboard.
- Admin **block / unblock** users — blocked accounts get `403` on every authenticated API call until restored.

### 🛒 Buyer Experience

- Explore page driven entirely by the URL: search, category, price range, rating, file type, sorting and pagination (shareable/bookmarkable links).
- Product detail pages with gallery, seller info and reviews.
- Stripe Checkout purchase flow with success / failed / cancelled pages.
- Purchase history, personal reviews, and profile management.

### 🏪 Seller Tools

- Apply to become a seller (admin approval required).
- Add / manage products with approval tracking.
- Sales & earnings dashboards with **12-month charts** from real order data.
- Reviews received on their products.

### 🛡️ Admin Panel

- Platform overview with **real-data charts** (monthly sales, new users, category distribution).
- Manage users & roles, block/unblock accounts.
- Review seller applications (approve / reject).
- Moderate all products (approve / reject), orders, payments and reviews.
- Review moderation with a required removal reason.

### 🤖 AI Assistant (Google Gemini)

- "Ask PixelMart" panel on the home page — plain English queries like *“show me UI kits between $10 and $30”* or *“how do I become a seller?”*
- Gemini parses the intent (product search vs. marketplace help) with a **model-rotation chain** so a quota-limited or retired model never breaks the feature, plus a local relevance-ranking fallback.
- Clear loading, empty and error states, with a per-card “why this matched” reason.

### 🎨 User Experience

- Responsive design (mobile drawer, sticky top nav, collapsible dashboard sidebar) matching one consistent design language.
- Framer Motion animations, toast notifications, loading skeletons, dedicated error / not-found / unauthorized pages.
- Legal pages: Privacy Policy, Terms of Service, About, Contact.

---

## 🧰 Technology Stack & npm Packages

### Frontend (this repo)

| Package | Why |
|---|---|
| `next` (16.5.2, App Router + Turbopack) | React framework, SSR, routing, redirects/proxy |
| `react` / `react-dom` 19 | UI library |
| `typescript` | Type safety |
| `tailwindcss` + `@tailwindcss/postcss` + `tw-animate-css` | Utility-first styling |
| `framer-motion` / `motion` | Animations |
| `lucide-react`, `@hugeicons/*`, `@fortawesome/*`, `@base-ui/react` | Icons & UI primitives |
| `react-hook-form` + `zod` + `@hookform/resolvers` | Forms & validation |
| `better-auth` + `@better-auth/mongo-adapter` | Authentication & sessions |
| `recharts` | Dashboard charts |
| `react-hot-toast` / `sonner` | Toast notifications |
| `date-fns` | Date formatting |
| `clsx`, `tailwind-merge`, `class-variance-authority`, `cn` | Class utilities |
| `mongodb` | Direct DB access for the Better Auth server instance |

### Backend ([pixel-mart-server](https://github.com/tasmiachowdhury1/pixel-mart-server))

`express`, `mongodb`, `stripe`, `cors`, `dotenv` — plus Google **Gemini** via the REST API for AI recommendations.

### Tools & Services

- **Vercel** — frontend & backend hosting
- **MongoDB Atlas** — database
- **Stripe** — payments
- **Google OAuth** — social login
- **Google AI Studio** — Gemini API key

---

## 🏗️ System Architecture

PixelMart follows a full-stack client-server architecture:

1. **Frontend (Next.js):** Handles the user interface, navigation, dashboards, forms, and user interactions.
2. **Authentication (Better Auth):** Manages email/password and Google authentication, sessions, and user identity.
3. **Backend (Express.js):** Provides REST APIs for products, orders, reviews, seller operations, admin management, and AI recommendations.
4. **Database (MongoDB):** Stores users, products, categories, orders, payments, and reviews.
5. **External Services:** Stripe handles payments, while Google Gemini powers AI recommendations.

The frontend communicates with the Express backend through HTTP requests. For protected API requests, the backend verifies the Better Auth session and checks the user's role and account status before allowing access.

**Architecture flow:**

`User → Next.js Frontend → Express REST API → MongoDB`

`Express REST API → Stripe / Google Gemini`

---

## 🚀 Getting Started

### Prerequisites

- Node.js 20+
- A MongoDB database (e.g. MongoDB Atlas)
- Stripe account + test keys
- Google OAuth credentials
- A Gemini API key ([Google AI Studio](https://aistudio.google.com/apikey))

### 1. Clone & install

```bash
git clone https://github.com/tasmiachowdhury1/pixel-mart.git
cd pixel-mart
npm install
```

### 2. Configure environment

Create `.env.local` in the project root (never commit it — `.env*` is git-ignored):

| Variable | Where it's used | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Browser | Base URL of the Express backend |
| `BETTER_AUTH_SECRET` | Server | Better Auth signing secret |
| `BETTER_AUTH_URL` | Server | This app's base URL |
| `MONGODB_URI` | Server | MongoDB connection string |
| `GOOGLE_CLIENT_ID` | Server | Google OAuth client id |
| `GOOGLE_CLIENT_SECRET` | Server | Google OAuth client secret |

> Stripe keys (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`) and the `GEMINI_API_KEY` live **only** in the backend `.env` — they are never exposed to the browser. See the server repo's `.env.example`.

### 3. Run

```bash
# terminal 1 — backend (port 5000)
cd ../pixel-mart-server && npm install && npm run dev

# terminal 2 — frontend (port 3000)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 4. Production build

```bash
npm run build
npm start
```

---

## 📁 Project Structure

```text
src/
├── app/
│   ├── (public)/            # home, about, contact, privacy, terms, creators
│   ├── products/            # explore page (URL-driven filters) + [id] details
│   ├── checkout/            # Stripe checkout
│   ├── payment/             # success / failed / cancelled
│   ├── login/ register/     # auth pages (redirect authed users)
│   ├── unauthorized/        # 403 landing page
│   └── dashboard/
│       ├── buyer/           # overview, purchases, reviews, profile
│       ├── seller/          # overview, products, sales, earnings, reviews, profile
│       └── admin/           # overview, users, sellers, products, orders,
│                            # payments, reviews, profile
├── components/
│   ├── home/ shared/ products/ dashboard/
├── lib/                     # auth (server), auth-client, helpers
└── proxy.ts                 # guest redirects for protected routes
```

---

## 🔌 API Documentation

**Base URL (local):** `http://localhost:5000` ·  
**Production:** `https://pixel-mart-server.vercel.app`

Full endpoint tables, query parameters and middleware behaviour are documented in the **[pixel-mart-server README](https://github.com/tasmiachowdhury1/pixel-mart-server#readme)**.

### Route groups at a glance

| Group | Highlights |
|---|---|
| Admin (`/api/admin`) | overview, users + roles + **block/unblock**, seller applications, product moderation, **orders, payments, reviews moderation, chart stats** |
| Sellers (`/api/sellers`) | overview, my-products, my-orders, profile, apply, **monthly earnings stats** |
| Products (`/api/products`) | search, category, price/rating/fileType filters, sort, pagination |
| Reviews (`/api/reviews`) | product reviews, my-reviews, seller reviews, featured |
| Orders (`/api/orders`) | my-orders, Stripe checkout-session, verify-payment |
| AI (`/api/ai`) | `POST /recommend` — Gemini intent parsing + product matching |
| Stripe (`/api/stripe`) | signature-verified webhook |

**Access control** — *Public* → no auth; *Auth* → any valid Better Auth session; *Seller / Buyer / Admin* → valid session **and** matching role in the database; blocked accounts are rejected with `403`.

---

## 💳 Payment Flow

1. A buyer selects a digital product and starts checkout.
2. The backend creates a Stripe Checkout session.
3. The buyer completes payment on Stripe.
4. The backend verifies the payment; Stripe also delivers a signature-checked webhook that updates order/payment status.
5. The buyer lands on the success page with their order confirmed.

---

## 🔒 Security

- Every authenticated request is **re-verified server-side** against Better Auth; roles and account status are read from the database, never the client.
- Blocked users lose access to all authenticated endpoints immediately.
- Stripe webhook signatures are verified before processing.
- Secrets stay in environment variables (`.env` files are git-ignored); the Gemini key exists only on the server.
- Proxy-based redirects keep guests out of `/dashboard`, `/checkout` and `/become-a-seller`, and server-side layouts enforce the correct role.

---

## 📄 License

This project was developed for educational and portfolio purposes.

---

**Built with ❤️ using Next.js, Express.js, MongoDB, Stripe and Google Gemini.**
