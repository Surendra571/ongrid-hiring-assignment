# Initial Repository Audit

## 1. Project Architecture

This repository is a full-stack **Personal Expense Tracker** application structured into two main directories:

- **`backend/`** — Python 3 + Flask REST API using Flask-SQLAlchemy and PyMySQL:
  - [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py): Application factory (`create_app()`) registering REST endpoints under `/api/*`, configuring CORS, and calling `db.create_all()` on startup.
  - [`backend/models.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/models.py): SQLAlchemy ORM models (`Category` and `Expense`) with a foreign key from `expense.category_id` to `category.id` and a soft-delete flag `is_deleted` (`Integer`, default `0`).
  - [`backend/config.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/config.py): Loads `.env` via `python-dotenv` and constructs `SQLALCHEMY_DATABASE_URI` for MySQL (`mysql+pymysql://...`).
  - [`backend/schema.sql`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/schema.sql): DDL script creating `expense_tracker` database, `category` table, and `expense` table.
  - [`backend/requirements.txt`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/requirements.txt): `flask==3.0.0`, `flask-cors==4.0.0`, `flask-sqlalchemy==3.1.1`, `pymysql==1.1.0`, `python-dotenv==1.0.0`.
  - [`backend/.env.example`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/.env.example): Example MySQL connection environment variables.

