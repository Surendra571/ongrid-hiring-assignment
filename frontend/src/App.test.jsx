import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import App from "./App";
import { calculatePageTotal, calculateTotalPages } from "./utils";

// Mock recharts ResponsiveContainer so charts render deterministically in jsdom
vi.mock("recharts", async () => {
  const actual = await vi.importActual("recharts");
  return {
    ...actual,
    ResponsiveContainer: ({ children }) => (
      <div data-testid="responsive-container" style={{ width: 600, height: 280 }}>
        {React.cloneElement(children, { width: 600, height: 280 })}
      </div>
    ),
  };
});

function mockJsonResponse(data, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(data),
  });
}

describe("Pure calculation helpers", () => {
  it("sums string amounts numerically instead of concatenating", () => {
    expect(
      calculatePageTotal([
        { amount: "12.50" },
        { amount: "5.25" },
        { amount: "2.25" },
      ])
    ).toBeCloseTo(20.0, 2);
    expect(calculatePageTotal([])).toBe(0);
    expect(calculatePageTotal([{ amount: "invalid" }, { amount: "10.00" }])).toBe(10);
  });

  it("computes total pages with Math.ceil for non-divisible totals", () => {
    expect(calculateTotalPages(0, 10)).toBe(1);
    expect(calculateTotalPages(10, 10)).toBe(1);
    expect(calculateTotalPages(11, 10)).toBe(2);
    expect(calculateTotalPages(25, 10)).toBe(3);
  });
});

describe("App component flows", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders empty states when backend returns no data", async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url.includes("/categories")) return mockJsonResponse([]);
      if (url.includes("/expenses"))
        return mockJsonResponse({ items: [], page: 1, per_page: 10, total: 0 });
      if (url.includes("/reports/monthly-trend"))
        return mockJsonResponse({ monthly_series: [] });
      if (url.includes("/reports/monthly"))
        return mockJsonResponse({ category_totals_for_chart: [] });
      return mockJsonResponse({});
    });

    render(<App />);

    expect(await screen.findByText("No categories yet.")).toBeInTheDocument();
    expect(await screen.findByText("No expenses recorded yet.")).toBeInTheDocument();
    expect(await screen.findByText("No expenses for this month.")).toBeInTheDocument();
    expect(await screen.findByText("No trend data available.")).toBeInTheDocument();
    expect(screen.getByText("0.00")).toBeInTheDocument();
    expect(screen.getByText(/Page 1 \/ 1 \(total 0\)/)).toBeInTheDocument();
  });

  it("displays readable error messages when API requests fail", async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url.includes("/categories")) return mockJsonResponse([]);
      if (url.includes("/expenses"))
        return mockJsonResponse({ error: "Database unavailable" }, false, 500);
      if (url.includes("/reports/monthly-trend"))
        return mockJsonResponse({ error: "Trend failed" }, false, 500);
      if (url.includes("/reports/monthly"))
        return mockJsonResponse({ error: "Invalid month" }, false, 400);
      return mockJsonResponse({});
    });

    render(<App />);

    expect(await screen.findByText("Database unavailable")).toBeInTheDocument();
    expect(await screen.findByText("Trend failed")).toBeInTheDocument();
    expect(await screen.findByText("Invalid month")).toBeInTheDocument();
  });

  it("renders category chart, monthly trend chart, numeric page total, and ceil pagination", async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url.includes("/categories"))
        return mockJsonResponse([{ id: 1, name: "Food" }]);
      if (url.includes("/expenses"))
        return mockJsonResponse({
          items: [
            {
              id: 1,
              category_id: 1,
              category_name: "Food",
              amount: "12.50",
              description: "Lunch",
              expense_date: "2026-11-01",
            },
            {
              id: 2,
              category_id: 1,
              category_name: "Food",
              amount: "7.50",
              description: "Coffee",
              expense_date: "2026-11-02",
            },
          ],
          page: 1,
          per_page: 10,
          total: 11,
        });
      if (url.includes("/reports/monthly-trend"))
        return mockJsonResponse({
          monthly_series: [
            { month: "2026-10", total: 50 },
            { month: "2026-11", total: 20 },
          ],
        });
      if (url.includes("/reports/monthly"))
        return mockJsonResponse({
          category_totals_for_chart: [{ name: "Food", amt: 20 }],
        });
      return mockJsonResponse({});
    });

    render(<App />);

    expect(await screen.findByText("20.00")).toBeInTheDocument();
    expect(screen.getByText(/Page 1 \/ 2 \(total 11\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).not.toBeDisabled();
    expect(screen.getAllByTestId("responsive-container")).toHaveLength(2);
  });

  it("supports adding and deleting an expense", async () => {
    let expensesList = [];
    globalThis.fetch = vi.fn((url, options) => {
      if (url.includes("/categories") && (!options || options.method !== "POST")) {
        return mockJsonResponse([{ id: 1, name: "Food" }]);
      }
      if (url.includes("/expenses") && options?.method === "POST") {
        expensesList = [
          {
            id: 10,
            category_id: 1,
            category_name: "Food",
            amount: "15.00",
            description: "Snacks",
            expense_date: "2026-11-15",
          },
        ];
        return mockJsonResponse(expensesList[0], true, 201);
      }
      if (url.includes("/expenses/10") && options?.method === "DELETE") {
        expensesList = [];
        return mockJsonResponse({ ok: true });
      }
      if (url.includes("/expenses")) {
        return mockJsonResponse({
          items: expensesList,
          page: 1,
          per_page: 10,
          total: expensesList.length,
        });
      }
      if (url.includes("/reports/monthly-trend")) {
        return mockJsonResponse({
          monthly_series: [{ month: "2026-11", total: expensesList.length ? 15 : 0 }],
        });
      }
      if (url.includes("/reports/monthly")) {
        return mockJsonResponse({
          category_totals_for_chart: expensesList.length ? [{ name: "Food", amt: 15 }] : [],
        });
      }
      return mockJsonResponse({});
    });

    render(<App />);

    await screen.findByText("No expenses recorded yet.");

    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "15.00" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-11-15" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Snacks" } });

    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));

    expect(await screen.findByText("Snacks")).toBeInTheDocument();
    expect(screen.getAllByText("15.00")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(screen.getByText("No expenses recorded yet.")).toBeInTheDocument();
    });
  });
});
