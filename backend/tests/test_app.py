import os
import sqlite3
import sys
from datetime import datetime, timezone

import pytest
from sqlalchemy import event
from sqlalchemy.engine import Engine

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
os.environ["SQLALCHEMY_DATABASE_URI"] = "sqlite:///:memory:"

from app import create_app  # noqa: E402
from models import db  # noqa: E402


@event.listens_for(Engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record):
    if isinstance(dbapi_connection, sqlite3.Connection):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


@pytest.fixture()
def client():
    app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
        }
    )
    with app.app_context():
        db.create_all()
        yield app.test_client()
        db.session.remove()
        db.drop_all()


def _create_category(client, name="Food"):
    return client.post("/api/categories", json={"name": name})


def _create_expense(client, category_id, amount="12.50", expense_date="2026-11-15", description="Lunch"):
    return client.post(
        "/api/expenses",
        json={
            "category_id": category_id,
            "amount": amount,
            "expense_date": expense_date,
            "description": description,
        },
    )


def test_create_and_list_category(client):
    res = _create_category(client, "Groceries")
    assert res.status_code == 201
    data = res.get_json()
    assert data["name"] == "Groceries"
    assert isinstance(data["id"], int)

    listed = client.get("/api/categories")
    assert listed.status_code == 200
    assert [c["name"] for c in listed.get_json()] == ["Groceries"]


def test_duplicate_and_invalid_category(client):
    assert _create_category(client, "Travel").status_code == 201
    dup = _create_category(client, "Travel")
    assert dup.status_code == 409
    assert dup.get_json()["error"] == "exists"

    empty = _create_category(client, "   ")
    assert empty.status_code == 400


def test_create_expense_valid(client):
    cid = _create_category(client, "Food").get_json()["id"]
    res = _create_expense(client, cid, amount="25.5", expense_date="2026-11-10", description="Dinner")
    assert res.status_code == 201
    body = res.get_json()
    assert body["category_id"] == cid
    assert body["amount"] == "25.50"
    assert body["expense_date"] == "2026-11-10"
    assert body["description"] == "Dinner"


@pytest.mark.parametrize("bad_amount", ["-10", "0", 0, -5.5, "abc", "NaN", "Infinity", "", None, True])
def test_create_expense_invalid_amount(client, bad_amount):
    cid = _create_category(client, "Food").get_json()["id"]
    res = _create_expense(client, cid, amount=bad_amount)
    assert res.status_code == 400


@pytest.mark.parametrize("bad_date", ["2026-02-30", "2026-13-01", "not-a-date", "2026/11/01", "2026-11-01T12:00:00", "", None])
def test_create_expense_invalid_date(client, bad_date):
    cid = _create_category(client, "Food").get_json()["id"]
    res = _create_expense(client, cid, expense_date=bad_date)
    assert res.status_code == 400


@pytest.mark.parametrize("bad_cid", [9999, 0, -1, "abc", True, None])
def test_create_expense_invalid_category(client, bad_cid):
    res = _create_expense(client, bad_cid)
    assert res.status_code == 400


def test_expense_pagination(client):
    cid = _create_category(client, "Food").get_json()["id"]
    for i in range(1, 13):
        res = _create_expense(
            client,
            cid,
            amount=f"{i}.00",
            expense_date=f"2026-11-{i:02d}",
            description=f"item-{i}",
        )
        assert res.status_code == 201

    p1 = client.get("/api/expenses?page=1&per_page=10")
    assert p1.status_code == 200
    d1 = p1.get_json()
    assert d1["total"] == 12
    assert d1["page"] == 1
    assert d1["per_page"] == 10
    assert len(d1["items"]) == 10
    # Ordered newest first: item-12 down to item-3
    assert d1["items"][0]["description"] == "item-12"
    assert d1["items"][-1]["description"] == "item-3"

    p2 = client.get("/api/expenses?page=2&per_page=10")
    assert p2.status_code == 200
    d2 = p2.get_json()
    assert len(d2["items"]) == 2
    assert [x["description"] for x in d2["items"]] == ["item-2", "item-1"]

    assert client.get("/api/expenses?page=0").status_code == 400
    assert client.get("/api/expenses?page=-1").status_code == 400
    assert client.get("/api/expenses?page=abc").status_code == 400
    assert client.get("/api/expenses?per_page=0").status_code == 400


