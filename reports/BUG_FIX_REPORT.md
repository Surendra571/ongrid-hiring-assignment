# Bug Fix Report

## Summary

Nine genuine bugs (five backend, four frontend/API-contract) were reproduced, fixed, and verified with automated regression tests.

---

## BUG-01: Expense Pagination Offset Skips First Page

- **Title**: Expense pagination offset skips first page of records
- **Severity**: **Critical**
- **Root Cause**: [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py) `list_expenses()` computed `offset = page * per_page` instead of `(page - 1) * per_page`.
- **Reproduction Steps**:
  1. Create 12 expenses.
  2. Request `GET /api/expenses?page=1&per_page=10`.
  3. Observe only 2 items are returned (the first 10 are skipped).
- **Before / After Behavior**:
  - *Before*: `page=1, per_page=10` used `offset=10` and returned items 11–12.
  - *After*: `page=1, per_page=10` uses `offset=0` and returns items 1–10; `page=2` returns items 11–12.
- **Files Changed**: [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py)
- **Fix Implemented**: Changed `offset = (page - 1) * per_page` and added `_parse_int_param` validation for `page >= 1` and `per_page >= 1` (capped at `50`).
- **Test Added**: `test_expense_pagination` in [`backend/tests/test_app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/tests/test_app.py)
- **Test Result**: Passed.

---

## BUG-02: Soft-Deleted Expenses Appear in List and Total Count

- **Title**: Soft-deleted expenses remain visible in `GET /api/expenses` and `total`
- **Severity**: **Critical**
- **Root Cause**: `list_expenses()` queried `Expense.query` and `Expense.query.count()` without filtering `Expense.is_deleted == 0`.
- **Reproduction Steps**:
  1. Create 12 expenses and soft-delete 1 via `DELETE /api/expenses/<id>`.
  2. Request `GET /api/expenses?page=1&per_page=10`.
  3. Observe `total` is still `12` and the deleted item appears in `items`.
- **Before / After Behavior**:
  - *Before*: Deleted expenses appeared in the paginated list and `total`.
  - *After*: `list_expenses()` filters `Expense.is_deleted == 0` for both `rows` and `total`; `delete_expense()` returns `404` if the expense does not exist or is already deleted.
- **Files Changed**: [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py)
- **Fix Implemented**: Applied `q = Expense.query.filter(Expense.is_deleted == 0)` for both `total = q.count()` and `rows = q...`.
- **Test Added**: `test_soft_delete_and_exclusion` in [`backend/tests/test_app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/tests/test_app.py)
- **Test Result**: Passed.

---

## BUG-03: Category Deletion Breaks Referential Integrity

- **Title**: Deleting a category with expenses triggers a foreign-key `IntegrityError` (HTTP 500)
- **Severity**: **High**
- **Root Cause**: `delete_category()` soft-deleted expenses for `cid` and then called `db.session.delete(c)`. Because `expense.category_id` has a `NOT NULL` foreign key constraint to `category.id` (`ON DELETE RESTRICT`), deleting the parent category raised `IntegrityError`.
- **Reproduction Steps**:
  1. Create a category and an expense under it.
  2. Request `DELETE /api/categories/<cid>`.
  3. Observe unhandled `IntegrityError` (HTTP 500).
- **Before / After Behavior**:
  - *Before*: Raised `IntegrityError` (HTTP 500) and attempted to mutate historical expenses.
  - *After*: Returns HTTP `409 Conflict` (`{"error": "Cannot delete category with existing expenses"}`) when any expense references the category, preserving historical records and referential integrity. Unused categories delete cleanly (`200`).
- **Files Changed**: [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py)
- **Fix Implemented**: Replaced the bulk soft-delete + delete with an existence check `Expense.query.filter_by(category_id=cid).first()` returning `409`.
- **Test Added**: `test_category_deletion_with_existing_expenses` in [`backend/tests/test_app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/tests/test_app.py)
- **Test Result**: Passed.

---

## BUG-04: Missing Input Validation & Unhandled 500 Errors

- **Title**: Unvalidated amounts, dates, category IDs, pagination params, and report year/month cause HTTP 500 crashes
- **Severity**: **High**
- **Root Cause**: `create_expense()` stored unvalidated `str(amount)` (allowing `"abc"`, `"-10"`, `"NaN"` which later crashed `float(e.amount)` in reports), and `create_expense()`, `list_expenses()`, and `report_monthly()` performed raw `int()` / `strptime()` / `date()` calls without error handling.
- **Reproduction Steps**:
  1. `POST /api/expenses` with `amount: "abc"` returned `201`, then `GET /api/reports/monthly` and `GET /api/reports/monthly-trend` crashed with `ValueError`.
  2. `GET /api/reports/monthly?year=2026&month=13` crashed with `ValueError`.
  3. `GET /api/expenses?page=abc` crashed with `ValueError`.
- **Before / After Behavior**:
  - *Before*: Invalid inputs either corrupted data or returned unhandled HTTP 500 errors.
  - *After*: Reusable validators (`_get_json_dict`, `_parse_int_param`, `_parse_positive_amount`, `_parse_iso_date`) validate all inputs and return clear HTTP `400 Bad Request` JSON responses.
- **Files Changed**: [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py)
- **Fix Implemented**: Added strict validation helpers using `Decimal` for positive finite amounts, `datetime.strptime` for `YYYY-MM-DD` dates, and integer range checks for `page`, `per_page`, `category_id`, `year` (`1..9999`), and `month` (`1..12`).
- **Test Added**: `test_create_expense_invalid_amount`, `test_create_expense_invalid_date`, `test_create_expense_invalid_category`, `test_monthly_report_boundaries_and_validation` in [`backend/tests/test_app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/tests/test_app.py)
- **Test Result**: Passed.

