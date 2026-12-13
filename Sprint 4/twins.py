"""Digital twin tiap unit kamera yang sudah dibayar. Data sensornya simulasi."""
import time

from flask import jsonify, request, session

CARD_CAPACITY = 200
# aksi: (foto, baterai terpakai, kenaikan suhu)
SHOTS = {"shoot": (1, 2, 1), "burst": (25, 15, 8)}


def register_twins(app, get_db):
    def database():
        db = get_db()
        db.execute(
            """CREATE TABLE IF NOT EXISTS camera_twins (
                id INTEGER PRIMARY KEY, order_item_id INTEGER NOT NULL, unit_no INTEGER NOT NULL,
                user_id INTEGER NOT NULL, product_id INTEGER NOT NULL, serial TEXT NOT NULL,
                battery INTEGER NOT NULL DEFAULT 100, shutter_count INTEGER NOT NULL DEFAULT 0,
                card_photos INTEGER NOT NULL DEFAULT 0, temperature REAL NOT NULL DEFAULT 28,
                updated_at INTEGER NOT NULL, UNIQUE (order_item_id, unit_no))"""
        )
        return db

    def sync(db):
        """Buat kembaran untuk setiap unit dari pesanan yang sudah dibayar."""
        rows = db.execute(
            """SELECT i.id, i.product_id, i.quantity, o.user_id FROM order_items AS i
               JOIN orders AS o ON o.id = i.order_id
               WHERE o.status IN ('diproses', 'dikirim', 'selesai')"""
        ).fetchall()
        for row in rows:
            for unit in range(1, row["quantity"] + 1):
                db.execute(
                    """INSERT OR IGNORE INTO camera_twins
                       (order_item_id, unit_no, user_id, product_id, serial, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?)""",
                    (row["id"], unit, row["user_id"], row["product_id"],
                     f"CN-{row['product_id']:02d}-{row['id']:05d}-{unit}", int(time.time())),
                )
        db.commit()

    def temperature(row):
        # kamera mendingin 1 derajat tiap 10 detik sampai suhu ruang
        return round(max(28, row["temperature"] - (time.time() - row["updated_at"]) / 10))

    def listing(db, user_id=None):
        sync(db)
        query = """SELECT t.*, p.name, p.slug, u.name AS owner FROM camera_twins AS t
                   JOIN products AS p ON p.id = t.product_id JOIN users AS u ON u.id = t.user_id"""
        args = ()
        if user_id is not None:
            query, args = query + " WHERE t.user_id = ?", (user_id,)
        items = []
        for row in db.execute(query + " ORDER BY t.id DESC", args).fetchall():
            temp = temperature(row)
            alerts = []
            if row["battery"] <= 20:
                alerts.append("Baterai lemah, segera isi daya.")
            if row["card_photos"] >= CARD_CAPACITY * 0.9:
                alerts.append("Memori hampir penuh.")
            if temp >= 45:
                alerts.append("Kamera panas, istirahatkan sebentar.")
            items.append({
                "id": row["id"], "serial": row["serial"], "name": row["name"], "slug": row["slug"],
                "product_id": row["product_id"], "owner": row["owner"], "battery": row["battery"],
                "shutter_count": row["shutter_count"], "card_photos": row["card_photos"],
                "card_capacity": CARD_CAPACITY, "temperature": temp, "alerts": alerts,
            })
        return jsonify({"items": items})

    @app.get("/api/twins")
    def my_twins():
        return listing(database(), session["user_id"])

    @app.get("/api/admin/twins")
    def all_twins():
        return listing(database())

    @app.post("/api/twins/<int:twin_id>/action")
    def twin_action(twin_id):
        db = database()
        action = (request.get_json(silent=True) or {}).get("action")
        row = db.execute(
            "SELECT * FROM camera_twins WHERE id = ? AND user_id = ?", (twin_id, session["user_id"])
        ).fetchone()
        if row is None:
            return jsonify({"error": "Kamera tidak ditemukan."}), 404
        battery, count = row["battery"], row["shutter_count"]
        photos, temp = row["card_photos"], temperature(row)
        if action in SHOTS:
            shots, power, heat = SHOTS[action]
            if battery < power:
                return jsonify({"error": "Baterai tidak cukup. Isi daya dulu."}), 409
            if photos + shots > CARD_CAPACITY:
                return jsonify({"error": "Memori penuh. Format kartu dulu."}), 409
            battery, count, photos = battery - power, count + shots, photos + shots
            temp = min(60, temp + heat)
        elif action == "charge":
            battery = 100
        elif action == "format":
            photos = 0
        else:
            return jsonify({"error": "Aksi tidak dikenal."}), 400
        db.execute(
            """UPDATE camera_twins SET battery = ?, shutter_count = ?, card_photos = ?,
               temperature = ?, updated_at = ? WHERE id = ?""",
            (battery, count, photos, temp, int(time.time()), twin_id),
        )
        db.commit()
        return jsonify({"ok": True})
