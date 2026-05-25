from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
import json
import time
import uuid


ROOT = Path(__file__).parent
PUBLIC_DIR = ROOT / "public"
DATA_FILE = ROOT / "data" / "trips.json"


def now_ms():
    return int(time.time() * 1000)


def ensure_data_file():
    DATA_FILE.parent.mkdir(exist_ok=True)
    if not DATA_FILE.exists():
        default_trip_id = str(uuid.uuid4())
        DATA_FILE.write_text(
            json.dumps(
                {
                    "active_trip_id": default_trip_id,
                    "trips": [
                        {
                            "id": default_trip_id,
                            "name": "Goa Weekend",
                            "currency": "INR",
                            "participants": ["Asha", "Rohan", "Meera"],
                            "expenses": [
                                {
                                    "id": str(uuid.uuid4()),
                                    "description": "Cab from station",
                                    "amount": 900,
                                    "paid_by": "Asha",
                                    "split_between": ["Asha", "Rohan", "Meera"],
                                    "created_at": now_ms() - 3000,
                                },
                                {
                                    "id": str(uuid.uuid4()),
                                    "description": "Dinner",
                                    "amount": 1800,
                                    "paid_by": "Rohan",
                                    "split_between": ["Asha", "Rohan", "Meera"],
                                    "created_at": now_ms() - 2000,
                                },
                            ],
                            "created_at": now_ms() - 4000,
                        }
                    ],
                },
                indent=2,
            ),
            encoding="utf-8",
        )


def load_store():
    ensure_data_file()
    return json.loads(DATA_FILE.read_text(encoding="utf-8"))


def save_store(store):
    DATA_FILE.write_text(json.dumps(store, indent=2), encoding="utf-8")


def money(value):
    return round(float(value) + 0.0000001, 2)


def find_trip(store, trip_id):
    return next((trip for trip in store["trips"] if trip["id"] == trip_id), None)


def calculate_summary(trip):
    balances = {name: 0.0 for name in trip["participants"]}

    for expense in trip["expenses"]:
        amount = money(expense["amount"])
        split_between = expense.get("split_between") or trip["participants"]
        if not split_between:
            continue

        paid_by = expense["paid_by"]
        balances.setdefault(paid_by, 0.0)
        balances[paid_by] += amount

        share = amount / len(split_between)
        for person in split_between:
            balances.setdefault(person, 0.0)
            balances[person] -= share

    debtors = sorted(
        [{"name": name, "amount": money(-amount)} for name, amount in balances.items() if amount < -0.004],
        key=lambda item: item["amount"],
        reverse=True,
    )
    creditors = sorted(
        [{"name": name, "amount": money(amount)} for name, amount in balances.items() if amount > 0.004],
        key=lambda item: item["amount"],
        reverse=True,
    )

    settlements = []
    i = 0
    j = 0
    while i < len(debtors) and j < len(creditors):
        amount = money(min(debtors[i]["amount"], creditors[j]["amount"]))
        if amount > 0:
            settlements.append(
                {
                    "from": debtors[i]["name"],
                    "to": creditors[j]["name"],
                    "amount": amount,
                }
            )
        debtors[i]["amount"] = money(debtors[i]["amount"] - amount)
        creditors[j]["amount"] = money(creditors[j]["amount"] - amount)
        if debtors[i]["amount"] <= 0.004:
            i += 1
        if creditors[j]["amount"] <= 0.004:
            j += 1

    return {
        "total": money(sum(float(expense["amount"]) for expense in trip["expenses"])),
        "balances": [
            {"name": name, "balance": money(amount)}
            for name, amount in sorted(balances.items(), key=lambda item: item[0].lower())
        ],
        "settlements": settlements,
    }


def public_trip(trip):
    return {**trip, "summary": calculate_summary(trip)}


class BillSplitHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/trips":
            store = load_store()
            self.send_json(
                {
                    "active_trip_id": store.get("active_trip_id"),
                    "trips": [public_trip(trip) for trip in store["trips"]],
                }
            )
            return

        if path.startswith("/api/trips/"):
            trip_id = path.split("/")[-1]
            store = load_store()
            trip = find_trip(store, trip_id)
            if not trip:
                self.send_json({"error": "Trip not found"}, 404)
                return
            self.send_json(public_trip(trip))
            return

        super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        payload = self.read_json()
        store = load_store()

        if path == "/api/trips":
            name = payload.get("name", "").strip()
            participants = [p.strip() for p in payload.get("participants", []) if p.strip()]
            if not name or len(participants) < 2:
                self.send_json({"error": "Trip name and at least two participants are required"}, 400)
                return
            trip = {
                "id": str(uuid.uuid4()),
                "name": name,
                "currency": payload.get("currency", "INR"),
                "participants": list(dict.fromkeys(participants)),
                "expenses": [],
                "created_at": now_ms(),
            }
            store["trips"].insert(0, trip)
            store["active_trip_id"] = trip["id"]
            save_store(store)
            self.send_json(public_trip(trip), 201)
            return

        if path.endswith("/participants"):
            trip_id = path.split("/")[-2]
            trip = find_trip(store, trip_id)
            name = payload.get("name", "").strip()
            if not trip or not name:
                self.send_json({"error": "Trip and participant name are required"}, 400)
                return
            if name not in trip["participants"]:
                trip["participants"].append(name)
            save_store(store)
            self.send_json(public_trip(trip))
            return

        if path.endswith("/expenses"):
            trip_id = path.split("/")[-2]
            trip = find_trip(store, trip_id)
            if not trip:
                self.send_json({"error": "Trip not found"}, 404)
                return

            try:
                amount = money(payload.get("amount", 0))
            except (TypeError, ValueError):
                amount = 0

            description = payload.get("description", "").strip()
            paid_by = payload.get("paid_by", "").strip()
            split_between = payload.get("split_between") or trip["participants"]
            split_between = [name for name in split_between if name in trip["participants"]]

            if not description or amount <= 0 or paid_by not in trip["participants"] or not split_between:
                self.send_json({"error": "A valid description, amount, payer, and split are required"}, 400)
                return

            trip["expenses"].insert(
                0,
                {
                    "id": str(uuid.uuid4()),
                    "description": description,
                    "amount": amount,
                    "paid_by": paid_by,
                    "split_between": split_between,
                    "created_at": now_ms(),
                },
            )
            save_store(store)
            self.send_json(public_trip(trip), 201)
            return

        self.send_json({"error": "Not found"}, 404)

    def do_DELETE(self):
        path = urlparse(self.path).path
        store = load_store()

        if "/expenses/" in path:
            parts = path.strip("/").split("/")
            trip_id = parts[2] if len(parts) >= 5 else ""
            expense_id = parts[4] if len(parts) >= 5 else ""
            trip = find_trip(store, trip_id)
            if not trip:
                self.send_json({"error": "Trip not found"}, 404)
                return
            trip["expenses"] = [expense for expense in trip["expenses"] if expense["id"] != expense_id]
            save_store(store)
            self.send_json(public_trip(trip))
            return

        self.send_json({"error": "Not found"}, 404)


if __name__ == "__main__":
    ensure_data_file()
    server = ThreadingHTTPServer(("127.0.0.1", 8000), BillSplitHandler)
    print("Split Bill Calculator running at http://127.0.0.1:8000")
    server.serve_forever()
