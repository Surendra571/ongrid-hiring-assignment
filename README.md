# Personal Expense Tracker — OnGrid Hiring Assignment

A full-stack **Personal Expense Tracker** built with **React + Vite + Recharts** (frontend), **Python + Flask + Flask-SQLAlchemy** (backend), and **MySQL 8.4** (database).

- **Author**: KuruvaKumar ([GitHub - Surendra571](https://github.com/Surendra571))
- **Original Assignment Repo**: https://github.com/raj454raj/ongrid-hiring-assignment

---

## Summary of Bugs Fixed (9 Issues)

| ID | Severity | Area | Issue & Fix |
| --- | --- | --- | --- |
| BUG-01 | Critical | Backend | Fixed pagination offset (`(page - 1) * per_page` instead of `page * per_page`) in `list_expenses` |
| BUG-02 | Critical | Backend | Excluded soft-deleted expenses (`is_deleted == 0`) from `GET /api/expenses` items and `total` |
| BUG-03 | High | Backend | Prevented `IntegrityError` (HTTP 500) on `DELETE /api/categories/<cid>` by returning `409 Conflict` when expenses exist |
| BUG-04 | High | Backend | Added reusable validation for amounts (`Decimal`, positive, finite), dates (`YYYY-MM-DD`), category IDs, pagination, and report `year`/`month` |
| BUG-05 | High | API Contract | Aligned `/api/reports/monthly-trend` response to `{"monthly_series": [{"month", "total"}]}` |
| BUG-06 | High | Frontend | Fixed `pageTotal` string concatenation (`0 + "12.50"`) using numeric addition + `.toFixed(2)` |
| BUG-07 | Medium | Frontend | Fixed `totalPages` truncation using `Math.ceil` instead of `Math.floor` |
| BUG-08 | High | Frontend | Aligned Category BarChart `dataKey` to `"amt"` to match backend `category_totals_for_chart` |
| BUG-09 | Medium | Frontend | Added `apiFetch()` error handling, loading indicators, empty states, and page-step-back on delete |

*(Also added URL-encoding via `quote_plus` in `backend/config.py` so special characters in `MYSQL_PASSWORD` connect cleanly.)*

---

## Project Structure

- `backend/` — Flask REST API, SQLAlchemy models, `schema.sql`, and `pytest` suite (`backend/tests/test_app.py`)
- `frontend/` — React + Vite SPA, Recharts dashboards, and `vitest` suite (`frontend/src/App.test.jsx`)
- `reports/` — Detailed engineering documentation:
  - [`reports/INITIAL_AUDIT.md`](reports/INITIAL_AUDIT.md)
  - [`reports/BUG_FIX_REPORT.md`](reports/BUG_FIX_REPORT.md)
  - [`reports/TEST_RESULTS.md`](reports/TEST_RESULTS.md)
  - [`reports/DEBUGGING_WALKTHROUGH.md`](reports/DEBUGGING_WALKTHROUGH.md)
  - [`reports/VIDEO_DEMO_SCRIPT.md`](reports/VIDEO_DEMO_SCRIPT.md)
  - [`reports/FINAL_SUBMISSION_CHECKLIST.md`](reports/FINAL_SUBMISSION_CHECKLIST.md)
  - [`reports/changes.diff`](reports/changes.diff)

---

## Setup & Run Instructions (Windows)

### Prerequisites
- Python 3.10+
- Node.js 18+ and npm
- MySQL 8.0+ (running locally on `127.0.0.1:3306`)

### 1. MySQL Database Initialization
Start your MySQL service and run `backend/schema.sql`:
```bat
"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -u root -p < backend\schema.sql
```

### 2. Backend Setup & Startup
Create `backend/.env` from `backend/.env.example` and set your `MYSQL_PASSWORD`:
```bat
copy backend\.env.example backend\.env
```
Create a virtual environment, install dependencies, and start the Flask API (port `5001`):
```bat
python -m venv backend\venv
backend\venv\Scripts\pip install -r backend\requirements.txt
backend\venv\Scripts\python backend\app.py
```

### 3. Frontend Setup & Startup
Install dependencies and start the Vite dev server (port `5173`, proxying `/api` to `http://127.0.0.1:5001`):
```bat
cd frontend
npm install
npm run dev
```

### 4. Running Automated Tests & Production Build
- **Backend tests (`pytest`, 31 tests using isolated in-memory SQLite with FK enforcement)**:
  ```bat
  backend\venv\Scripts\pip install pytest
  backend\venv\Scripts\pytest backend\tests\test_app.py -v
  ```
- **Frontend tests (`vitest`, 6 tests) & production build**:
  ```bat
  cd frontend
  npm test
  npm run build
  ```

---

## Assignment Submission Guidelines

1. Find **at least 5 issues** in the code base (Frontend and/or Backend) — **9 fixed & verified**.
2. Record a video sharing your screen and turning on your video to explain how you solved the assignment.
3. Submit the form: https://forms.gle/AK9U6VjnuDFRS7R36