- **`frontend/`** — React 18 + Vite single-page application using Recharts for charts:
  - [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx): Single-component UI managing categories, expense creation, paginated expense table, expense deletion, monthly category breakdown bar chart, and 6-month trend bar chart.
  - [`frontend/src/main.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/main.jsx): React DOM entry point.
  - [`frontend/src/index.css`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/index.css): Dark-themed styling.
  - [`frontend/vite.config.js`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/vite.config.js): Vite dev server on port `5173` proxying `/api` to `http://127.0.0.1:5001`.
  - [`frontend/package.json`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/package.json): `react`, `react-dom`, `recharts`, `vite`, `@vitejs/plugin-react`.

---

## 2. Existing Application Features

1. **Category Management**:
   - `GET /api/categories`: Lists all categories ordered by name.
   - `POST /api/categories`: Creates a new category (checks non-empty name and uniqueness).
   - `DELETE /api/categories/<cid>`: Attempts to delete a category by ID.
2. **Expense Management**:
   - `GET /api/expenses`: Paginated list of expenses ordered by `expense_date DESC, id DESC`.
   - `POST /api/expenses`: Creates an expense linked to a category with amount, description, and date.
   - `DELETE /api/expenses/<eid>`: Soft-deletes an expense by setting `is_deleted = 1`.
3. **Reporting & Analytics**:
   - `GET /api/reports/monthly`: Aggregates active expenses for a given `year` and `month` by category.
   - `GET /api/reports/monthly-trend`: Aggregates active expenses over the last 6 months.
   - Frontend Recharts bar charts for monthly category breakdown and 6-month spend trend, plus a paginated expense table with page-level total.

---

## 3. Identified Bugs

### Bug 1: Expense Pagination Offset Skips First Page of Records
- **Exact File & Function**: [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L51-L58) — `list_expenses()`
- **Why It Occurs**: Line 55 computes `offset = page * per_page` instead of `(page - 1) * per_page`. With `page=1` and `per_page=10`, `offset` is `10`, skipping the first 10 records.
- **Steps to Reproduce**:
  1. Create 12 expenses.
  2. Request `GET /api/expenses?page=1&per_page=10`.
  3. Observe that only 2 records (items 11–12) are returned instead of the first 10.
- **Proposed Fix**: Compute `offset = (page - 1) * per_page` after validating `page >= 1` and `1 <= per_page <= 50`.
- **Severity**: **Critical**

### Bug 2: Soft-Deleted Expenses Still Appear in Expense List and Total Count
- **Exact File & Function**: [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L56-L58) — `list_expenses()`
- **Why It Occurs**: `q = Expense.query` and `total = Expense.query.count()` do not filter by `Expense.is_deleted == 0`. While `report_monthly` and `report_monthly_trend` filter `Expense.is_deleted == 0`, `list_expenses` queries all rows including soft-deleted ones.
- **Steps to Reproduce**:
  1. Create an expense and note its `id`.
  2. Call `DELETE /api/expenses/<id>` (sets `is_deleted = 1`).
  3. Call `GET /api/expenses`.
  4. Observe the deleted expense is still returned in `items` and included in `total`.
- **Proposed Fix**: Filter `Expense.query.filter(Expense.is_deleted == 0)` for both `rows` and `total`. Also ensure `delete_expense` handles already-deleted expenses cleanly (e.g., returning 404 when not found or already deleted, or consistent behavior).
- **Severity**: **Critical**

### Bug 3: Category Deletion Breaks Referential Integrity / Triggers Foreign Key Constraint Failure
- **Exact File & Function**: [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L41-L49) — `delete_category(cid)`
- **Why It Occurs**: `delete_category` executes `Expense.query.filter_by(category_id=cid).update({"is_deleted": 1})` and then `db.session.delete(c)`. In [`backend/models.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/models.py#L17) and [`backend/schema.sql`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/schema.sql#L18), `expense.category_id` has a `NOT NULL` foreign key constraint to `category(id)` with default `ON DELETE RESTRICT`. Deleting the parent `Category` row while `Expense` rows still reference `cid` causes a database `IntegrityError` (HTTP 500) in MySQL (and in SQLite with FK enforcement enabled), and even without FK enforcement it would orphan historical expenses and corrupt `e.category.name`.
- **Steps to Reproduce**:
  1. Create a category (e.g., `"Food"`) and an expense in that category.
  2. Call `DELETE /api/categories/<cid>`.
  3. Observe an unhandled `IntegrityError` (HTTP 500) or orphaned expenses.
- **Proposed Fix**: Check if any expenses (active or historical) reference `category_id == cid`. If any exist, do not soft-delete them or delete the category; return HTTP `409 Conflict` with a clear error message (`"Cannot delete category with existing expenses"`). Only delete categories that have no referencing expenses.
- **Severity**: **High**

### Bug 4: Missing Input Validation & Unhandled 500 Errors Across Backend Endpoints
- **Exact File & Function**:
  - [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L51-L58) — `list_expenses()`
  - [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L78-L108) — `create_expense()`
  - [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L119-L135) — `report_monthly()`
- **Why It Occurs**:
  - `list_expenses`: `int(request.args.get("page", 1))` and `int(request.args.get("per_page", 10))` raise `ValueError` (HTTP 500) for non-integer query params and accept `page <= 0` or `per_page <= 0`.
  - `create_expense`:
    - `amount` is stored directly as `str(amount)` without checking if it is numeric, finite (`NaN`/`Infinity`), or positive (`> 0`). Invalid strings like `"abc"` or `"-5"` are accepted and later cause `ValueError` (HTTP 500) in `float(e.amount)` during reporting!
    - `int(category_id)` raises `ValueError`/`TypeError` (HTTP 500) for non-integer `category_id` (e.g., `"abc"` or boolean).
    - `datetime.strptime(expense_date[:10], "%Y-%m-%d").date()` raises `ValueError`/`TypeError` (HTTP 500) for invalid dates (e.g., `"2026-02-30"`, `"invalid"`), and silently truncates strings longer than 10 chars rather than validating `YYYY-MM-DD`.
    - Non-dict JSON payloads (e.g. JSON array) cause `AttributeError` (HTTP 500).
  - `report_monthly`: `year` and `month` are not validated (`month=13` or `month=0` or `year=0` raises `ValueError` in `date(year, month, 1)` -> HTTP 500; non-integer `year=abc` with `type=int` silently falls back to `None` instead of returning HTTP 400).
- **Steps to Reproduce**:
  1. `POST /api/expenses` with `{"category_id": 1, "amount": "abc", "expense_date": "2026-01-01"}` -> succeeds with 201, then `GET /api/reports/monthly?year=2026&month=1` crashes with 500 `ValueError`.
  2. `POST /api/expenses` with `{"category_id": 1, "amount": 10, "expense_date": "2026-02-30"}` -> crashes with 500 `ValueError`.
  3. `GET /api/expenses?page=abc` or `GET /api/reports/monthly?year=2026&month=13` -> crashes with 500.
- **Proposed Fix**: Add reusable validation helpers for positive integers (`page`, `per_page`, `category_id`), positive finite amounts (stored normalized, e.g., `Decimal` / `"12.50"`), strict `YYYY-MM-DD` dates, and `year`/`month` bounds (`1 <= year <= 9999`, `1 <= month <= 12`), returning HTTP `400 Bad Request` with clear JSON error messages.
- **Severity**: **High**

### Bug 5: API Contract Mismatch on Monthly Trend Endpoint
- **Exact File & Function**:
  - [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L155-L173) — `report_monthly_trend()`
  - [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L57-L70) — `loadTrend()`
- **Why It Occurs**: Backend returns `{"trend_rows": [{"period": "2026-07", "spend": 123.45}, ...]}`, whereas frontend `loadTrend()` reads `data.monthly_series.map((row) => ({ month: row.month, total: row.total }))`. Because `data.monthly_series` is `undefined`, `.map()` throws a `TypeError` and the Monthly Trend chart displays an error instead of rendering.
- **Steps to Reproduce**:
  1. Open the application in a browser.
  2. Observe the "Monthly trend (6 months)" card shows `Cannot read properties of undefined (reading 'map')`.
- **Proposed Fix**: Align the API contract without duplicating data: update `report_monthly_trend()` (or both) so the backend returns `{"monthly_series": [{"month": f"{y}-{m:02d}", "total": s}, ...]}` matching the frontend's expected schema cleanly.
- **Severity**: **High**

### Bug 6: Expense Page Total Performs String Concatenation Instead of Numeric Addition
- **Exact File & Function**: [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L136) — `App()` (`pageTotal`)
- **Why It Occurs**: Backend serializes `amount` as a string (`str(e.amount)`). Line 136 runs `expenses.reduce((a, e) => a + e.amount, 0)`. In JavaScript, `0 + "12.50" + "5.00"` evaluates to `"012.505.00"` (string concatenation).
- **Steps to Reproduce**:
  1. Add two expenses of `12.50` and `5.00`.
  2. Look at "Sum on this page" in the Reporting card.
  3. Observe it displays `012.505.00` instead of `17.50`.
- **Proposed Fix**: Convert `e.amount` to a number (`Number(e.amount)`) in the reducer, guard against non-finite values, format to 2 decimal places (`pageTotal.toFixed(2)`), and update the UI label from `Sum on this page (strings):` to `Sum on this page:`.
- **Severity**: **High**

### Bug 7: Pagination `totalPages` Uses `Math.floor` Instead of `Math.ceil`
- **Exact File & Function**: [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L137) — `App()` (`totalPages`)
- **Why It Occurs**: `const totalPages = Math.max(1, Math.floor(total / perPage));` truncates fractional pages. For `total = 11` and `perPage = 10`, `totalPages` evaluates to `1`, disabling the `Next` button and making the remaining record unreachable.
- **Steps to Reproduce**:
  1. Create 11 expenses (with `perPage = 10`).
  2. Observe pagination displays `Page 1 / 1 (total 11)` and the `Next` button is disabled.
- **Proposed Fix**: Replace `Math.floor(total / perPage)` with `Math.ceil(total / perPage)`.
- **Severity**: **Medium**

### Bug 8: Category Chart `dataKey` Mismatch Prevents Bars From Rendering
- **Exact File & Function**:
  - [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L256) — `App()` (`<Bar dataKey="value" ... />`)
  - [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L151) — `report_monthly()` (`category_totals_for_chart`)
- **Why It Occurs**: Backend returns `category_totals_for_chart: [{"name": x["category_name"], "amt": x["total"]}]`, while the frontend Recharts `<Bar>` uses `dataKey="value"`. Since `value` does not exist on the data objects, no bars render in the category chart.
- **Steps to Reproduce**:
  1. Add expenses in the current month.
  2. View the "Reporting" bar chart.
  3. Observe the X-axis shows category names, but no bars are drawn.
- **Proposed Fix**: Align the key between backend and frontend (e.g., use `dataKey="amt"` in `App.jsx` or return `"value"` in `category_totals_for_chart`). Standardizing on `amt` in `App.jsx` (or `value` in backend) without duplicating keys resolves the mismatch cleanly.
- **Severity**: **High**

### Bug 9: Missing Error Handling, Loading States, and Empty States in Frontend
- **Exact File & Function**: [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L34-L134) — `loadCategories`, `loadExpenses`, `loadMonthlyReport`, `loadTrend`, `addCategory`, `addExpense`, `removeExpense`
- **Why It Occurs**:
  - `loadCategories`, `loadExpenses`, and `loadMonthlyReport` do not check `r.ok` or catch network/JSON errors.
  - `loadTrend` does not check `r.ok` before parsing JSON.
  - `addCategory`, `addExpense`, and `removeExpense` do not catch network errors, and `removeExpense` does not check `r.ok` or handle deleting the last item on `page > 1` (leaving the user on an empty page).
  - `addExpense` sends `category_id: Number("")` (`0`) when no category is selected instead of validating client-side or showing a clear error.
  - No loading or empty states are rendered for the expense table or charts.
- **Steps to Reproduce**:
  1. Stop the backend or return a 400/500 error (e.g., enter `month=13` in the Reporting month input).
  2. Observe unhandled promise rejections in console and silent failures in the UI.
- **Proposed Fix**: Introduce a reusable API fetch helper that checks `r.ok`, parses JSON safely, surfaces clear error messages, adds loading/empty states for tables and charts, and adjusts `page` if deleting the last item on a page > 1.
- **Severity**: **Medium**
