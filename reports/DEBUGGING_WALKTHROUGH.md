# Debugging Walkthrough

## 1. Discovery & Audit Methodology

Before modifying any code, every source file in `backend/` and `frontend/` was read line-by-line and mapped to the application's data flow:
- **Database layer** ([`backend/models.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/models.py), [`backend/schema.sql`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/schema.sql))
- **API layer** ([`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py), [`backend/config.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/config.py))
- **UI & API client layer** ([`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx), [`frontend/vite.config.js`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/vite.config.js))

Suspected issues were treated as hypotheses and reproduced using an isolated test script against the unmodified backend before writing fixes.

---

## 2. Root-Cause Isolation

1. **Pagination & Soft-Delete (`list_expenses`)**:
   - Reproducing `GET /api/expenses?page=1&per_page=10` with 12 records returned only 2 records (`total: 12`), immediately confirming `offset = page * per_page` skipped the first page.
   - Deleting one expense and re-querying still returned `total: 12`, confirming `Expense.is_deleted == 0` was missing from `list_expenses()`.

2. **Category Foreign-Key Integrity (`delete_category`)**:
   - Enabling `PRAGMA foreign_keys=ON` in SQLite (matching MySQL's `FOREIGN KEY ... ON DELETE RESTRICT`) reproduced the exact `IntegrityError` when deleting a category that had expenses.
   - Rather than cascading deletes and destroying historical financial records, returning `409 Conflict` preserves both referential integrity and historical expense accuracy.

3. **Input Validation & Report Crashes**:
   - Sending `amount: "abc"` to `POST /api/expenses` succeeded with `201`, which subsequently caused `GET /api/reports/monthly` and `GET /api/reports/monthly-trend` to crash with `ValueError: could not convert string to float: 'abc'`.
   - Using `Decimal` validation at write time (`_parse_positive_amount`) prevents bad data from ever entering the database, while `_parse_int_param` and `_parse_iso_date` eliminate unhandled `ValueError`/`TypeError` 500s across all endpoints.

4. **Frontend/Backend Contract & State Bugs**:
   - Comparing [`backend/app.py`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/backend/app.py) with [`frontend/src/App.jsx`](file:///d:/BACKEND-2026/ongrid-hiring-assignment/frontend/src/App.jsx) revealed two contract mismatches:
     - `/api/reports/monthly-trend` returned `trend_rows` (`period`, `spend`) while the frontend expected `monthly_series` (`month`, `total`).
     - `/api/reports/monthly` returned `category_totals_for_chart` with `amt`, while `<Bar dataKey="value" />` looked for `value`.
   - Inspection of `pageTotal` and `totalPages` in `App.jsx` showed string concatenation (`0 + "12.50"`) and `Math.floor(total / perPage)` truncating partial pages.

---

## 3. Why the Chosen Solutions Are Correct & Regression Prevention

- **Single source of truth for contracts**: Aligned `monthly_series` (`month`, `total`) and `category_totals_for_chart` (`name`, `amt`) without duplicating keys.
- **Reusable helpers**: Extracted `_get_json_dict`, `_parse_int_param`, `_parse_positive_amount`, `_parse_iso_date` in the backend and `apiFetch`, `calculatePageTotal`, `calculateTotalPages` in the frontend.
- **Regression suite**: 31 `pytest` tests and 6 `vitest` tests cover every fixed bug, boundary condition (leap-year February, partial pages, invalid inputs, FK conflicts), and UI flow.
