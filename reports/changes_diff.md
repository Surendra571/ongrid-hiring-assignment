diff --git a/README.md b/README.md
index c7bf76c..6ed243c 100644
--- a/README.md
+++ b/README.md
@@ -15,9 +15,54 @@
 
 Flask API + React (Vite). MySQL for data.
 
-Setup details are intentionally minimal — get the backend and frontend running, fix what breaks, and wire the app end-to-end.
-
 - **backend/** — Flask application  
 - **frontend/** — React application  
+- **reports/** — Audit, bug-fix, test, walkthrough, and video demo documentation  
+
+---
+
+## Setup & Run Instructions (Windows PowerShell)
+
+### Prerequisites
+- Python 3.10+
+- Node.js 18+ and npm
+- MySQL 8.0+ (running locally on `127.0.0.1:3306`)
+
+### 1. MySQL Database Initialization
+Start your MySQL service and run [`backend/schema.sql`](backend/schema.sql) to create the `expense_tracker` database and tables:
+```powershell
+mysql -u root -p < backend\schema.sql
+```
+
+### 2. Backend Setup & Startup
+Create `backend/.env` from [`backend/.env.example`](backend/.env.example) and set your MySQL credentials:
+```powershell
+Copy-Item backend\.env.example backend\.env
+```
+Create a virtual environment, install dependencies, and start the Flask API (port `5001`):
+```powershell
+python -m venv backend\venv
+backend\venv\Scripts\pip install -r backend\requirements.txt
+backend\venv\Scripts\python backend\app.py
+```
+
+### 3. Frontend Setup & Startup
+Install dependencies and start the Vite dev server (port `5173`, proxying `/api` to `http://127.0.0.1:5001`):
+```powershell
+Set-Location frontend
+npm install
+npm run dev
+```
 
-Setup the database and environment variables to connect.
\ No newline at end of file
+### 4. Running Automated Tests & Build
+- **Backend tests (`pytest`, uses isolated in-memory SQLite with FK enforcement)**:
+  ```powershell
+  backend\venv\Scripts\pip install pytest
+  backend\venv\Scripts\pytest backend\tests\test_app.py -v
+  ```
+- **Frontend tests (`vitest`) & production build**:
+  ```powershell
+  Set-Location frontend
+  npm test
+  npm run build
+  ```
diff --git a/backend/app.py b/backend/app.py
index 0637e9e..e599e25 100644
--- a/backend/app.py
+++ b/backend/app.py
@@ -1,8 +1,9 @@
 """
 Expense Tracker API — Flask + MySQL.
 """
-from datetime import datetime, date
 from calendar import monthrange
+from datetime import datetime, date, timezone
+from decimal import Decimal, InvalidOperation
 
 from flask import Flask, jsonify, request
 from flask_cors import CORS
@@ -11,9 +12,74 @@ from config import Config
 from models import db, Category, Expense
 
 
-def create_app():
+def _get_json_dict():
+    """Parse JSON request body and ensure it is a JSON object."""
+    data = request.get_json(silent=True)
+    if data is None:
+        return {}, None
+    if not isinstance(data, dict):
+        return None, "JSON object body required"
+    return data, None
+
+
+def _parse_int_param(raw_value, field_name, min_val=None, max_val=None):
+    """Parse an integer value and enforce optional inclusive bounds."""
+    if isinstance(raw_value, bool):
+        return None, f"{field_name} must be an integer"
+    try:
+        if isinstance(raw_value, str):
+            raw_value = raw_value.strip()
+            if not raw_value:
+                return None, f"{field_name} must be an integer"
+        elif isinstance(raw_value, float) and not raw_value.is_integer():
+            return None, f"{field_name} must be an integer"
+        val = int(raw_value)
+    except (ValueError, TypeError):
+        return None, f"{field_name} must be an integer"
+
+    if min_val is not None and val < min_val:
+        return None, f"{field_name} must be >= {min_val}"
+    if max_val is not None and val > max_val:
+        return None, f"{field_name} must be <= {max_val}"
+    return val, None
+
+
+def _parse_positive_amount(raw_value):
+    """Validate and normalize a positive, finite monetary amount."""
+    if raw_value is None or isinstance(raw_value, bool):
+        return None, "amount must be a positive number"
+    text = str(raw_value).strip()
+    if not text:
+        return None, "amount must be a positive number"
+    try:
+        dec = Decimal(text)
+    except InvalidOperation:
+        return None, "amount must be a valid number"
+    if not dec.is_finite():
+        return None, "amount must be a finite number"
+    if dec <= 0:
+        return None, "amount must be greater than 0"
+    return f"{dec:.2f}", None
+
+
+def _parse_iso_date(raw_value):
+    """Validate a strict YYYY-MM-DD date string."""
+    if not isinstance(raw_value, str):
+        return None, "expense_date must be a YYYY-MM-DD string"
+    text = raw_value.strip()
+    if len(text) != 10:
+        return None, "expense_date must be in YYYY-MM-DD format"
+    try:
+        return datetime.strptime(text, "%Y-%m-%d").date(), None
+    except ValueError:
+        return None, "expense_date is not a valid calendar date"
+
+
+def create_app(config_override=None):
     app = Flask(__name__)
     app.config.from_object(Config)
+    if config_override:
+        app.config.update(config_override)
     db.init_app(app)
     CORS(app)
 
@@ -27,10 +93,17 @@ def create_app():
 
     @app.route("/api/categories", methods=["POST"])
     def create_category():
-        data = request.get_json() or {}
-        name = (data.get("name") or "").strip()
+        data, err = _get_json_dict()
+        if err:
+            return jsonify({"error": err}), 400
+        raw_name = data.get("name")
+        if raw_name is not None and not isinstance(raw_name, str):
+            return jsonify({"error": "name must be a string"}), 400
+        name = (raw_name or "").strip()
         if not name:
             return jsonify({"error": "name required"}), 400
+        if len(name) > 128:
+            return jsonify({"error": "name must be at most 128 characters"}), 400
         if Category.query.filter_by(name=name).first():
             return jsonify({"error": "exists"}), 409
         c = Category(name=name)
@@ -40,22 +113,38 @@ def create_app():
 
     @app.route("/api/categories/<int:cid>", methods=["DELETE"])
     def delete_category(cid):
-        c = Category.query.get(cid)
+        c = db.session.get(Category, cid)
         if not c:
             return jsonify({"error": "not found"}), 404
-        Expense.query.filter_by(category_id=cid).update({"is_deleted": 1})
+        if Expense.query.filter_by(category_id=cid).first():
+            return jsonify({"error": "Cannot delete category with existing expenses"}), 409
         db.session.delete(c)
         db.session.commit()
         return jsonify({"ok": True})
 
     @app.route("/api/expenses", methods=["GET"])
     def list_expenses():
-        page = int(request.args.get("page", 1))
-        per_page = min(int(request.args.get("per_page", 10)), 50)
-        offset = page * per_page
-        q = Expense.query
-        rows = q.order_by(Expense.expense_date.desc(), Expense.id.desc()).offset(offset).limit(per_page).all()
-        total = Expense.query.count()
+        raw_page = request.args.get("page", "1")
+        raw_per_page = request.args.get("per_page", "10")
+
+        page, err = _parse_int_param(raw_page, "page", min_val=1)
+        if err:
+            return jsonify({"error": err}), 400
+
+        per_page, err = _parse_int_param(raw_per_page, "per_page", min_val=1)
+        if err:
+            return jsonify({"error": err}), 400
+        per_page = min(per_page, 50)
+
+        offset = (page - 1) * per_page
+        q = Expense.query.filter(Expense.is_deleted == 0)
+        total = q.count()
+        rows = (
+            q.order_by(Expense.expense_date.desc(), Expense.id.desc())
+            .offset(offset)
+            .limit(per_page)
+            .all()
+        )
         return jsonify(
             {
                 "items": [
@@ -77,20 +166,39 @@ def create_app():
 
     @app.route("/api/expenses", methods=["POST"])
     def create_expense():
-        data = request.get_json() or {}
-        category_id = data.get("category_id")
-        amount = data.get("amount")
-        description = data.get("description") or ""
-        expense_date = data.get("expense_date")
-        if category_id is None or amount is None or not expense_date:
+        data, err = _get_json_dict()
+        if err:
+            return jsonify({"error": err}), 400
+        raw_category_id = data.get("category_id")
+        raw_amount = data.get("amount")
+        raw_description = data.get("description")
+        raw_date = data.get("expense_date")
+
+        if raw_category_id is None or raw_amount is None or not raw_date:
             return jsonify({"error": "category_id, amount, expense_date required"}), 400
-        if not Category.query.get(int(category_id)):
+
+        category_id, err = _parse_int_param(raw_category_id, "category_id", min_val=1)
+        if err:
+            return jsonify({"error": err}), 400
+
+        if not db.session.get(Category, category_id):
             return jsonify({"error": "invalid category"}), 400
+
+        amount_str, err = _parse_positive_amount(raw_amount)
+        if err:
+            return jsonify({"error": err}), 400
+
+        parsed_date, err = _parse_iso_date(raw_date)
+        if err:
+            return jsonify({"error": err}), 400
+
+        description = "" if raw_description is None else str(raw_description)[:512]
+
         e = Expense(
-            category_id=int(category_id),
-            amount=str(amount),
-            description=str(description)[:512],
-            expense_date=datetime.strptime(expense_date[:10], "%Y-%m-%d").date(),
+            category_id=category_id,
+            amount=amount_str,
+            description=description,
+            expense_date=parsed_date,
         )
         db.session.add(e)
         db.session.commit()
@@ -109,8 +217,8 @@ def create_app():
 
     @app.route("/api/expenses/<int:eid>", methods=["DELETE"])
     def delete_expense(eid):
-        e = Expense.query.get(eid)
-        if not e:
+        e = db.session.get(Expense, eid)
+        if not e or e.is_deleted == 1:
             return jsonify({"error": "not found"}), 404
         e.is_deleted = 1
         db.session.commit()
@@ -118,13 +226,24 @@ def create_app():
 
     @app.route("/api/reports/monthly", methods=["GET"])
     def report_monthly():
-        year = request.args.get("year", type=int)
-        month = request.args.get("month", type=int)
-        today = datetime.utcnow().date()
-        if year is None:
+        today = datetime.now(timezone.utc).date()
+        raw_year = request.args.get("year")
+        raw_month = request.args.get("month")
+
+        if raw_year is None or raw_year == "":
             year = today.year
-        if month is None:
+        else:
+            year, err = _parse_int_param(raw_year, "year", min_val=1, max_val=9999)
+            if err:
+                return jsonify({"error": err}), 400
+
+        if raw_month is None or raw_month == "":
             month = today.month
+        else:
+            month, err = _parse_int_param(raw_month, "month", min_val=1, max_val=12)
+            if err:
+                return jsonify({"error": err}), 400
+
         start = date(year, month, 1)
         last_day = monthrange(year, month)[1]
         end = date(year, month, last_day)
@@ -137,10 +256,14 @@ def create_app():
         for e in active:
             key = e.category_id
             if key not in by_cat:
-                by_cat[key] = {"category_id": key, "category_name": e.category.name if e.category else "", "total": 0.0}
+                by_cat[key] = {
+                    "category_id": key,
+                    "category_name": e.category.name if e.category else "",
+                    "total": 0.0,
+                }
             by_cat[key]["total"] += float(e.amount)
         series = [
-            {"category_name": v["category_name"], "total": v["total"]}
+            {"category_name": v["category_name"], "total": round(v["total"], 2)}
             for v in by_cat.values()
         ]
         return jsonify(
@@ -148,13 +271,15 @@ def create_app():
                 "year": year,
                 "month": month,
                 "by_category": series,
-                "category_totals_for_chart": [{"name": x["category_name"], "amt": x["total"]} for x in series],
+                "category_totals_for_chart": [
+                    {"name": x["category_name"], "amt": x["total"]} for x in series
+                ],
             }
         )
 
     @app.route("/api/reports/monthly-trend", methods=["GET"])
     def report_monthly_trend():
-        now = datetime.utcnow().date()
+        now = datetime.now(timezone.utc).date()
         buckets = []
         for i in range(5, -1, -1):
             total_months = now.year * 12 + now.month - 1 - i
@@ -168,8 +293,8 @@ def create_app():
                 Expense.is_deleted == 0,
             ).all()
             s = sum(float(x.amount) for x in rows)
-            buckets.append({"period": f"{y}-{m:02d}", "spend": s})
-        return jsonify({"trend_rows": buckets})
+            buckets.append({"month": f"{y}-{m:02d}", "total": round(s, 2)})
+        return jsonify({"monthly_series": buckets})
 
     return app
 
diff --git a/backend/config.py b/backend/config.py
index a901c52..1c3e7c4 100644
--- a/backend/config.py
+++ b/backend/config.py
@@ -6,7 +6,7 @@ load_dotenv()
 
 class Config:
     SECRET_KEY = os.getenv("SECRET_KEY", "dev")
-    SQLALCHEMY_DATABASE_URI = (
+    SQLALCHEMY_DATABASE_URI = os.getenv("SQLALCHEMY_DATABASE_URI") or (
         f"mysql+pymysql://{os.getenv('MYSQL_USER', 'root')}:"
         f"{os.getenv('MYSQL_PASSWORD', '')}@"
         f"{os.getenv('MYSQL_HOST', '127.0.0.1')}:"
diff --git a/frontend/package.json b/frontend/package.json
index 0ff51bb..a1cbc97 100644
--- a/frontend/package.json
+++ b/frontend/package.json
@@ -6,7 +6,8 @@
   "scripts": {
     "dev": "vite",
     "build": "vite build",
-    "preview": "vite preview"
+    "preview": "vite preview",
+    "test": "vitest run"
   },
   "dependencies": {
     "react": "^18.2.0",
@@ -14,7 +15,11 @@
     "recharts": "^2.10.3"
   },
   "devDependencies": {
+    "@testing-library/jest-dom": "^6.9.1",
+    "@testing-library/react": "^16.3.3",
     "@vitejs/plugin-react": "^4.2.1",
-    "vite": "^5.0.10"
+    "jsdom": "^25.0.1",
+    "vite": "^5.0.10",
+    "vitest": "^2.1.9"
   }
 }
diff --git a/frontend/src/App.jsx b/frontend/src/App.jsx
index d133364..68a5209 100644
--- a/frontend/src/App.jsx
+++ b/frontend/src/App.jsx
@@ -8,6 +8,7 @@ import {
   ResponsiveContainer,
   CartesianGrid,
 } from "recharts";
+import { apiFetch, calculatePageTotal, calculateTotalPages } from "./utils";
 
 const API = "/api";
 
@@ -20,6 +21,11 @@ function App() {
   const [monthlyByCat, setMonthlyByCat] = useState([]);
   const [trendData, setTrendData] = useState([]);
   const [chartError, setChartError] = useState(null);
+  const [reportError, setReportError] = useState(null);
+  const [expenseError, setExpenseError] = useState(null);
+  const [loadingExpenses, setLoadingExpenses] = useState(false);
+  const [loadingReport, setLoadingReport] = useState(false);
+  const [loadingTrend, setLoadingTrend] = useState(false);
   const [year, setYear] = useState(new Date().getFullYear());
   const [month, setMonth] = useState(new Date().getMonth() + 1);
   const [form, setForm] = useState({
@@ -32,40 +38,68 @@ function App() {
   const [msg, setMsg] = useState("");
 
   const loadCategories = useCallback(async () => {
-    const r = await fetch(`${API}/categories`);
-    const data = await r.json();
-    setCategories(Array.isArray(data) ? data : []);
+    try {
+      const data = await apiFetch(`${API}/categories`);
+      setCategories(Array.isArray(data) ? data : []);
+    } catch (e) {
+      setMsg(String(e.message || e));
+    }
   }, []);
 
   const loadExpenses = useCallback(async () => {
-    const r = await fetch(
-      `${API}/expenses?page=${page}&per_page=${perPage}`
-    );
-    const data = await r.json();
-    setExpenses(data.items || []);
-    setTotal(data.total || 0);
+    setLoadingExpenses(true);
+    setExpenseError(null);
+    try {
+      const data = await apiFetch(
+        `${API}/expenses?page=${page}&per_page=${perPage}`
+      );
+      setExpenses(Array.isArray(data?.items) ? data.items : []);
+      setTotal(typeof data?.total === "number" ? data.total : 0);
+    } catch (e) {
+      setExpenseError(String(e.message || e));
+      setExpenses([]);
+    } finally {
+      setLoadingExpenses(false);
+    }
   }, [page, perPage]);
 
   const loadMonthlyReport = useCallback(async () => {
-    const r = await fetch(
-      `${API}/reports/monthly?year=${year}&month=${month}`
-    );
-    const data = await r.json();
-    setMonthlyByCat(data.category_totals_for_chart || []);
+    setLoadingReport(true);
+    setReportError(null);
+    try {
+      const data = await apiFetch(
+        `${API}/reports/monthly?year=${year}&month=${month}`
+      );
+      setMonthlyByCat(
+        Array.isArray(data?.category_totals_for_chart)
+          ? data.category_totals_for_chart
+          : []
+      );
+    } catch (e) {
+      setReportError(String(e.message || e));
+      setMonthlyByCat([]);
+    } finally {
+      setLoadingReport(false);
+    }
   }, [year, month]);
 
   const loadTrend = useCallback(async () => {
+    setLoadingTrend(true);
     setChartError(null);
     try {
-      const r = await fetch(`${API}/reports/monthly-trend`);
-      const data = await r.json();
-      const series = data.monthly_series.map((row) => ({
-        month: row.month,
-        total: row.total,
-      }));
-      setTrendData(series);
+      const data = await apiFetch(`${API}/reports/monthly-trend`);
+      const rows = Array.isArray(data?.monthly_series) ? data.monthly_series : [];
+      setTrendData(
+        rows.map((row) => ({
+          month: row.month,
+          total: Number(row.total) || 0,
+        }))
+      );
     } catch (e) {
       setChartError(String(e.message || e));
+      setTrendData([]);
+    } finally {
+      setLoadingTrend(false);
     }
   }, []);
 
@@ -85,56 +119,72 @@ function App() {
   const addCategory = async (e) => {
     e.preventDefault();
     setMsg("");
-    const r = await fetch(`${API}/categories`, {
-      method: "POST",
-      headers: { "Content-Type": "application/json" },
-      body: JSON.stringify({ name: catName }),
-    });
-    if (r.ok) {
+    try {
+      await apiFetch(`${API}/categories`, {
+        method: "POST",
+        headers: { "Content-Type": "application/json" },
+        body: JSON.stringify({ name: catName }),
+      });
       setCatName("");
       loadCategories();
-    } else {
-      const j = await r.json().catch(() => ({}));
-      setMsg(j.error || "Failed");
+    } catch (err) {
+      setMsg(String(err.message || err));
     }
   };
 
   const addExpense = async (e) => {
     e.preventDefault();
     setMsg("");
+    if (!form.category_id) {
+      setMsg("Please select a category");
+      return;
+    }
+    const parsedAmount = Number(form.amount);
+    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
+      setMsg("Please enter a valid positive amount");
+      return;
+    }
     const dateStr =
       form.expense_date ||
       new Date().toISOString().slice(0, 10);
-    const r = await fetch(`${API}/expenses`, {
-      method: "POST",
-      headers: { "Content-Type": "application/json" },
-      body: JSON.stringify({
-        category_id: Number(form.category_id),
-        amount: form.amount,
-        description: form.description,
-        expense_date: dateStr,
-      }),
-    });
-    if (r.ok) {
+    try {
+      await apiFetch(`${API}/expenses`, {
+        method: "POST",
+        headers: { "Content-Type": "application/json" },
+        body: JSON.stringify({
+          category_id: Number(form.category_id),
+          amount: form.amount,
+          description: form.description,
+          expense_date: dateStr,
+        }),
+      });
       setForm((f) => ({ ...f, amount: "", description: "" }));
       loadExpenses();
       loadMonthlyReport();
       loadTrend();
-    } else {
-      const j = await r.json().catch(() => ({}));
-      setMsg(j.error || "Failed");
+    } catch (err) {
+      setMsg(String(err.message || err));
     }
   };
 
   const removeExpense = async (id) => {
-    await fetch(`${API}/expenses/${id}`, { method: "DELETE" });
-    loadExpenses();
-    loadMonthlyReport();
-    loadTrend();
+    setExpenseError(null);
+    try {
+      await apiFetch(`${API}/expenses/${id}`, { method: "DELETE" });
+      if (expenses.length === 1 && page > 1) {
+        setPage((p) => p - 1);
+      } else {
+        loadExpenses();
+      }
+      loadMonthlyReport();
+      loadTrend();
+    } catch (err) {
+      setExpenseError(String(err.message || err));
+    }
   };
 
-  const pageTotal = expenses.reduce((a, e) => a + e.amount, 0);
-  const totalPages = Math.max(1, Math.floor(total / perPage));
+  const pageTotal = calculatePageTotal(expenses);
+  const totalPages = calculateTotalPages(total, perPage);
 
   return (
     <>
@@ -144,8 +194,9 @@ function App() {
         <h2>Categories</h2>
         <form onSubmit={addCategory} className="row">
           <div>
-            <label>Name</label>
+            <label htmlFor="cat-name-input">Name</label>
             <input
+              id="cat-name-input"
               value={catName}
               onChange={(e) => setCatName(e.target.value)}
               placeholder="Food"
@@ -163,8 +214,9 @@ function App() {
         <form onSubmit={addExpense}>
           <div className="row">
             <div>
-              <label>Category</label>
+              <label htmlFor="expense-category">Category</label>
               <select
+                id="expense-category"
                 value={form.category_id}
                 onChange={(e) =>
                   setForm((f) => ({ ...f, category_id: e.target.value }))
@@ -179,8 +231,9 @@ function App() {
               </select>
             </div>
             <div>
-              <label>Amount</label>
+              <label htmlFor="expense-amount">Amount</label>
               <input
+                id="expense-amount"
                 type="text"
                 inputMode="decimal"
                 value={form.amount}
@@ -191,8 +244,9 @@ function App() {
               />
             </div>
             <div>
-              <label>Date</label>
+              <label htmlFor="expense-date">Date</label>
               <input
+                id="expense-date"
                 type="date"
                 value={form.expense_date}
                 onChange={(e) =>
@@ -203,8 +257,9 @@ function App() {
           </div>
           <div className="row">
             <div style={{ flex: 1, maxWidth: "100%" }}>
-              <label>Description</label>
+              <label htmlFor="expense-description">Description</label>
               <input
+                id="expense-description"
                 style={{ maxWidth: "100%" }}
                 value={form.description}
                 onChange={(e) =>
@@ -216,23 +271,25 @@ function App() {
             <button type="submit">Add expense</button>
           </div>
         </form>
-        {msg && <div className="error">{msg}</div>}
+        {msg && <div className="error" role="alert">{msg}</div>}
       </div>
 
       <div className="card">
         <h2>Reporting — {year}-{String(month).padStart(2, "0")}</h2>
         <div className="row">
           <div>
-            <label>Year</label>
+            <label htmlFor="report-year">Year</label>
             <input
+              id="report-year"
               type="number"
               value={year}
               onChange={(e) => setYear(Number(e.target.value))}
             />
           </div>
           <div>
-            <label>Month</label>
+            <label htmlFor="report-month">Month</label>
             <input
+              id="report-month"
               type="number"
               min={1}
               max={12}
@@ -242,27 +299,42 @@ function App() {
           </div>
         </div>
         <p className="muted">
-          Sum on this page (strings): <strong>{String(pageTotal)}</strong>
+          Sum on this page: <strong>{pageTotal.toFixed(2)}</strong>
         </p>
-        <div className="chart-wrap">
-          <ResponsiveContainer width="100%" height="100%">
-            <BarChart data={monthlyByCat} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
-              <CartesianGrid strokeDasharray="3 3" stroke="#38444d" />
-              <XAxis dataKey="name" stroke="#8b98a5" />
-              <YAxis stroke="#8b98a5" />
-              <Tooltip
-                contentStyle={{ background: "#1a1f26", border: "1px solid #38444d" }}
-              />
-              <Bar dataKey="value" fill="#1d9bf0" name="Total" />
-            </BarChart>
-          </ResponsiveContainer>
-        </div>
+        {reportError && <div className="error" role="alert">{reportError}</div>}
+        {!reportError && loadingReport && (
+          <p className="muted">Loading monthly report...</p>
+        )}
+        {!reportError && !loadingReport && monthlyByCat.length === 0 && (
+          <p className="muted">No expenses for this month.</p>
+        )}
+        {!reportError && !loadingReport && monthlyByCat.length > 0 && (
+          <div className="chart-wrap">
+            <ResponsiveContainer width="100%" height="100%">
+              <BarChart data={monthlyByCat} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
+                <CartesianGrid strokeDasharray="3 3" stroke="#38444d" />
+                <XAxis dataKey="name" stroke="#8b98a5" />
+                <YAxis stroke="#8b98a5" />
+                <Tooltip
+                  contentStyle={{ background: "#1a1f26", border: "1px solid #38444d" }}
+                />
+                <Bar dataKey="amt" fill="#1d9bf0" name="Total" />
+              </BarChart>
+            </ResponsiveContainer>
+          </div>
+        )}
       </div>
 
       <div className="card">
         <h2>Monthly trend (6 months)</h2>
-        {chartError && <div className="error">{chartError}</div>}
-        {!chartError && (
+        {chartError && <div className="error" role="alert">{chartError}</div>}
+        {!chartError && loadingTrend && (
+          <p className="muted">Loading monthly trend...</p>
+        )}
+        {!chartError && !loadingTrend && trendData.length === 0 && (
+          <p className="muted">No trend data available.</p>
+        )}
+        {!chartError && !loadingTrend && trendData.length > 0 && (
           <div className="chart-wrap">
             <ResponsiveContainer width="100%" height="100%">
               <BarChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
@@ -281,6 +353,8 @@ function App() {
 
       <div className="card">
         <h2>Expenses (paginated)</h2>
+        {expenseError && <div className="error" role="alert">{expenseError}</div>}
+        {loadingExpenses && <p className="muted">Loading expenses...</p>}
         <table>
           <thead>
             <tr>
@@ -292,23 +366,31 @@ function App() {
             </tr>
           </thead>
           <tbody>
-            {expenses.map((e) => (
-              <tr key={e.id}>
-                <td>{e.expense_date}</td>
-                <td>{e.category_name}</td>
-                <td>{e.amount}</td>
-                <td>{e.description}</td>
-                <td>
-                  <button
-                    type="button"
-                    className="danger"
-                    onClick={() => removeExpense(e.id)}
-                  >
-                    Delete
-                  </button>
+            {!loadingExpenses && expenses.length === 0 ? (
+              <tr>
+                <td colSpan={5} className="muted">
+                  No expenses recorded yet.
                 </td>
               </tr>
-            ))}
+            ) : (
+              expenses.map((e) => (
+                <tr key={e.id}>
+                  <td>{e.expense_date}</td>
+                  <td>{e.category_name}</td>
+                  <td>{e.amount}</td>
+                  <td>{e.description}</td>
+                  <td>
+                    <button
+                      type="button"
+                      className="danger"
+                      onClick={() => removeExpense(e.id)}
+                    >
+                      Delete
+                    </button>
+                  </td>
+                </tr>
+              ))
+            )}
           </tbody>
         </table>
         <div className="pager">
diff --git a/frontend/vite.config.js b/frontend/vite.config.js
index a22bd5a..cc7c1c8 100644
--- a/frontend/vite.config.js
+++ b/frontend/vite.config.js
@@ -3,6 +3,10 @@ import react from "@vitejs/plugin-react";
 
 export default defineConfig({
   plugins: [react()],
+  test: {
+    environment: "jsdom",
+    setupFiles: "./src/setupTests.js",
+  },
   server: {
     port: 5173,
     proxy: {
