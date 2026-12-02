# Test Results Report

## 1. Environment

- **OS**: Windows
- **Python**: 3.12.10 (virtual environment at `backend/venv`)
- **Node.js**: v24.18.1
- **npm**: 10.7.0
- **Backend Test Framework**: `pytest` 9.2.0 (isolated SQLite `:memory:` database with `PRAGMA foreign_keys=ON`)
- **Frontend Test Framework**: `vitest` 2.1.9 + `@testing-library/react` + `jsdom`

---

## 2. Commands Executed

| Target | Command | Result |
| --- | --- | --- |
| Backend unit/API tests | `backend\venv\Scripts\pytest backend\tests\test_app.py -v` | **31 passed** in 6.68s |
| Frontend unit/UI tests | `Set-Location frontend; npm test` | **6 passed** in 6.88s |
| Frontend production build | `Set-Location frontend; npm run build` | **Built cleanly** in 11.59s |
| Live Flask HTTP E2E check | `backend\venv\Scripts\python .../e2e_http_verify.py` | **Passed** (`E2E_HTTP_VERIFICATION_PASSED`) |

---

## 3. Backend Test Results (`pytest`)

All **31 test cases** in [`backend/tests/test_app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/tests/test_app.py) passed:
- `test_create_and_list_category` — PASSED
- `test_duplicate_and_invalid_category` — PASSED
- `test_create_expense_valid` — PASSED
- `test_create_expense_invalid_amount` (10 parametrized invalid values: `-10`, `"0"`, `0`, `-5.5`, `"abc"`, `"NaN"`, `"Infinity"`, `""`, `None`, `True`) — PASSED
- `test_create_expense_invalid_date` (7 parametrized invalid dates) — PASSED
- `test_create_expense_invalid_category` (6 parametrized invalid IDs) — PASSED
- `test_expense_pagination` — PASSED
- `test_soft_delete_and_exclusion` — PASSED
- `test_category_deletion_with_existing_expenses` — PASSED
- `test_monthly_report_boundaries_and_validation` — PASSED
- `test_monthly_trend_structure` — PASSED

---

## 4. Frontend Test Results (`vitest`)

All **6 test cases** in [`frontend/src/App.test.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.test.jsx) passed:
- `Pure calculation helpers > sums string amounts numerically instead of concatenating` — PASSED
- `Pure calculation helpers > computes total pages with Math.ceil for non-divisible totals` — PASSED
- `App component flows > renders empty states when backend returns no data` — PASSED
- `App component flows > displays readable error messages when API requests fail` — PASSED
- `App component flows > renders category chart, monthly trend chart, numeric page total, and ceil pagination` — PASSED
- `App component flows > supports adding and deleting an expense` — PASSED

---

## 5. Build Results

`npm run build` (`vite build`) succeeded with exit code `0`:
- `dist/index.html` — `0.41 kB`
- `dist/assets/index-qaDwAFvV.css` — `1.40 kB`
- `dist/assets/index-DjVzGzLQ.js` — `523.20 kB`

---

## 6. Manual / Live HTTP Verification

- Started the Flask server (`python -m flask --app backend/app run --host 127.0.0.1 --port 5001 --no-reload`) against an isolated temporary SQLite database and verified end-to-end HTTP requests:
  - `POST /api/categories` -> `201`
  - `POST /api/expenses` (11 items) -> `201`
  - `GET /api/expenses?page=1&per_page=10` -> `200`, 10 items, `total: 11`
  - `DELETE /api/categories/<cid>` with existing expenses -> `409`
  - `DELETE /api/expenses/<eid>` -> `200`
  - `GET /api/expenses?page=1&per_page=10` after delete -> `200`, `total: 10`
  - `GET /api/reports/monthly?year=2026&month=12` -> `200` with `category_totals_for_chart`
  - `GET /api/reports/monthly-trend` -> `200` with 6-element `monthly_series`

---

## 7. Known Limitations

- **MySQL Runtime**: On this machine, TCP connection to `127.0.0.1:3306` failed (`TcpTestSucceeded: False`), and no `.env` file with MySQL credentials is configured in the workspace. Therefore, automated tests and the live HTTP verification ran against an isolated SQLite database (with `PRAGMA foreign_keys=ON` to enforce foreign-key constraints). Running against a live MySQL instance requires starting MySQL, executing [`backend/schema.sql`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/schema.sql), and creating `backend/.env` from [`backend/.env.example`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/.env.example).
