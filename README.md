# Ledger — Expense Tracker

A full personal finance tracker: register/login, add income and expenses,
categorize transactions, search and filter, view monthly reports, and
visualize spending with charts. Built to match the full project brief —
CRUD, auth, dashboards, charts, and a responsive UI — in two parts:

```
expense-tracker/
├── client/     ← WORKS RIGHT NOW, no install needed
└── server/     ← Node/Express + MongoDB backend, for when you want a real database
```

## 1. Try it immediately (client/)

`client/` is a complete, working expense tracker that runs entirely in
your browser — no build step, no npm install, no backend required.

**To run it:** open `client/index.html` in any modern browser (double-click
it, or drag it into a browser tab). That's it.

It works this way so you have something usable the moment you unzip this,
instead of waiting on a database and a deploy. It's not a toy demo — every
feature from the brief is implemented and your data really persists
(in your browser's local storage) between visits.

### What's implemented
- **Auth** — register, log in, log out, update profile (name, email, currency)
- **Dashboard** — total income, total expenses, current balance, this month's spending, recent activity, income-vs-expense chart
- **Add / edit / delete transactions** — title, amount, category, date, type, notes
- **Categories** — Salary, Freelancing, Investments (income) · Food, Shopping, Travel, Rent, Bills, Entertainment, Other (expense)
- **Transaction history** — sortable columns, running balance, pagination
- **Search & filter** — by title, type, category, date range, amount range
- **Monthly reports** — income, expenses, savings, spending rate, category breakdown
- **Charts** — category pie/doughnut, 6-month income vs. expense bars, cumulative balance line (Chart.js)
- **Export CSV** — download filtered transactions
- **Dark mode** toggle
- **Responsive design** — usable on phones, tablets, and desktop

### A note on the login
To keep this a zero-install, double-click-and-go app, accounts and
passwords are stored in your browser's `localStorage`, not encrypted. This
is fine for trying the app or using it personally on your own machine, but
**don't reuse a real password**, and don't treat it as production-secure
auth. The `server/` folder below shows how to do this properly with
hashed passwords and a real database.

## 2. Going full-stack (server/)

`server/` is a real backend scaffold matching the original brief exactly:
Node.js, Express, MongoDB (via Mongoose), JWT authentication, and bcrypt
password hashing. It's not wired to the client automatically — connecting
them is a deliberate next step, described below, so you can decide when
you're ready to stand up a database.

### Setup
```bash
cd server
npm install
cp .env.example .env   # then fill in MONGO_URI and JWT_SECRET
npm run dev             # or: npm start
```

### API routes
| Method | Route                        | Description                  |
|--------|-------------------------------|-------------------------------|
| POST   | /api/auth/register            | Create an account             |
| POST   | /api/auth/login                | Log in, receive a JWT         |
| GET    | /api/auth/me                   | Get the current profile       |
| PUT    | /api/auth/me                   | Update name / currency        |
| GET    | /api/transactions              | List (supports filters below) |
| POST   | /api/transactions              | Create a transaction          |
| PUT    | /api/transactions/:id          | Update a transaction          |
| DELETE | /api/transactions/:id          | Delete a transaction          |
| GET    | /api/transactions/report       | Monthly report (`?month=YYYY-MM`) |

`GET /api/transactions` accepts query params: `type`, `category`, `from`,
`to`, `min`, `max`, `search`, `page`, `limit`.

### Connecting the client to this server
The client's `js/app.js` isolates every piece of persistence behind a
single `Store` object at the top of the file. To swap local storage for
this real API, replace the methods on `Store` with `fetch()` calls to the
routes above and store the returned JWT (e.g. in memory or a cookie) to
attach as `Authorization: Bearer <token>` on subsequent requests. Nothing
else in the UI layer needs to change — the render functions just read from
`currentUser.transactions`, however it got populated.

### Suggested deployment (matches the original brief)
- Frontend → Vercel (or any static host, since `client/` has no build step)
- Backend → Render or Railway
- Database → MongoDB Atlas

## Bonus ideas to grow this project
Dark mode and CSV export are already in. Natural next additions: recurring
transactions, budget limits with email alerts, receipt OCR, multi-currency
conversion, PDF report export, and a PWA manifest for installability.
