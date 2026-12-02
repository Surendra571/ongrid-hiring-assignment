"""
Expense Tracker API — Flask + MySQL.
"""
from calendar import monthrange
from datetime import datetime, date, timezone
from decimal import Decimal, InvalidOperation

from flask import Flask, jsonify, request
from flask_cors import CORS

from config import Config
from models import db, Category, Expense


def _get_json_dict():
    """Parse JSON request body and ensure it is a JSON object."""
    data = request.get_json(silent=True)
    if data is None:
        return {}, None
    if not isinstance(data, dict):
        return None, "JSON object body required"
    return data, None


def _parse_int_param(raw_value, field_name, min_val=None, max_val=None):
    """Parse an integer value and enforce optional inclusive bounds."""
    if isinstance(raw_value, bool):
        return None, f"{field_name} must be an integer"
    try:
        if isinstance(raw_value, str):
            raw_value = raw_value.strip()
            if not raw_value:
                return None, f"{field_name} must be an integer"
        elif isinstance(raw_value, float) and not raw_value.is_integer():
            return None, f"{field_name} must be an integer"
        val = int(raw_value)
    except (ValueError, TypeError):
        return None, f"{field_name} must be an integer"

    if min_val is not None and val < min_val:
        return None, f"{field_name} must be >= {min_val}"
    if max_val is not None and val > max_val:
        return None, f"{field_name} must be <= {max_val}"
    return val, None


def _parse_positive_amount(raw_value):
    """Validate and normalize a positive, finite monetary amount."""
    if raw_value is None or isinstance(raw_value, bool):
        return None, "amount must be a positive number"
    text = str(raw_value).strip()
    if not text:
        return None, "amount must be a positive number"
    try:
        dec = Decimal(text)
    except InvalidOperation:
        return None, "amount must be a valid number"
    if not dec.is_finite():
        return None, "amount must be a finite number"
    if dec <= 0:
        return None, "amount must be greater than 0"
    return f"{dec:.2f}", None


def _parse_iso_date(raw_value):
    """Validate a strict YYYY-MM-DD date string."""
    if not isinstance(raw_value, str):
        return None, "expense_date must be a YYYY-MM-DD string"
    text = raw_value.strip()
    if len(text) != 10:
        return None, "expense_date must be in YYYY-MM-DD format"
    try:
        return datetime.strptime(text, "%Y-%m-%d").date(), None
    except ValueError:
        return None, "expense_date is not a valid calendar date"


