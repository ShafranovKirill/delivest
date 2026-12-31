#!/usr/bin/env python3
"""Verify the actual read-only audit output on the isolated PostgreSQL fixture."""

import csv
import sys
from collections import Counter
from pathlib import Path

rows = list(csv.reader(Path(sys.argv[1]).open(newline=""), delimiter="|"))
by_section = {}
for row in rows:
    by_section.setdefault(row[0], []).append(row[1:])

expected = {
    "pairs": {
        ("Segment", "Branch", "1", "1", "1", "0", "0", "expected"),
        ("Segment", "Client", "1", "1", "1", "0", "0", "expected"),
        ("MarketingPolicy", "Branch", "1", "1", "1", "0", "0", "expected"),
        ("MarketingPolicy", "Client", "1", "1", "1", "0", "0", "expected"),
        ("MarketingPolicy", "Segment", "1", "1", "1", "0", "0", "expected"),
        ("Product", "Branch", "1", "1", "1", "0", "0", "expected"),
        ("Branch", "Category", "3", "3", "2", "0", "0", "expected"),
        ("Branch", "Product", "9", "3", "7", "0", "0", "expected"),
        ("Branch", "Stock", "7", "3", "6", "0", "0", "expected"),
        ("Product", "Stock", "1", "1", "1", "0", "0", "other_pair"),
        ("Widget", "Product", "1", "1", "1", "0", "0", "other_pair"),
    },
    "integrity": {
        ("Segment", "Branch", "1", "0", "0", "0", "0", "0", "0"),
        ("Segment", "Client", "1", "0", "0", "0", "0", "0", "0"),
        ("MarketingPolicy", "Branch", "1", "0", "0", "0", "0", "0", "0"),
        ("MarketingPolicy", "Client", "1", "0", "0", "0", "0", "0", "0"),
        ("MarketingPolicy", "Segment", "1", "0", "0", "0", "0", "0", "0"),
        ("Product", "Branch", "1", "0", "0", "0", "0", "0", "0"),
        ("Branch", "Category", "3", "0", "0", "1", "0", "0", "0"),
        ("Branch", "Product", "9", "0", "0", "0", "1", "1", "1"),
        ("Branch", "Stock", "7", "0", "0", "0", "0", "1", "0"),
        ("Product", "Stock", "1", "0", "0", "0", "0", "0", "0"),
        ("Widget", "Product", "1", "1", "0", "0", "0", "0", "0"),
    },
    "duplicates": {("Branch", "Product", "1", "1")},
    "shared_stocks": {("6", "1", "1", "1", "2")},
    "coverage": {
        ("Category", "3", "1", "1", "", ""),
        ("Product", "7", "1", "2", "1", "0"),
        ("Stock", "7", "1", "2", "", ""),
    },
    "stock_targets": {("7", "1", "1", "1", "1", "1")},
    "category_targets": {("8", "0", "1", "3", "0")},
    "category_contents": {("5", "2", "0")},
}
for section, wanted in expected.items():
    actual = Counter(tuple(row) for row in by_section.pop(section, []))
    if actual != Counter(wanted):
        raise AssertionError(f"{section}: expected {wanted!r}, got {actual!r}")

payload_rows = by_section.pop("payload", [])
if by_section:
    raise AssertionError(f"unexpected sections: {list(by_section)}")
expected_payload = {
    ("Segment", "Branch", "object", "0", "1-64 bytes", "1"),
    ("Segment", "Client", "object", "0", "1-64 bytes", "1"),
    ("MarketingPolicy", "Branch", "object", "0", "1-64 bytes", "1"),
    ("MarketingPolicy", "Client", "object", "0", "1-64 bytes", "1"),
    ("MarketingPolicy", "Segment", "object", "0", "1-64 bytes", "1"),
    ("Product", "Branch", "object", "1", "1-64 bytes", "1"),
    ("Branch", "Product", "object", "0", "1-64 bytes", "4"),
    ("Branch", "Product", "object", "1", "1-64 bytes", "1"),
    ("Branch", "Product", "array", "1", "1-64 bytes", "1"),
    ("Branch", "Product", "boolean", "", "1-64 bytes", "1"),
    ("Branch", "Product", "null", "", "1-64 bytes", "1"),
    ("Branch", "Product", "sql_null", "", "sql_null", "1"),
    ("Branch", "Category", "object", "0", "1-64 bytes", "3"),
    ("Branch", "Stock", "object", "0", "1-64 bytes", "7"),
    ("Product", "Stock", "object", "0", "1-64 bytes", "1"),
    ("Widget", "Product", "object", "0", "1-64 bytes", "1"),
}
actual_payload = Counter(tuple(row) for row in payload_rows)
if actual_payload != Counter(expected_payload):
    raise AssertionError(f"payload: expected {expected_payload!r}, got {actual_payload!r}")
print("entity relation audit fixture passed")