---

## BUG-05: Monthly Trend API Contract Mismatch

- **Title**: `/api/reports/monthly-trend` response keys do not match frontend expectations
- **Severity**: **High**
- **Root Cause**: Backend returned `{"trend_rows": [{"period": ..., "spend": ...}]}`, while frontend `loadTrend()` read `data.monthly_series.map((row) => ({ month: row.month, total: row.total }))`, causing a `TypeError`.
- **Reproduction Steps**:
  1. Open the dashboard.
  2. Observe "Monthly trend (6 months)" displays `Cannot read properties of undefined (reading 'map')`.
- **Before / After Behavior**:
  - *Before*: Frontend threw `TypeError` and failed to render the trend chart.
  - *After*: Backend returns `{"monthly_series": [{"month": "YYYY-MM", "total": ...}]}` matching the frontend contract without duplicate fields.
- **Files Changed**: [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py)
- **Fix Implemented**: Updated `report_monthly_trend()` response schema to `monthly_series` with `month` and `total`.
- **Test Added**: `test_monthly_trend_structure` in [`backend/tests/test_app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/tests/test_app.py) and chart rendering test in [`frontend/src/App.test.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.test.jsx)
- **Test Result**: Passed.

---

## BUG-06: Expense Page Total String Concatenation

- **Title**: `pageTotal` concatenates string amounts instead of adding numbers
- **Severity**: **High**
- **Root Cause**: Backend returns `amount` as a string (`"12.50"`), and [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx) ran `expenses.reduce((a, e) => a + e.amount, 0)`.
- **Reproduction Steps**:
  1. Add expenses `"12.50"` and `"7.50"`.
  2. Observe "Sum on this page" displays `"012.507.50"`.
- **Before / After Behavior**:
  - *Before*: String concatenation (`"012.507.50"`).
  - *After*: Numeric addition formatted to 2 decimal places (`"20.00"`).
- **Files Changed**: [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx), [`frontend/src/utils.js`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/utils.js)
- **Fix Implemented**: Added `calculatePageTotal()` converting `Number(item.amount)` with `Number.isFinite` guard and `.toFixed(2)` formatting.
- **Test Added**: `sums string amounts numerically instead of concatenating` and `renders category chart, monthly trend chart, numeric page total, and ceil pagination` in [`frontend/src/App.test.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.test.jsx)
- **Test Result**: Passed.

---

## BUG-07: Pagination `totalPages` Uses `Math.floor`

- **Title**: `totalPages` truncates fractional pages with `Math.floor`
- **Severity**: **Medium**
- **Root Cause**: `Math.max(1, Math.floor(total / perPage))` returned `1` when `total = 11` and `perPage = 10`, disabling the `Next` button.
- **Reproduction Steps**:
  1. Have 11 expenses with `perPage = 10`.
  2. Observe `Page 1 / 1 (total 11)` and disabled `Next` button.
- **Before / After Behavior**:
  - *Before*: `totalPages = 1` for `total = 11`.
  - *After*: `totalPages = 2` for `total = 11` using `Math.ceil`.
- **Files Changed**: [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx), [`frontend/src/utils.js`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/utils.js)
- **Fix Implemented**: Added `calculateTotalPages()` using `Math.max(1, Math.ceil(safeTotal / safePerPage))`.
- **Test Added**: `computes total pages with Math.ceil for non-divisible totals` in [`frontend/src/App.test.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.test.jsx)
- **Test Result**: Passed.

---

## BUG-08: Category Chart `dataKey` Mismatch

- **Title**: Category BarChart uses `dataKey="value"` while backend returns `amt`
- **Severity**: **High**
- **Root Cause**: Backend `category_totals_for_chart` returns `{"name": ..., "amt": ...}`, while [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx) configured `<Bar dataKey="value" ... />`.
- **Reproduction Steps**:
  1. Add expenses in the current month.
  2. Observe category names on X-axis with no bars rendered.
- **Before / After Behavior**:
  - *Before*: Bars did not render because `value` was `undefined`.
  - *After*: `<Bar dataKey="amt" ... />` matches backend `amt` field and renders bars accurately.
- **Files Changed**: [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx)
- **Fix Implemented**: Updated `<Bar dataKey="amt" fill="#1d9bf0" name="Total" />`.
- **Test Added**: `renders category chart, monthly trend chart, numeric page total, and ceil pagination` in [`frontend/src/App.test.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.test.jsx)
- **Test Result**: Passed.

---

## BUG-09: Missing Frontend Error Handling, Loading States, and Empty States

- **Title**: Unhandled fetch errors and missing loading/empty states in React UI
- **Severity**: **Medium**
- **Root Cause**: `loadCategories`, `loadExpenses`, `loadMonthlyReport`, `loadTrend`, `addCategory`, `addExpense`, and `removeExpense` lacked `r.ok` checks, `try/catch` blocks, loading indicators, and empty-state messages.
- **Reproduction Steps**:
  1. Return HTTP 400/500 from any endpoint or start with an empty DB.
  2. Observe silent failures or unhandled promise rejections.
- **Before / After Behavior**:
  - *Before*: Errors were swallowed or caused unhandled rejections; empty tables/charts showed blank space.
  - *After*: `apiFetch()` checks `res.ok` and surfaces server error messages; loading and empty states render clearly; deleting the last item on `page > 1` steps back a page.
- **Files Changed**: [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx), [`frontend/src/utils.js`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/utils.js)
- **Test Added**: `renders empty states when backend returns no data` and `displays readable error messages when API requests fail` in [`frontend/src/App.test.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.test.jsx)
- **Test Result**: Passed.
