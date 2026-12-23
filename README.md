<div align="center">

<img src="public/icon.svg" alt="Growwly logo" width="88" />

# Growwly

**A mobile-first personal finance app built for India: track every rupee, plan each salary cycle, watch your net worth grow, and ask an AI about your money.**

Next.js 14 · TypeScript · Firebase · Tailwind CSS · Recharts · PWA

[Live app](https://growwly.vercel.app) · [Features](#features) · [Screenshots](#screenshots) · [Getting started](#getting-started) · [Architecture](#architecture) · [Deployment](#deploy-to-vercel)

</div>

---

## What is Growwly?

Growwly is a personal finance tracker for one person managing their own money. It goes past a basic expense log. It ties together:

- **Day-to-day tracking:** income, expenses, savings transfers, refunds, splits and tags
- **Planning:** a Needs / Wants / Savings budget for each **salary cycle**, not each calendar month
- **Wealth:** a live-valued net worth covering mutual funds, stocks, gold, EPF, PPF, NPS, Post Office schemes and liabilities
- **Obligations:** money you lent and borrowed, upcoming bills, and goal-based projects such as building a house
- **Guidance:** a financial health score, a "safe to spend" figure, smart insights, and an AI assistant that can answer questions and log transactions from a chat message

Everything is in INR with Indian digit grouping (₹1,23,450). The app installs as a PWA on your phone, and your data stays in your own Firebase account.

---

## Features

### 🏠 Dashboard (Overview)
- **Financial Pulse / health score (0–100):** a weighted score built from spending control (30), emergency fund progress (20), savings momentum (20), goal progress (15) and borrowing health (15). Each part is explained.
- **Safe to Spend:** how much you can still spend today and this week without breaking the cycle's plan.
- **This Month:** money in, money out and savings for the current salary cycle, with a weekly spend tracker.
- **Smart Insights and Alerts:** overspending, unusual spikes, bills that are due, and nudges.
- **Charts:** cash flow, category split, monthly bars, spending trend, and savings trend with a breakdown by vehicle.
- **Emergency fund card**, **money streaks and badges**, a **monthly recap** popup, and a **recurring transaction** prompt.

### 💸 Transactions
- Add income, expenses and savings, with **category auto-suggest**, **free-form tags** (e.g. "Goa trip"), notes and project links.
- **Split** an expense when you create it or edit it, and record **refunds** against the original expense.
- Daily groups with carry-forward balances, date-range filters, a tag spending summary, and full edit and delete.
- **Bill / receipt scanner:** photograph a bill and get the amount, merchant, date and category, with duplicate detection. A vision model on Groq reads it, with OpenRouter models as backup.
- **Quick-add from anywhere:**
  - **Share to Growwly:** share a receipt image from any app to the installed PWA (Web Share Target).
  - **iPhone Back Tap:** a signed iOS Shortcut that logs a transaction without opening the app.

### 📅 Planning & Spending Breakdown
- A budget for each **salary cycle**, grouped into **Needs / Wants / Savings** plans with savings targets.
- **Pace tracking** with an 80% checkpoint, a month-end forecast from past cycles, a "safe line", and a cycle review. Bars glow when you beat a plan or break one.
- **Spending Breakdown** page: a category grid, a needs/wants/savings donut, a daily spend heatmap (tap a day to jump to its transactions), a recurring vs. one-off split, and top transactions.

### 📈 Net Worth (Wealth)
- Assets minus liabilities, **valued at live prices**:
  - **Mutual funds:** daily NAV from mfapi.in, plus a **SIP wealth projection** over 5 to 20 years
  - **Stocks and indices:** live quotes
  - **Gold:** per-lot tracking by karat, priced from IBJA rates
  - **EPF and PPF:** values derived from contribution history and statutory interest rates
  - **NPS:** live scheme NAVs
  - **Post Office schemes**, cash, property and other assets
- **Savings ↔ holdings linking:** a savings transaction counts in exactly one place, so no rupee is counted twice.
- An emergency fund ledger and a **privacy mask** that hides amounts with one tap.

### 🎯 Goals & Projects
- Savings goals with targets, dates and progress.
- **Projects** with a budget (e.g. house construction). The amount paid comes from linked transactions.

### 🤝 Borrowings
- Track money **lent** and **borrowed** for each person, with a contacts list.
- Partial repayments, settling against a person's **whole balance**, settling a debt through an expense, and a net balance after settle-up.

### 🔔 Upcoming
- Upcoming bills and expected payments with categories and project links. Logging a payment turns the bill into a transaction.
- **Push reminders** (Web Push) at a time you choose, sent by Vercel Cron.

### 📊 Market
- Watchlists for indices, stocks and mutual funds, live gold rates, and market news from Economic Times and NDTV Profit RSS.
- Your holdings appear on the market cards with P&L.

### 🤖 Growwly AI
- **AI Assistant (`/chat`):** ask questions in plain language ("How much did I spend on food this cycle?"). The assistant can also **propose actions**: add, edit or delete a transaction, set a budget, create a goal, project, borrowing, upcoming bill or task, move money into savings, or record a refund. Every action appears as a **confirmation card** and nothing is saved until you approve it. It runs on Groq (`gpt-oss-120b`, with a fallback chain of models).
- **Growwly × Claude (`/ai`, local development only):** a hub of one-shot analysis cards backed by the Claude CLI on your own machine:
  - daily insights
  - monthly recap
  - payday plan
  - budget suggestions
  - "why did I spend this?"
  - recurring bill detection
  - net worth review
  - market digest
  - "can I afford it?"
  - goal coach
  - borrowing reminder drafts
  - receipt reader
  - transaction search and cleanup

  The cards read your data through a local MCP tool server. They exist only under `next dev` with `NEXT_PUBLIC_AI_LOCAL=1`, and production builds strip them out.
- **Claude phone connector:** add Growwly as a connector in the Claude app (claude.ai → Connectors), then log a transaction or check your safe-to-spend figure from a sentence on your phone. It previews first and saves only after you confirm. This runs in production and calls no model on the server.

### 🧩 Optional tabs
- **Tasks:** a to-do list with priorities (Immediate / This Week / Later / Someday).
- **Health:** daily movement and exercise routines with reminders.

Turn either one on in Settings.

### ⚙️ Settings & Admin
- Theme (light/dark), accent colour, salary cycle start, financial mode, push reminder hour, tab visibility, AI chatbot settings, linked sign-in accounts, and a **JSON backup export/import**.
- **Admin console (`/admin`):** user list, feature flags, in-app announcements and onboarding spotlights, a feedback inbox, an auth-alert log, an audit log and system metrics. It is protected by an admin email, a PIN and a signed session.

---

## Screenshots

| Dashboard | Transactions | Planning |
|:---:|:---:|:---:|
| <img src="docs/screenshots/dashboard.png" alt="Dashboard with health score and safe to spend" width="260" /> | <img src="docs/screenshots/transactions.png" alt="Transactions list grouped by day" width="260" /> | <img src="docs/screenshots/planning.png" alt="Budget plan showing the Needs categories" width="260" /> |
| **Net Worth** | **AI Assistant** | **Spending Breakdown** |
| <img src="docs/screenshots/networth.png" alt="Net worth with live prices, assets and liabilities" width="260" /> | <img src="docs/screenshots/ai-chat.png" alt="AI assistant proposing a transaction" width="260" /> | <img src="docs/screenshots/spending.png" alt="Spending by category donut" width="260" /> |
| **Borrowings** | **Market** | **Landing page** |
| <img src="docs/screenshots/borrowings.png" alt="Lent and borrowed balances per person" width="260" /> | <img src="docs/screenshots/market.png" alt="Market value, profit and loss, and indices" width="260" /> | <img src="docs/screenshots/landing.png" alt="Public landing page" width="260" /> |

---

## Tech stack

| Layer | Choice |
|---|---|
| Framework | [Next.js 14](https://nextjs.org/) (App Router) + React 18 + TypeScript |
| Styling | Tailwind CSS with an OKLCH design-token system, `next-themes` for dark mode |
| State | Zustand (`src/store/appStore.ts`) |
| Data & auth | Firebase Firestore + Firebase Auth (Google sign-in); `firebase-admin` on the server |
| Charts | Recharts |
| Forms / UI | react-hook-form, Headless UI, lucide-react and Tabler icons, react-hot-toast |
| PWA | `@ducanh2912/next-pwa` (offline shell, install prompt, share target) |
| Notifications | Web Push (`web-push`) triggered by Vercel Cron |
| AI | Groq (chat assistant, bill scanner), OpenRouter vision (bill scanner backup), Claude CLI + MCP (local AI hub), MCP connector for the Claude app |
| Hosting | Vercel (app) + Firebase (database/auth) |

---

## Getting started

### Prerequisites
- Node.js 18 or newer
- A Firebase account (the free Spark plan is enough)
- A Vercel account for hosting (free Hobby plan)
- Optional: API keys for Groq and OpenRouter, VAPID keys for push, and the Claude CLI for the local AI hub

### 1. Install

```bash
git clone https://github.com/saisooraj/Growwly.git
cd Growwly
npm install
```

### 2. Set up Firebase

1. In the [Firebase Console](https://console.firebase.google.com), click **Add project**. Google Analytics is optional.
2. **Authentication → Get started → Sign-in method**, then enable **Google**.
3. **Firestore Database → Create database**, choose **production mode** (the repo ships its own rules) and a region near you, such as `asia-south1` for India.
4. **Project Settings → Your apps → Add app → Web**, then copy the `firebaseConfig` values. They fill the six `NEXT_PUBLIC_FIREBASE_*` variables in the next step.
5. For the server routes (push, admin, iOS shortcut, Claude connector), go to **Project Settings → Service accounts → Generate new private key**. The JSON file gives you the three `FIREBASE_ADMIN_*` values.

### 3. Configure environment

```bash
cp .env.local.example .env.local
```

Only the six `NEXT_PUBLIC_FIREBASE_*` values are needed to run the core app. Every other variable turns on an optional feature.

| Variable | Needed for |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID` | **Required.** Firebase web config |
| `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY` | Server routes: push, admin, iOS shortcut, Claude connector |
| `GROQ_API_KEY` | AI Assistant chat and categorisation |
| `OPENROUTER_API_KEY` | Bill / receipt scanner |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_EMAIL` | Push reminders |
| `CRON_SECRET` | Authenticates the Vercel Cron call to `/api/push/send` |
| `ADMIN_EMAIL`, `NEXT_PUBLIC_ADMIN_EMAIL`, `ADMIN_PIN`, `ADMIN_SESSION_SECRET` | Admin console. The session secret also signs the local AI tool tokens |
| `NEXT_PUBLIC_APP_URL` | Public URL used in connector and shortcut links |
| `NEXT_PUBLIC_AI_LOCAL=1`, `CLAUDE_CLI_PATH` | Local Growwly × Claude hub (`next dev` only) |

### 4. Deploy the Firestore rules and indexes

```bash
npm install -g firebase-tools
firebase login
firebase use --add          # pick your Firebase project
firebase deploy --only firestore:rules,firestore:indexes
```

You can also paste [`firestore.rules`](firestore.rules) into **Firestore → Rules** in the console, but the indexes then have to be created by hand.

### 5. Run

```bash
npm run dev      # http://localhost:3000
npm run build    # production build
npm run start    # serve the production build
npm run lint
```

### Deploy to Vercel

1. Push the repo to GitHub, then in [Vercel](https://vercel.com) choose **Add New → Project** and import it.
2. Under **Settings → Environment Variables**, add the same variables as your `.env.local`. Set `NEXT_PUBLIC_APP_URL` to the production URL. Leave out `NEXT_PUBLIC_AI_LOCAL` and `CLAUDE_CLI_PATH`, because the Claude hub only runs locally.
3. Deploy. After that, Vercel redeploys on every push to `main`.
4. In Firebase, add your Vercel domain under **Authentication → Settings → Authorized domains**. Google sign-in fails on that domain until you do.

[`vercel.json`](vercel.json) schedules the push-reminder cron (`/api/push/send` at 03:00 and 14:00 UTC). Vercel sends `CRON_SECRET` with each call, so set that variable for reminders to work.

The Vercel CLI works too: `npm install -g vercel && vercel`.

**Cost:** for personal use, Firebase's free tier (1 GB Firestore storage, 50K reads and 20K writes a day, unlimited Google sign-ins) and Vercel's Hobby plan cost nothing.

---

## Architecture

```
src/
├── app/                    # Next.js App Router
│   ├── page.tsx            # Dashboard (or landing page when signed out)
│   ├── transactions/  planning/  planning/spending/  networth/
│   ├── goals/  borrowings/  upcoming/  market/  tasks/  health/
│   ├── chat/               # AI Assistant (Groq)
│   ├── ai/                 # Growwly × Claude hub (local dev only)
│   ├── settings/  login/  privacy/
│   ├── admin/              # Admin console
│   ├── share-target/       # PWA share target (receipt images)
│   └── api/
│       ├── chat/           # Assistant, categorise, scan-receipt
│       ├── ai/             # Local Claude runs (chat + one-shot features)
│       ├── mcp/            # MCP tool servers: local (/api/mcp) and phone connector (/api/mcp/[token])
│       ├── market/         # Proxies: stocks, indices, mf, gold, nps, news
│       ├── push/           # subscribe + cron-triggered send
│       ├── ios-shortcut/   # Back Tap quick-add
│       └── admin/  announcements/  feedback/  connector/  icon/
├── components/             # Feature-grouped UI (dashboard, transactions, networth, ai, …)
├── hooks/                  # useData (loads everything after auth), useChat, useAi, …
├── lib/
│   ├── firestore.ts        # All Firestore reads/writes in one place
│   ├── pulse.ts            # Health score + safe-to-spend engine
│   ├── cycle.ts            # Salary-cycle date math
│   ├── budgetPlan.ts       # Needs/Wants/Savings plan, pace and forecast
│   ├── holdingLinks.ts     # Savings ↔ holdings linking
│   ├── retirement.ts       # EPF / PPF / NPS valuation
│   ├── mfProjection.ts     # Pure SIP projection engine
│   ├── gold.ts  assetValuation.ts  spendingAnalytics.ts  badges.ts
│   ├── ocr/                # Receipt parsing, duplicate check, image resize
│   └── ai/                 # Providers, tool registry, MCP server, feature registry, local CLI bridge
├── store/appStore.ts       # Zustand global store
└── types/index.ts          # Shared domain types
```

**How the app is built**
- **Client-first pages.** Pages are client components. `AuthGuard` signs the user in, and `useData` loads their data into the Zustand store once, so every screen reads from the store.
- **One data layer.** All Firestore access goes through `src/lib/firestore.ts`, and `firestore.rules` scopes every document to its `userId`.
- **Salary cycles, not calendar months.** Budgets, summaries, the health score and the AI tools all follow the user's pay cycle (`lib/cycle.ts`).
- **Each rupee counts once.** A savings transaction is counted either inside the holding it is linked to or as "unlinked". It is never counted in both places.
- **The AI proposes and you confirm.** The assistant's write tools are `propose_*` calls that only take effect once you approve them on a confirmation card. Reads come from the app's own data, so the AI never invents figures.
- **Market data goes through proxies.** Third-party feeds are reached through `/api/market/*` routes, which avoids CORS problems and keeps the client simple.

---

## Data model (Firestore)

The main collections are `transactions`, `budgets`, `projects`, `borrowings`, `emergencyFunds`, `userSettings`, savings goals, assets and liabilities, upcoming items, tasks, health routines, push subscriptions, and admin collections (announcements, feedback, alerts, audit log). Security rules in [`firestore.rules`](firestore.rules) limit each document to its owner. The field-level shape of the core collections is defined by the TypeScript types in [`src/types/index.ts`](src/types/index.ts).

**Backup and restore:** go to **Settings → Data & privacy** to export everything as a JSON file (**Export backup**) or load one back in (**Restore from backup**). Exporting once a month to Google Drive or iCloud is a good habit.

---

## Privacy

- Your data is stored only in your own Firebase project, and each user can read only their own documents.
- Amounts can be masked on screen with one tap.
- You can export everything as JSON from Settings at any time.
- The Claude-backed AI hub runs only on your local machine. Production builds do not contain it.

---

## License

Private project. All rights reserved.