def create_app(config_override=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    if config_override:
        app.config.update(config_override)
    db.init_app(app)
    CORS(app)

    with app.app_context():
        db.create_all()

    @app.route("/api/categories", methods=["GET"])
    def list_categories():
        rows = Category.query.order_by(Category.name).all()
        return jsonify([{"id": c.id, "name": c.name} for c in rows])

    @app.route("/api/categories", methods=["POST"])
    def create_category():
        data, err = _get_json_dict()
        if err:
            return jsonify({"error": err}), 400
        raw_name = data.get("name")
        if raw_name is not None and not isinstance(raw_name, str):
            return jsonify({"error": "name must be a string"}), 400
        name = (raw_name or "").strip()
        if not name:
            return jsonify({"error": "name required"}), 400
        if len(name) > 128:
            return jsonify({"error": "name must be at most 128 characters"}), 400
        if Category.query.filter_by(name=name).first():
            return jsonify({"error": "exists"}), 409
        c = Category(name=name)
        db.session.add(c)
        db.session.commit()
        return jsonify({"id": c.id, "name": c.name}), 201

    @app.route("/api/categories/<int:cid>", methods=["DELETE"])
    def delete_category(cid):
        c = db.session.get(Category, cid)
        if not c:
            return jsonify({"error": "not found"}), 404
        if Expense.query.filter_by(category_id=cid).first():
            return jsonify({"error": "Cannot delete category with existing expenses"}), 409
        db.session.delete(c)
        db.session.commit()
        return jsonify({"ok": True})

    @app.route("/api/expenses", methods=["GET"])
    def list_expenses():
        raw_page = request.args.get("page", "1")
        raw_per_page = request.args.get("per_page", "10")

        page, err = _parse_int_param(raw_page, "page", min_val=1)
        if err:
            return jsonify({"error": err}), 400

        per_page, err = _parse_int_param(raw_per_page, "per_page", min_val=1)
        if err:
            return jsonify({"error": err}), 400
        per_page = min(per_page, 50)

        offset = (page - 1) * per_page
        q = Expense.query.filter(Expense.is_deleted == 0)
        total = q.count()
        rows = (
            q.order_by(Expense.expense_date.desc(), Expense.id.desc())
            .offset(offset)
            .limit(per_page)
            .all()
        )
        return jsonify(
            {
                "items": [
                    {
                        "id": e.id,
                        "category_id": e.category_id,
                        "category_name": e.category.name if e.category else "",
                        "amount": str(e.amount),
                        "description": e.description or "",
                        "expense_date": e.expense_date.isoformat() if e.expense_date else None,
                    }
                    for e in rows
                ],
                "page": page,
                "per_page": per_page,
                "total": total,
            }
        )

    @app.route("/api/expenses", methods=["POST"])
    def create_expense():
        data, err = _get_json_dict()
        if err:
            return jsonify({"error": err}), 400
        raw_category_id = data.get("category_id")
        raw_amount = data.get("amount")
        raw_description = data.get("description")
        raw_date = data.get("expense_date")

        if raw_category_id is None or raw_amount is None or not raw_date:
            return jsonify({"error": "category_id, amount, expense_date required"}), 400

        category_id, err = _parse_int_param(raw_category_id, "category_id", min_val=1)
        if err:
            return jsonify({"error": err}), 400

        if not db.session.get(Category, category_id):
            return jsonify({"error": "invalid category"}), 400

        amount_str, err = _parse_positive_amount(raw_amount)
        if err:
            return jsonify({"error": err}), 400

        parsed_date, err = _parse_iso_date(raw_date)
        if err:
            return jsonify({"error": err}), 400

        description = "" if raw_description is None else str(raw_description)[:512]

        e = Expense(
            category_id=category_id,
            amount=amount_str,
            description=description,
            expense_date=parsed_date,
        )
        db.session.add(e)
        db.session.commit()
        return (
            jsonify(
                {
                    "id": e.id,
                    "category_id": e.category_id,
                    "amount": str(e.amount),
                    "description": e.description,
                    "expense_date": e.expense_date.isoformat(),
                }
            ),
            201,
        )

    @app.route("/api/expenses/<int:eid>", methods=["DELETE"])
    def delete_expense(eid):
        e = db.session.get(Expense, eid)
        if not e or e.is_deleted == 1:
            return jsonify({"error": "not found"}), 404
        e.is_deleted = 1
        db.session.commit()
        return jsonify({"ok": True})

    @app.route("/api/reports/monthly", methods=["GET"])
    def report_monthly():
        today = datetime.now(timezone.utc).date()
        raw_year = request.args.get("year")
        raw_month = request.args.get("month")

        if raw_year is None or raw_year == "":
            year = today.year
        else:
            year, err = _parse_int_param(raw_year, "year", min_val=1, max_val=9999)
            if err:
                return jsonify({"error": err}), 400

        if raw_month is None or raw_month == "":
            month = today.month
        else:
            month, err = _parse_int_param(raw_month, "month", min_val=1, max_val=12)
            if err:
                return jsonify({"error": err}), 400

        start = date(year, month, 1)
        last_day = monthrange(year, month)[1]
        end = date(year, month, last_day)
        active = Expense.query.filter(
            Expense.expense_date >= start,
            Expense.expense_date <= end,
            Expense.is_deleted == 0,
        ).all()
        by_cat = {}
        for e in active:
            key = e.category_id
            if key not in by_cat:
                by_cat[key] = {
                    "category_id": key,
                    "category_name": e.category.name if e.category else "",
                    "total": 0.0,
                }
            by_cat[key]["total"] += float(e.amount)
        series = [
            {"category_name": v["category_name"], "total": round(v["total"], 2)}
            for v in by_cat.values()
        ]
        return jsonify(
            {
                "year": year,
                "month": month,
                "by_category": series,
                "category_totals_for_chart": [
                    {"name": x["category_name"], "amt": x["total"]} for x in series
                ],
            }
        )

    @app.route("/api/reports/monthly-trend", methods=["GET"])
    def report_monthly_trend():
        now = datetime.now(timezone.utc).date()
        buckets = []
        for i in range(5, -1, -1):
            total_months = now.year * 12 + now.month - 1 - i
            y, m = total_months // 12, total_months % 12 + 1
            start = date(y, m, 1)
            last = monthrange(y, m)[1]
            ed = date(y, m, last)
            rows = Expense.query.filter(
                Expense.expense_date >= start,
                Expense.expense_date <= ed,
                Expense.is_deleted == 0,
            ).all()
            s = sum(float(x.amount) for x in rows)
            buckets.append({"month": f"{y}-{m:02d}", "total": round(s, 2)})
        return jsonify({"monthly_series": buckets})

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5001, debug=True)