def test_soft_delete_and_exclusion(client):
    cid = _create_category(client, "Food").get_json()["id"]
    now = datetime.now(timezone.utc).date()
    d_str = f"{now.year}-{now.month:02d}-05"
    e1 = _create_expense(client, cid, amount="10.00", expense_date=d_str, description="keep").get_json()["id"]
    e2 = _create_expense(client, cid, amount="20.00", expense_date=d_str, description="remove").get_json()["id"]

    del_res = client.delete(f"/api/expenses/{e2}")
    assert del_res.status_code == 200
    assert del_res.get_json() == {"ok": True}

    # Deleting again or non-existent returns 404
    assert client.delete(f"/api/expenses/{e2}").status_code == 404
    assert client.delete("/api/expenses/99999").status_code == 404

    listed = client.get("/api/expenses?page=1&per_page=10").get_json()
    assert listed["total"] == 1
    assert [x["id"] for x in listed["items"]] == [e1]

    rep = client.get(f"/api/reports/monthly?year={now.year}&month={now.month}").get_json()
    assert rep["by_category"] == [{"category_name": "Food", "total": 10.0}]

    trend = client.get("/api/reports/monthly-trend").get_json()
    current_month_key = f"{now.year}-{now.month:02d}"
    matching = [m for m in trend["monthly_series"] if m["month"] == current_month_key]
    assert len(matching) == 1
    assert matching[0]["total"] == 10.0


def test_category_deletion_with_existing_expenses(client):
    cid_used = _create_category(client, "Utilities").get_json()["id"]
    cid_unused = _create_category(client, "Unused").get_json()["id"]

    _create_expense(client, cid_used, amount="50.00", expense_date="2026-11-01")

    res_conflict = client.delete(f"/api/categories/{cid_used}")
    assert res_conflict.status_code == 409

    # Expense remains intact
    listed = client.get("/api/expenses").get_json()
    assert listed["total"] == 1
    assert listed["items"][0]["category_name"] == "Utilities"

    # Unused category can be deleted cleanly
    res_ok = client.delete(f"/api/categories/{cid_unused}")
    assert res_ok.status_code == 200
    assert client.delete(f"/api/categories/{cid_unused}").status_code == 404


def test_monthly_report_boundaries_and_validation(client):
    cid1 = _create_category(client, "Food").get_json()["id"]
    cid2 = _create_category(client, "Rent").get_json()["id"]

    # Boundary dates for Feb 2024 (leap year)
    _create_expense(client, cid1, amount="15.25", expense_date="2024-02-01")
    _create_expense(client, cid1, amount="4.75", expense_date="2024-02-29")
    _create_expense(client, cid2, amount="1000.00", expense_date="2024-02-15")
    # Outside month
    _create_expense(client, cid1, amount="99.00", expense_date="2024-03-01")

    res = client.get("/api/reports/monthly?year=2024&month=2")
    assert res.status_code == 200
    data = res.get_json()
    assert data["year"] == 2024
    assert data["month"] == 2
    by_name = {row["name"]: row["amt"] for row in data["category_totals_for_chart"]}
    assert by_name == {"Food": 20.0, "Rent": 1000.0}

    assert client.get("/api/reports/monthly?year=2024&month=0").status_code == 400
    assert client.get("/api/reports/monthly?year=2024&month=13").status_code == 400
    assert client.get("/api/reports/monthly?year=2024&month=abc").status_code == 400
    assert client.get("/api/reports/monthly?year=0&month=5").status_code == 400
    assert client.get("/api/reports/monthly?year=abc&month=5").status_code == 400


def test_monthly_trend_structure(client):
    res = client.get("/api/reports/monthly-trend")
    assert res.status_code == 200
    data = res.get_json()
    assert "monthly_series" in data
    assert len(data["monthly_series"]) == 6
    for row in data["monthly_series"]:
        assert "month" in row and "total" in row
        assert isinstance(row["total"], (int, float))
