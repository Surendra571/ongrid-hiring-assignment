# Video Demonstration Script (3–5 Minutes)

**Target Duration**: ~4–5 minutes  
**Setup**: Screen share showing your IDE (`backend/app.py`, `frontend/src/App.jsx`, `frontend/src/utils.js`, terminal test output) and browser (`http://localhost:5173`), with camera enabled.

---

## 1. Introduction & Objective (~20s)
> "Hi, I'm Surendra. For the OnGrid hiring assignment, I audited, debugged, and fixed the Personal Expense Tracker application. The goal was to find at least five genuine bugs across the Flask backend, MySQL schema, and React frontend, reproduce them, apply targeted fixes without rewriting the architecture, and verify everything with automated tests."

## 2. Application Architecture (~20s)
> "The stack is a Python Flask API using Flask-SQLAlchemy and PyMySQL on the backend, MySQL 8.4 for persistence with `category` and `expense` tables, and a React + Vite frontend using Recharts for the monthly category breakdown and 6-month trend charts. Vite proxies `/api` requests to Flask on port 5001."

---

## 3. All 9 Bugs Discovered & Fixed (With Exact File & Line Numbers) (~2m 15s)

Walk through each bug in your IDE using the exact lines below:

### Backend (`backend/app.py`)
1. **BUG-01 (Critical) — Pagination Off-by-One**  
   - **Show**: [`backend/app.py` L130–L147](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L130-L147) (specifically `offset = (page - 1) * per_page` at **L139**)
   - **Say**: *"Originally `list_expenses` computed `offset = page * per_page`, so `page=1` skipped the first 10 records. I fixed it to `(page - 1) * per_page` and added validation for `page >= 1` and `per_page >= 1`."*

2. **BUG-02 (Critical) — Soft-Deleted Expenses Leaking into List & Total**  
   - **Show**: [`backend/app.py` L140–L141](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L140-L141) and [`L218–L225`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L218-L225)
   - **Say**: *"Deleting an expense sets `is_deleted = 1`, but `list_expenses` queried `Expense.query` without filtering `is_deleted == 0`, so deleted items stayed in the table and `total` count. I filtered both the query and count by `Expense.is_deleted == 0` at lines 140–141, and updated `delete_expense` at lines 220–222 to return 404 if already deleted."*

3. **BUG-03 (High) — Category Deletion Foreign-Key Crash**  
   - **Show**: [`backend/app.py` L114–L123](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L114-L123) (specifically **L119–L120**)
   - **Say**: *"Previously, `delete_category` tried to soft-delete expenses and then delete the parent `Category` row, which triggered a MySQL foreign-key `IntegrityError` (HTTP 500) because `expense.category_id` is `NOT NULL`. Now lines 119–120 check if any expense references the category and return `409 Conflict`, preserving historical records and referential integrity."*

4. **BUG-04 (High) — Missing Input Validation & Unhandled 500 Crashes**  
   - **Show**: Validators at [`backend/app.py` L15–L75](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L15-L75), `create_expense` at [`L167–L196`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L167-L196), and `report_monthly` at [`L227–L246`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L227-L246)
   - **Say**: *"Invalid amounts like `'abc'` or `-10` were stored as strings and later crashed `float(e.amount)` in the reports with 500 `ValueError`s; invalid dates like `2026-02-30` and `month=13` also caused 500s. I added reusable validators (`_get_json_dict`, `_parse_int_param`, `_parse_positive_amount` using `Decimal`, and `_parse_iso_date`) so all invalid inputs return clean `400 Bad Request` responses."*

5. **BUG-05 (High) — Monthly Trend API Contract Mismatch**  
   - **Show**: [`backend/app.py` L280–L297](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L280-L297) (specifically **L296–L297**) and [`frontend/src/App.jsx` L86–L97](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L86-L97)
   - **Say**: *"The backend returned `trend_rows` with `period` and `spend`, while the frontend expected `monthly_series` with `month` and `total`, throwing a `TypeError` on `.map()`. I aligned the backend response at line 296–297 to return `monthly_series` cleanly."*

### Frontend (`frontend/src/App.jsx` & `frontend/src/utils.js`)
6. **BUG-06 (High) — Expense Page Total String Concatenation**  
   - **Show**: [`frontend/src/utils.js` L1–L7](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/utils.js#L1-L7) and [`frontend/src/App.jsx` L186 & L302](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L186)
   - **Say**: *"Because `amount` comes back as a string, `expenses.reduce((a, e) => a + e.amount, 0)` concatenated strings like `'012.507.50'`. `calculatePageTotal` in `utils.js` lines 1–7 converts each amount to a finite `Number` and line 302 formats it with `.toFixed(2)`."*

7. **BUG-07 (Medium) — Pagination `totalPages` Truncation**  
   - **Show**: [`frontend/src/utils.js` L9–L13](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/utils.js#L9-L13) and [`frontend/src/App.jsx` L187](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L187)
   - **Say**: *"`totalPages` used `Math.floor(total / perPage)`, so 11 items with 10 per page showed 1 page and disabled the Next button. `calculateTotalPages` at `utils.js` line 12 uses `Math.ceil`."*

8. **BUG-08 (High) — Category Chart `dataKey` Mismatch**  
   - **Show**: [`frontend/src/App.jsx` L321](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L321) and [`backend/app.py` L274–L276](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py#L274-L276)
   - **Say**: *"The backend returns `amt` in `category_totals_for_chart` (line 275), but the Recharts `<Bar>` used `dataKey='value'`, so no bars rendered. Updating line 321 in `App.jsx` to `dataKey='amt'` fixed the chart."*

9. **BUG-09 (Medium) — Error Handling, Loading & Empty States**  
   - **Show**: [`frontend/src/utils.js` L15–L25](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/utils.js#L15-L25) and [`frontend/src/App.jsx` L40–L184, L304–L310, L356–L370](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx#L40-L184)
   - **Say**: *"Previously `fetch` calls didn't check `res.ok` or catch network errors, and there were no loading or empty states. `apiFetch` in `utils.js` lines 15–25 surfaces server errors cleanly, and `App.jsx` now handles loading, empty tables/charts, and steps back a page when deleting the last item on page > 1 (lines 174–178)."*

---

## 4. Automated Test Results (~25s)
> *(Show terminal)*  
> "I added 31 `pytest` tests in `backend/tests/test_app.py` using an isolated database with foreign keys enabled—all 31 pass. On the frontend, I added 6 `vitest` + React Testing Library tests in `frontend/src/App.test.jsx`—all 6 pass, and `npm run build` succeeds cleanly."

## 5. Live Application Demo (~40s)
> *(Show browser at `http://localhost:5173`)*  
> "In the live dashboard connected to MySQL 8.4, I can create a category, add expenses, verify the numeric page total, view both the monthly category chart and 6-month trend chart, test pagination, and delete an expense so it disappears from both the table and charts."

## 6. Closing (~15s)
> "Reproducing each bug first, validating inputs at the API boundary, and locking down backend/frontend contracts with automated tests made the application reliable and maintainable. Thank you!"
