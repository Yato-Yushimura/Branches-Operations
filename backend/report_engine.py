#!/usr/bin/env python3
"""
Automated Operational & Financial Report Engine (Python 3.11)
Reads JSON workspace payload from stdin and writes computed report & CSV to stdout.
Uses Python standard library only.
"""

import csv
import datetime
import io
import json
import sys
from collections import defaultdict


def safe_float(val):
    try:
        num = float(val)
        return num if num == num else 0.0
    except (TypeError, ValueError):
        return 0.0


def safe_int(val):
    try:
        return int(val)
    except (TypeError, ValueError):
        return 0


def format_method(method):
    mapping = {
        "cash": "Cash",
        "gcash": "GCash",
        "bank": "Bank Transfer",
    }
    return mapping.get(method, str(method))


def build_report(payload):
    branches = payload.get("branches", [])
    inventory = payload.get("inventory", [])
    expenses = payload.get("expenses", [])
    worker_payments = payload.get("workerPayments", [])
    equipment = payload.get("equipment", [])

    expenses_by_method = {"cash": 0.0, "gcash": 0.0, "bank": 0.0, "total": 0.0}
    payroll_by_method = {"cash": 0.0, "gcash": 0.0, "bank": 0.0, "total": 0.0}

    total_expenses = 0.0
    for exp in expenses:
        amt = safe_float(exp.get("amount"))
        method = exp.get("paymentMethod", "cash")
        total_expenses += amt
        if method in ("cash", "gcash", "bank"):
            expenses_by_method[method] += amt
    expenses_by_method["total"] = round(total_expenses, 2)

    total_payroll_paid = 0.0
    total_payroll_pending = 0.0
    for pay in worker_payments:
        amt = safe_float(pay.get("amount"))
        status = pay.get("status", "paid")
        method = pay.get("paymentMethod", "cash")
        if status == "paid":
            total_payroll_paid += amt
            if method in ("cash", "gcash", "bank"):
                payroll_by_method[method] += amt
        else:
            total_payroll_pending += amt
    payroll_by_method["total"] = round(total_payroll_paid, 2)

    combined_by_method = {
        "cash": round(expenses_by_method["cash"] + payroll_by_method["cash"], 2),
        "gcash": round(expenses_by_method["gcash"] + payroll_by_method["gcash"], 2),
        "bank": round(expenses_by_method["bank"] + payroll_by_method["bank"], 2),
        "total": round(total_expenses + total_payroll_paid, 2),
    }

    total_inventory_value = 0.0
    low_stock_count = 0
    for item in inventory:
        qty = safe_int(item.get("quantity"))
        cost = safe_float(item.get("unitCost"))
        reorder = safe_int(item.get("reorderLevel"))
        total_inventory_value += qty * cost
        if qty <= reorder:
            low_stock_count += 1

    eq_by_status = {
        "operational": 0,
        "deployed": 0,
        "maintenance": 0,
        "out_of_service": 0,
    }
    for eq in equipment:
        st = eq.get("status", "operational")
        if st in eq_by_status:
            eq_by_status[st] += 1

    total_eq = len(equipment)
    ready_eq = eq_by_status["operational"] + eq_by_status["deployed"]
    readiness_pct = round((ready_eq / total_eq) * 100) if total_eq > 0 else 100

    branch_exp = defaultdict(float)
    for exp in expenses:
        branch_exp[exp.get("branchId")] += safe_float(exp.get("amount"))

    branch_pay = defaultdict(float)
    for pay in worker_payments:
        if pay.get("status", "paid") == "paid":
            branch_pay[pay.get("branchId")] += safe_float(pay.get("amount"))

    branch_inv_val = defaultdict(float)
    branch_low_stock = defaultdict(int)
    for item in inventory:
        bid = item.get("branchId")
        qty = safe_int(item.get("quantity"))
        cost = safe_float(item.get("unitCost"))
        reorder = safe_int(item.get("reorderLevel"))
        branch_inv_val[bid] += qty * cost
        if qty <= reorder:
            branch_low_stock[bid] += 1

    branch_eq_count = defaultdict(int)
    branch_eq_ready = defaultdict(int)
    for eq in equipment:
        bid = eq.get("branchId")
        branch_eq_count[bid] += 1
        if eq.get("status") in ("operational", "deployed"):
            branch_eq_ready[bid] += 1

    branch_breakdown = []
    branch_names = {}
    for b in branches:
        bid = b.get("id")
        branch_names[bid] = b.get("name", f"Branch #{bid}")
        branch_breakdown.append(
            {
                "branchId": bid,
                "branchName": b.get("name", ""),
                "branchType": b.get("type", "warehouse"),
                "expensesTotal": round(branch_exp[bid], 2),
                "payrollTotal": round(branch_pay[bid], 2),
                "inventoryValue": round(branch_inv_val[bid], 2),
                "lowStockCount": branch_low_stock[bid],
                "equipmentCount": branch_eq_count[bid],
                "operationalEquipmentCount": branch_eq_ready[bid],
            }
        )

    alerts = []
    if low_stock_count > 0:
        alerts.append(
            f"{low_stock_count} inventory item{'s' if low_stock_count != 1 else ''} at or below reorder threshold."
        )
    offline = eq_by_status["maintenance"] + eq_by_status["out_of_service"]
    if offline > 0:
        alerts.append(
            f"{offline} equipment unit{'s' if offline != 1 else ''} currently in maintenance or out of service."
        )
    if total_payroll_pending > 0:
        alerts.append(
            f"₱{total_payroll_pending:,.2f} in pending worker payments awaiting disbursement."
        )

    csv_buf = io.StringIO()
    writer = csv.writer(csv_buf)
    writer.writerow(
        [
            "Record Type",
            "Date",
            "Branch",
            "Category / Role",
            "Description / Worker",
            "Payment Method",
            "Status",
            "Amount (PHP)",
            "Reference / Notes",
        ]
    )
    for exp in expenses:
        writer.writerow(
            [
                "Expense",
                exp.get("expenseDate", ""),
                branch_names.get(exp.get("branchId"), f"Branch #{exp.get('branchId')}"),
                exp.get("category", ""),
                exp.get("description", ""),
                format_method(exp.get("paymentMethod", "")),
                "Recorded",
                f"{safe_float(exp.get('amount')):.2f}",
                exp.get("referenceNo", ""),
            ]
        )
    for pay in worker_payments:
        writer.writerow(
            [
                "Worker Payment",
                pay.get("paymentDate", ""),
                branch_names.get(pay.get("branchId"), f"Branch #{pay.get('branchId')}"),
                pay.get("workerRole", ""),
                f"{pay.get('workerName', '')} ({pay.get('periodLabel', '')})",
                format_method(pay.get("paymentMethod", "")),
                "Paid" if pay.get("status") == "paid" else "Pending",
                f"{safe_float(pay.get('amount')):.2f}",
                pay.get("notes", ""),
            ]
        )

    report = {
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "engine": "Python 3.11 Automated Reporting Engine",
        "totalExpenses": round(total_expenses, 2),
        "totalPayrollPaid": round(total_payroll_paid, 2),
        "totalPayrollPending": round(total_payroll_pending, 2),
        "totalCombinedOutflow": round(total_expenses + total_payroll_paid, 2),
        "totalInventoryValue": round(total_inventory_value, 2),
        "lowStockItemsCount": low_stock_count,
        "equipmentReadinessPct": readiness_pct,
        "equipmentByStatus": eq_by_status,
        "expensesByMethod": {k: round(v, 2) for k, v in expenses_by_method.items()},
        "payrollByMethod": {k: round(v, 2) for k, v in payroll_by_method.items()},
        "combinedByMethod": combined_by_method,
        "branchBreakdown": branch_breakdown,
        "alerts": alerts,
    }

    return {"report": report, "csv": csv_buf.getvalue()}


def main():
    raw = sys.stdin.read()
    payload = json.loads(raw) if raw.strip() else {}
    output = build_report(payload)
    sys.stdout.write(json.dumps(output))


if __name__ == "__main__":
    main()
