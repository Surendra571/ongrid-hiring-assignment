import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { apiFetch, calculatePageTotal, calculateTotalPages } from "./utils";

const API = "/api";

function App() {
  const [categories, setCategories] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [page, setPage] = useState(1);
  const [perPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [monthlyByCat, setMonthlyByCat] = useState([]);
  const [trendData, setTrendData] = useState([]);
  const [chartError, setChartError] = useState(null);
  const [reportError, setReportError] = useState(null);
  const [expenseError, setExpenseError] = useState(null);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [loadingTrend, setLoadingTrend] = useState(false);
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [form, setForm] = useState({
    category_id: "",
    amount: "",
    description: "",
    expense_date: "",
  });
  const [catName, setCatName] = useState("");
  const [msg, setMsg] = useState("");

  const loadCategories = useCallback(async () => {
    try {
      const data = await apiFetch(`${API}/categories`);
      setCategories(Array.isArray(data) ? data : []);
    } catch (e) {
      setMsg(String(e.message || e));
    }
  }, []);

  const loadExpenses = useCallback(async () => {
    setLoadingExpenses(true);
    setExpenseError(null);
    try {
      const data = await apiFetch(
        `${API}/expenses?page=${page}&per_page=${perPage}`
      );
      setExpenses(Array.isArray(data?.items) ? data.items : []);
      setTotal(typeof data?.total === "number" ? data.total : 0);
    } catch (e) {
      setExpenseError(String(e.message || e));
      setExpenses([]);
    } finally {
      setLoadingExpenses(false);
    }
  }, [page, perPage]);

  const loadMonthlyReport = useCallback(async () => {
    setLoadingReport(true);
    setReportError(null);
    try {
      const data = await apiFetch(
        `${API}/reports/monthly?year=${year}&month=${month}`
      );
      setMonthlyByCat(
        Array.isArray(data?.category_totals_for_chart)
          ? data.category_totals_for_chart
          : []
      );
    } catch (e) {
      setReportError(String(e.message || e));
      setMonthlyByCat([]);
    } finally {
      setLoadingReport(false);
    }
  }, [year, month]);

  const loadTrend = useCallback(async () => {
    setLoadingTrend(true);
    setChartError(null);
    try {
      const data = await apiFetch(`${API}/reports/monthly-trend`);
      const rows = Array.isArray(data?.monthly_series) ? data.monthly_series : [];
      setTrendData(
        rows.map((row) => ({
          month: row.month,
          total: Number(row.total) || 0,
        }))
      );
    } catch (e) {
      setChartError(String(e.message || e));
      setTrendData([]);
    } finally {
      setLoadingTrend(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);
  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);
  useEffect(() => {
    loadMonthlyReport();
  }, [loadMonthlyReport]);
  useEffect(() => {
    loadTrend();
  }, [loadTrend]);

  const addCategory = async (e) => {
    e.preventDefault();
    setMsg("");
    try {
      await apiFetch(`${API}/categories`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: catName }),
      });
      setCatName("");
      loadCategories();
    } catch (err) {
      setMsg(String(err.message || err));
    }
  };

  const addExpense = async (e) => {
    e.preventDefault();
    setMsg("");
    if (!form.category_id) {
      setMsg("Please select a category");
      return;
    }
    const parsedAmount = Number(form.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setMsg("Please enter a valid positive amount");
      return;
    }
    const dateStr =
      form.expense_date ||
      new Date().toISOString().slice(0, 10);
    try {
      await apiFetch(`${API}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: Number(form.category_id),
          amount: form.amount,
          description: form.description,
          expense_date: dateStr,
        }),
      });
      setForm((f) => ({ ...f, amount: "", description: "" }));
      loadExpenses();
      loadMonthlyReport();
      loadTrend();
    } catch (err) {
      setMsg(String(err.message || err));
    }
  };

  const removeExpense = async (id) => {
    setExpenseError(null);
    try {
      await apiFetch(`${API}/expenses/${id}`, { method: "DELETE" });
      if (expenses.length === 1 && page > 1) {
        setPage((p) => p - 1);
      } else {
        loadExpenses();
      }
      loadMonthlyReport();
      loadTrend();
    } catch (err) {
      setExpenseError(String(err.message || err));
    }
  };

  const pageTotal = calculatePageTotal(expenses);
  const totalPages = calculateTotalPages(total, perPage);

  return (
    <>
      <h1>Personal expense tracker</h1>

      <div className="card">
        <h2>Categories</h2>
        <form onSubmit={addCategory} className="row">
          <div>
            <label htmlFor="cat-name-input">Name</label>
            <input
              id="cat-name-input"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Food"
            />
          </div>
          <button type="submit">Add category</button>
        </form>
        <p className="muted">
          {categories.map((c) => c.name).join(", ") || "No categories yet."}
        </p>
      </div>

      <div className="card">
        <h2>Add expense</h2>
        <form onSubmit={addExpense}>
          <div className="row">
            <div>
              <label htmlFor="expense-category">Category</label>
              <select
                id="expense-category"
                value={form.category_id}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category_id: e.target.value }))
                }
              >
                <option value="">—</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="expense-amount">Amount</label>
              <input
                id="expense-amount"
                type="text"
                inputMode="decimal"
                value={form.amount}
                onChange={(e) =>
                  setForm((f) => ({ ...f, amount: e.target.value }))
                }
                placeholder="12.50"
              />
            </div>
            <div>
              <label htmlFor="expense-date">Date</label>
              <input
                id="expense-date"
                type="date"
                value={form.expense_date}
                onChange={(e) =>
                  setForm((f) => ({ ...f, expense_date: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="row">
            <div style={{ flex: 1, maxWidth: "100%" }}>
              <label htmlFor="expense-description">Description</label>
              <input
                id="expense-description"
                style={{ maxWidth: "100%" }}
                value={form.description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, description: e.target.value }))
                }
                placeholder="Optional"
              />
            </div>
            <button type="submit">Add expense</button>
          </div>
        </form>
        {msg && <div className="error" role="alert">{msg}</div>}
      </div>

      <div className="card">
        <h2>Reporting — {year}-{String(month).padStart(2, "0")}</h2>
        <div className="row">
          <div>
            <label htmlFor="report-year">Year</label>
            <input
              id="report-year"
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            />
          </div>
          <div>
            <label htmlFor="report-month">Month</label>
            <input
              id="report-month"
              type="number"
              min={1}
              max={12}
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
            />
          </div>
        </div>
        <p className="muted">
          Sum on this page: <strong>{pageTotal.toFixed(2)}</strong>
        </p>
        {reportError && <div className="error" role="alert">{reportError}</div>}
        {!reportError && loadingReport && (
          <p className="muted">Loading monthly report...</p>
        )}
        {!reportError && !loadingReport && monthlyByCat.length === 0 && (
          <p className="muted">No expenses for this month.</p>
        )}
        {!reportError && !loadingReport && monthlyByCat.length > 0 && (
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyByCat} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#38444d" />
                <XAxis dataKey="name" stroke="#8b98a5" />
                <YAxis stroke="#8b98a5" />
                <Tooltip
                  contentStyle={{ background: "#1a1f26", border: "1px solid #38444d" }}
                />
                <Bar dataKey="amt" fill="#1d9bf0" name="Total" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Monthly trend (6 months)</h2>
        {chartError && <div className="error" role="alert">{chartError}</div>}
        {!chartError && loadingTrend && (
          <p className="muted">Loading monthly trend...</p>
        )}
        {!chartError && !loadingTrend && trendData.length === 0 && (
          <p className="muted">No trend data available.</p>
        )}
        {!chartError && !loadingTrend && trendData.length > 0 && (
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#38444d" />
                <XAxis dataKey="month" stroke="#8b98a5" />
                <YAxis stroke="#8b98a5" />
                <Tooltip
                  contentStyle={{ background: "#1a1f26", border: "1px solid #38444d" }}
                />
                <Bar dataKey="total" fill="#7856ff" name="Spend" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Expenses (paginated)</h2>
        {expenseError && <div className="error" role="alert">{expenseError}</div>}
        {loadingExpenses && <p className="muted">Loading expenses...</p>}
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Category</th>
              <th>Amount</th>
              <th>Note</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {!loadingExpenses && expenses.length === 0 ? (
              <tr>
                <td colSpan={5} className="muted">
                  No expenses recorded yet.
                </td>
              </tr>
            ) : (
              expenses.map((e) => (
                <tr key={e.id}>
                  <td>{e.expense_date}</td>
                  <td>{e.category_name}</td>
                  <td>{e.amount}</td>
                  <td>{e.description}</td>
                  <td>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => removeExpense(e.id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <div className="pager">
          <button
            type="button"
            className="ghost"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Prev
          </button>
          <span className="muted">
            Page {page} / {totalPages} (total {total})
          </span>
          <button
            type="button"
            className="ghost"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </>
  );
}

export default App;
