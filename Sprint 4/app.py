import json
import hashlib
import math
import os
import re
import secrets
import sqlite3
import time
import uuid
from datetime import timedelta

from flask import Flask, current_app, g, jsonify, redirect, render_template, request, session
from werkzeug.security import check_password_hash, generate_password_hash


PAYMENT_METHODS = ("QRIS", "Transfer Bank", "DANA", "OVO", "GoPay")
SHIPPING_OPTIONS = {
    "Reguler": 18000,
    "Ekspres": 30000,
    "Hari Ini": 45000,
}
from twins import register_twins

DEMO_ACCOUNTS = {
    "admin": {"name": "Admin Demo", "email": "admin@canonian.demo"},
    "customer": {"name": "Pelanggan Demo", "email": "customer@canonian.demo"},
}
# Endpoint belanja hanya untuk customer; admin punya panel sendiri di /api/admin/*.
CUSTOMER_ONLY_PREFIXES = ("/api/cart", "/api/checkout", "/api/orders", "/api/notifications", "/api/twins")
REVENUE_STATUSES = ("diproses", "dikirim", "selesai")
ORDER_STATUS_FLOW = {
    "menunggu_pembayaran": {"dibatalkan"},
    "pembayaran_gagal": {"dibatalkan"},
    "diproses": {"dikirim"},
    "dikirim": {"selesai"},
}
ORDER_STATUS_MESSAGES = {
    "dikirim": "Pesanan {id} sedang dalam pengiriman.",
    "selesai": "Pesanan {id} telah selesai. Terima kasih sudah berbelanja!",
    "dibatalkan": "Pesanan {id} dibatalkan oleh admin.",
}

PRODUCT_SELECT = """
    SELECT p.id, p.slug, p.name, p.brand, p.category, p.description,
           p.sensor, p.resolution_mp, p.video, p.feature, p.kit_lens, p.price, p.stock,
           d.iso_min, d.iso_max, d.aperture_min, d.aperture_max,
           d.shutter_speeds
    FROM products AS p
    JOIN digital_twins AS d ON d.product_id = p.id
"""


def create_app(test_config=None):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_mapping(
        SECRET_KEY=os.environ.get("FLASK_SECRET_KEY") or secrets.token_hex(32),
        DATABASE=os.path.join(app.instance_path, "canonian.sqlite"),
        SESSION_COOKIE_NAME="canonian_session",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.environ.get("FLASK_SESSION_COOKIE_SECURE", "0") == "1",
        PERMANENT_SESSION_LIFETIME=timedelta(hours=12),
        # Login demo satu klik. Matikan di produksi: CANONIAN_ENABLE_DEMO=0
        ENABLE_DEMO_ACCOUNTS=os.environ.get("CANONIAN_ENABLE_DEMO", "1") == "1",
    )
    if test_config:
        app.config.update(test_config)

    os.makedirs(app.instance_path, exist_ok=True)

    db = sqlite3.connect(app.config["DATABASE"], timeout=10)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys = ON")
        with open(os.path.join(os.path.dirname(__file__), "database", "schema.sql"), encoding="utf-8") as file:
            db.executescript(file.read())
        migrate_schema(db)
        with open(os.path.join(os.path.dirname(__file__), "database", "seed.sql"), encoding="utf-8") as file:
            db.executescript(file.read())
        if app.config["ENABLE_DEMO_ACCOUNTS"]:
            ensure_demo_accounts(db)
        db.commit()
    finally:
        db.close()

    @app.before_request
    def protect_api():
        if "user_id" in session:
            session_id = session.get("auth_session_id", "")
            session_record = None
            if session_id:
                session_record = get_db().execute(
                    """
                    SELECT s.user_id, s.expires_at, s.revoked_at, u.role
                    FROM auth_sessions AS s JOIN users AS u ON u.id = s.user_id
                    WHERE s.token_hash = ?
                    """,
                    (hash_session_id(session_id),),
                ).fetchone()
            if (
                not session_record
                or session_record["user_id"] != session.get("user_id")
                or session_record["revoked_at"] is not None
                or session_record["expires_at"] <= int(time.time())
            ):
                session.clear()
            else:
                session["user_role"] = session_record["role"]

        if not request.path.startswith("/api/"):
            return None

        auth_routes = {
            "/api/auth/session",
            "/api/auth/register",
            "/api/auth/login",
            "/api/auth/logout",
            "/api/auth/demo",
        }
        if request.path == "/api/auth/logout" and "user_id" not in session:
            return api_error("Sesi masuk tidak ditemukan.", 401)
        if request.path not in auth_routes and "user_id" not in session:
            return api_error("Silakan masuk atau daftar untuk melanjutkan.", 401)

        role = session.get("user_role")
        if request.path.startswith("/api/admin/") and role != "admin":
            return api_error("Fitur ini hanya tersedia untuk admin.", 403)
        if role == "admin" and request.path.startswith(CUSTOMER_ONLY_PREFIXES):
            return api_error("Akun admin tidak memiliki keranjang atau pesanan pribadi.", 403)

        if request.method in ("POST", "PUT", "PATCH", "DELETE"):
            expected = session.get("_csrf_token", "")
            supplied = request.headers.get("X-CSRF-Token", "")
            if not expected or not secrets.compare_digest(expected, supplied):
                return api_error("Sesi keamanan tidak valid. Muat ulang halaman dan coba lagi.", 403)
        return None

    @app.get("/")
    def index():
        if session.get("user_role") == "admin":
            return redirect("/admin")
        return render_template(
            "index.html",
            authenticated="user_id" in session,
            user_name=session.get("user_name", ""),
            user_role=session.get("user_role", ""),
            demo_enabled=current_app.config["ENABLE_DEMO_ACCOUNTS"],
            csrf_token=get_csrf_token(),
        )

    @app.get("/admin")
    def admin_page():
        if session.get("user_role") != "admin":
            return redirect("/")
        return render_template(
            "admin.html",
            user_name=session.get("user_name", ""),
            csrf_token=get_csrf_token(),
        )

    @app.get("/api/auth/session")
    def auth_session():
        user_id = session.get("user_id")
        return jsonify({
            "user": {
                "id": user_id,
                "name": session.get("user_name"),
                "role": session.get("user_role"),
            } if user_id else None,
            "demo_enabled": current_app.config["ENABLE_DEMO_ACCOUNTS"],
            "csrf_token": get_csrf_token(),
        })

    @app.post("/api/auth/register")
    def register():
        payload = json_payload()
        if payload is None:
            return api_error("Isi permintaan harus berupa objek JSON.")
        name = str(payload.get("name", "")).strip()
        email = normalize_email(payload.get("email", ""))
        password = payload.get("password", "")
        if not 2 <= len(name) <= 80:
            return api_error("Nama harus berisi 2–80 karakter.")
        if not is_valid_email(email):
            return api_error("Masukkan alamat email yang valid.")
        if not isinstance(password, str) or not 8 <= len(password) <= 128:
            return api_error("Kata sandi harus berisi 8–128 karakter.")

        db = get_db()
        try:
            cursor = db.execute(
                "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
                (name, email, generate_password_hash(password)),
            )
            db.commit()
        except sqlite3.IntegrityError:
            db.rollback()
            return api_error("Email sudah terdaftar. Silakan masuk.", 409)

        begin_user_session(cursor.lastrowid, name, "customer")
        return jsonify(auth_payload()), 201

    @app.post("/api/auth/login")
    def login():
        payload = json_payload()
        if payload is None:
            return api_error("Isi permintaan harus berupa objek JSON.")
        email = normalize_email(payload.get("email", ""))
        password = payload.get("password", "")
        if not is_valid_email(email) or not isinstance(password, str):
            return api_error("Email atau kata sandi tidak cocok.", 401)

        user = get_db().execute(
            "SELECT id, name, role, password_hash FROM users WHERE email = ?",
            (email,),
        ).fetchone()
        if not user or not check_password_hash(user["password_hash"], password):
            return api_error("Email atau kata sandi tidak cocok.", 401)

        begin_user_session(user["id"], user["name"], user["role"])
        return jsonify(auth_payload())

    @app.post("/api/auth/logout")
    def logout():
        db = get_db()
        db.execute(
            """
            UPDATE auth_sessions SET revoked_at = ?
            WHERE token_hash = ? AND user_id = ? AND revoked_at IS NULL
            """,
            (int(time.time()), hash_session_id(session["auth_session_id"]), get_user_id()),
        )
        db.commit()
        session.clear()
        return jsonify({"ok": True, "csrf_token": get_csrf_token()})

    @app.post("/api/auth/demo")
    def demo_login():
        if not current_app.config["ENABLE_DEMO_ACCOUNTS"]:
            return api_error("Akun demo dinonaktifkan.", 403)
        payload = json_payload()
        role = payload.get("role") if payload else None
        if role not in DEMO_ACCOUNTS:
            return api_error("Pilih peran demo: admin atau customer.")
        user = get_db().execute(
            "SELECT id, name, role FROM users WHERE email = ? AND role = ?",
            (DEMO_ACCOUNTS[role]["email"], role),
        ).fetchone()
        if not user:
            return api_error("Akun demo belum tersedia. Mulai ulang aplikasi.", 404)
        begin_user_session(user["id"], user["name"], user["role"])
        return jsonify(auth_payload())

    # ---------- Fitur khusus admin ----------

    @app.get("/api/admin/stats")
    def admin_stats():
        db = get_db()
        marks = ",".join("?" * len(REVENUE_STATUSES))
        sales = db.execute(
            f"SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS revenue FROM orders WHERE status IN ({marks})",
            REVENUE_STATUSES,
        ).fetchone()
        by_status = {
            row["status"]: row["n"]
            for row in db.execute("SELECT status, COUNT(*) AS n FROM orders GROUP BY status")
        }
        return jsonify({
            "customers": db.execute("SELECT COUNT(*) FROM users WHERE role = 'customer'").fetchone()[0],
            "orders_total": sum(by_status.values()),
            "orders_paid": sales["n"],
            "revenue": sales["revenue"],
            "orders_by_status": by_status,
            "low_stock": db.execute("SELECT COUNT(*) FROM products WHERE stock <= 5").fetchone()[0],
        })

    @app.get("/api/admin/orders")
    def admin_orders():
        status = request.args.get("status", "").strip()
        sql = """
            SELECT o.*, u.name AS customer_name, u.email AS customer_email,
                   (SELECT group_concat(product_name || ' x' || quantity, ', ')
                      FROM order_items WHERE order_id = o.id) AS items_summary,
                   (SELECT method FROM payments WHERE order_id = o.id) AS payment_method
            FROM orders AS o LEFT JOIN users AS u ON u.id = o.user_id
        """
        values = []
        if status:
            sql += " WHERE o.status = ?"
            values.append(status)
        sql += " ORDER BY o.rowid DESC LIMIT 100"
        rows = get_db().execute(sql, values).fetchall()
        return jsonify({"items": [dict(row) for row in rows], "flow": {k: sorted(v) for k, v in ORDER_STATUS_FLOW.items()}})

    @app.patch("/api/admin/orders/<order_id>/status")
    def admin_update_order(order_id):
        payload = json_payload()
        if payload is None:
            return api_error("Isi permintaan harus berupa objek JSON.")
        new_status = str(payload.get("status", ""))
        db = get_db()
        with db:
            db.execute("BEGIN IMMEDIATE")
            order = db.execute(
                "SELECT id, user_id, cart_id, status FROM orders WHERE id = ?", (order_id,)
            ).fetchone()
            if not order:
                return api_error("Pesanan tidak ditemukan.", 404)
            if new_status not in ORDER_STATUS_FLOW.get(order["status"], set()):
                return api_error(f"Status {order['status']} tidak dapat diubah menjadi {new_status}.", 409)
            db.execute("UPDATE orders SET status = ? WHERE id = ?", (new_status, order_id))
            add_notification(
                db, order["user_id"], order["cart_id"], order_id,
                "Status pesanan diperbarui",
                ORDER_STATUS_MESSAGES[new_status].format(id=order_id),
            )
        return jsonify({"ok": True, "id": order_id, "status": new_status})

    @app.patch("/api/admin/products/<int:product_id>")
    def admin_update_product(product_id):
        payload = json_payload()
        if payload is None:
            return api_error("Isi permintaan harus berupa objek JSON.")
        if not get_product(product_id):
            return api_error("Produk tidak ditemukan.", 404)
        updates, values = [], []
        try:
            if "price" in payload:
                price = int(payload["price"])
                if not 0 <= price <= 1_000_000_000:
                    return api_error("Harga harus antara 0 dan 1.000.000.000.")
                updates.append("price = ?")
                values.append(price)
            if "stock" in payload:
                stock = int(payload["stock"])
                if not 0 <= stock <= 100_000:
                    return api_error("Stok harus antara 0 dan 100.000.")
                updates.append("stock = ?")
                values.append(stock)
        except (TypeError, ValueError):
            return api_error("Harga dan stok harus berupa angka.")
        if not updates:
            return api_error("Tidak ada perubahan yang dikirim.")
        db = get_db()
        db.execute(f"UPDATE products SET {', '.join(updates)} WHERE id = ?", (*values, product_id))
        db.commit()
        return jsonify(serialize_product(get_product(product_id)))

    @app.get("/api/admin/customers")
    def admin_customers():
        marks = ",".join("?" * len(REVENUE_STATUSES))
        rows = get_db().execute(
            f"""
            SELECT u.id, u.name, u.email, COUNT(o.id) AS order_count,
                   COALESCE(SUM(CASE WHEN o.status IN ({marks}) THEN o.total END), 0) AS total_spent
            FROM users AS u LEFT JOIN orders AS o ON o.user_id = u.id
            WHERE u.role = 'customer'
            GROUP BY u.id ORDER BY u.id DESC LIMIT 100
            """,
            REVENUE_STATUSES,
        ).fetchall()
        return jsonify({"items": [dict(row) for row in rows]})

    @app.get("/api/products")
    def list_products():
        search = request.args.get("search", "").strip()
        category = request.args.get("category", "").strip()
        filters = []
        values = []
        if search:
            pattern = f"%{search}%"
            filters.append("(p.name LIKE ? OR p.brand LIKE ? OR p.category LIKE ? OR p.description LIKE ?)")
            values.extend((pattern, pattern, pattern, pattern))
        if category and category != "Semua":
            filters.append("p.category = ?")
            values.append(category)
        sql = PRODUCT_SELECT
        if filters:
            sql += " WHERE " + " AND ".join(filters)
        sql += " ORDER BY p.id"
        products = [serialize_product(row) for row in get_db().execute(sql, values)]
        return jsonify(products)

    @app.get("/api/products/<int:product_id>")
    def product_detail(product_id):
        product = get_product(product_id)
        if not product:
            return api_error("Produk tidak ditemukan.", 404)
        return jsonify(serialize_product(product))

    @app.post("/api/products/<int:product_id>/simulate")
    def simulate(product_id):
        product = get_product(product_id)
        if not product:
            return api_error("Produk tidak ditemukan.", 404)

        payload = json_payload()
        if payload is None:
            return api_error("Isi permintaan harus berupa objek JSON.")
        try:
            iso = int(payload["iso"])
            aperture = float(payload["aperture"])
            shutter = str(payload["shutter"])
            # Selisih kecerahan skena terhadap referensi (EV skena - EV referensi).
            scene_offset = float(payload.get("scene_offset", 0))
        except (KeyError, TypeError, ValueError):
            return api_error("ISO, aperture, dan shutter wajib diisi dengan nilai yang valid.")
        if not math.isfinite(scene_offset) or not -12 <= scene_offset <= 6:
            return api_error("Kecerahan skena tidak valid.")

        shutters = json.loads(product["shutter_speeds"])
        if not product["iso_min"] <= iso <= product["iso_max"]:
            return api_error(f"ISO harus berada di antara {product['iso_min']} dan {product['iso_max']}.")
        if not math.isfinite(aperture) or not product["aperture_min"] <= aperture <= product["aperture_max"]:
            return api_error(
                f"Aperture harus berada di antara f/{product['aperture_min']} dan f/{product['aperture_max']}."
            )
        if shutter not in shutters:
            return api_error("Kecepatan rana tidak tersedia untuk kamera ini.")

        shutter_seconds = shutter_to_seconds(shutter)
        stops = (
            math.log2(iso / 100)
            + 2 * math.log2(5.6 / aperture)
            + math.log2(shutter_seconds / (1 / 125))
            + scene_offset
        )
        if stops < -1:
            exposure = "Cenderung gelap"
        elif stops > 1:
            exposure = "Cenderung terang"
        else:
            exposure = "Seimbang"
        return jsonify({"stops": round(stops, 2), "exposure": exposure})

    @app.get("/api/cart")
    def get_cart():
        return jsonify(cart_snapshot())

    @app.post("/api/cart/items")
    def add_cart_item():
        payload = json_payload()
        if payload is None:
            return api_error("Isi permintaan harus berupa objek JSON.")
        try:
            product_id = int(payload["product_id"])
            quantity = int(payload.get("quantity", 1))
        except (KeyError, TypeError, ValueError):
            return api_error("Produk dan jumlah harus berupa angka.")
        if quantity < 1:
            return api_error("Jumlah minimal satu.")
        product = get_product(product_id)
        if not product:
            return api_error("Produk tidak ditemukan.", 404)

        cart_id = get_cart_id()
        db = get_db()
        existing = db.execute(
            "SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?",
            (cart_id, product_id),
        ).fetchone()
        new_quantity = quantity + (existing["quantity"] if existing else 0)
        if new_quantity > product["stock"]:
            return api_error("Jumlah melebihi stok yang tersedia.", 409)
        db.execute(
            """
            INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)
            ON CONFLICT(cart_id, product_id) DO UPDATE SET quantity = excluded.quantity
            """,
            (cart_id, product_id, new_quantity),
        )
        db.commit()
        return jsonify(cart_snapshot()), 201

    @app.put("/api/cart/items/<int:product_id>")
    def update_cart_item(product_id):
        payload = json_payload()
        if payload is None:
            return api_error("Isi permintaan harus berupa objek JSON.")
        try:
            quantity = int(payload["quantity"])
        except (KeyError, TypeError, ValueError):
            return api_error("Jumlah harus berupa angka.")
        if quantity < 1:
            return api_error("Jumlah minimal satu.")
        product = get_product(product_id)
        if not product:
            return api_error("Produk tidak ditemukan.", 404)
        cart_id = get_cart_id()
        item = get_db().execute(
            "SELECT id FROM cart_items WHERE cart_id = ? AND product_id = ?",
            (cart_id, product_id),
        ).fetchone()
        if not item:
            return api_error("Item tidak ditemukan di keranjang.", 404)
        if quantity > product["stock"]:
            return api_error("Jumlah melebihi stok yang tersedia.", 409)
        db = get_db()
        db.execute(
            "UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND product_id = ?",
            (quantity, cart_id, product_id),
        )
        db.commit()
        return jsonify(cart_snapshot())

    @app.delete("/api/cart/items/<int:product_id>")
    def remove_cart_item(product_id):
        db = get_db()
        db.execute(
            "DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?",
            (get_cart_id(), product_id),
        )
        db.commit()
        return jsonify(cart_snapshot())

    @app.post("/api/checkout")
    def checkout():
        payload = json_payload()
        if payload is None:
            return api_error("Isi permintaan harus berupa objek JSON.")
        name = str(payload.get("name", "")).strip()
        phone = str(payload.get("phone", "")).strip()
        address = str(payload.get("address", "")).strip()
        city = str(payload.get("city", "")).strip()
        shipping = str(payload.get("shipping", "")).strip()
        if not 2 <= len(name) <= 100:
            return api_error("Nama penerima harus berisi 2–100 karakter.")
        if not 8 <= len(re.sub(r"\D", "", phone)) <= 16:
            return api_error("Nomor telepon harus berisi 8–16 digit.")
        if not 8 <= len(address) <= 250 or not 2 <= len(city) <= 100:
            return api_error("Alamat atau kota belum lengkap.")
        if shipping not in SHIPPING_OPTIONS:
            return api_error("Pilih opsi pengiriman yang tersedia.")

        cart_id = get_cart_id()
        db = get_db()
        with db:
            db.execute("BEGIN IMMEDIATE")
            rows = db.execute(
                """
                SELECT p.id, p.name, p.price, p.stock, c.quantity
                FROM cart_items AS c JOIN products AS p ON p.id = c.product_id
                WHERE c.cart_id = ? ORDER BY p.id
                """,
                (cart_id,),
            ).fetchall()
            if not rows:
                return api_error("Keranjang masih kosong.")
            if any(row["quantity"] > row["stock"] for row in rows):
                return api_error("Stok produk berubah. Periksa kembali keranjang.", 409)

            subtotal = sum(row["price"] * row["quantity"] for row in rows)
            shipping_cost = SHIPPING_OPTIONS[shipping]
            order_id = f"CC-{uuid.uuid4().hex[:10].upper()}"
            user_id = get_user_id()
            db.execute(
                """
                INSERT INTO orders
                    (id, user_id, cart_id, recipient, phone, address, city, shipping,
                     shipping_cost, subtotal, total, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu_pembayaran')
                """,
                (order_id, user_id, cart_id, name, phone, address, city, shipping,
                 shipping_cost, subtotal, subtotal + shipping_cost),
            )
            for row in rows:
                db.execute(
                    """
                    INSERT INTO order_items
                        (order_id, product_id, product_name, quantity, unit_price, subtotal)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (order_id, row["id"], row["name"], row["quantity"],
                     row["price"], row["price"] * row["quantity"]),
                )
            db.execute("DELETE FROM cart_items WHERE cart_id = ?", (cart_id,))
            add_notification(
                db,
                user_id,
                cart_id,
                order_id,
                "Pesanan dibuat",
                f"Pesanan {order_id} siap dibayar dengan total {format_rupiah(subtotal + shipping_cost)}.",
            )
        session["active_order_id"] = order_id
        return jsonify(order_snapshot(order_id, cart_id, user_id)), 201

    @app.get("/api/orders/<order_id>")
    def get_order(order_id):
        order = order_snapshot(order_id, get_cart_id(), get_user_id())
        if not order:
            return api_error("Pesanan tidak ditemukan.", 404)
        return jsonify(order)

    @app.post("/api/orders/<order_id>/pay")
    def pay_order(order_id):
        payload = json_payload()
        if payload is None:
            return api_error("Isi permintaan harus berupa objek JSON.")
        method = str(payload.get("method", ""))
        outcome = str(payload.get("outcome", ""))
        if method not in PAYMENT_METHODS:
            return api_error("Metode pembayaran tidak tersedia.")
        if outcome not in ("success", "failure"):
            return api_error("Pilih hasil pembayaran simulasi.")

        cart_id = get_cart_id()
        user_id = get_user_id()
        db = get_db()
        with db:
            db.execute("BEGIN IMMEDIATE")
            order = db.execute(
                "SELECT * FROM orders WHERE id = ? AND cart_id = ? AND user_id = ?",
                (order_id, cart_id, user_id),
            ).fetchone()
            if not order:
                return api_error("Pesanan tidak ditemukan.", 404)
            if order["status"] == "diproses":
                return api_error("Pesanan ini sudah dibayar.", 409)
            if order["status"] not in ("menunggu_pembayaran", "pembayaran_gagal"):
                return api_error("Status pesanan tidak dapat dibayar.")

            if outcome == "success":
                items = db.execute(
                    "SELECT product_id, quantity FROM order_items WHERE order_id = ?",
                    (order_id,),
                ).fetchall()
                for item in items:
                    product = db.execute(
                        "SELECT stock FROM products WHERE id = ?", (item["product_id"],)
                    ).fetchone()
                    if not product or product["stock"] < item["quantity"]:
                        return api_error("Stok tidak lagi mencukupi. Pesanan belum dibayar.", 409)
                for item in items:
                    db.execute(
                        "UPDATE products SET stock = stock - ? WHERE id = ?",
                        (item["quantity"], item["product_id"]),
                    )
                payment_status = "sukses"
                order_status = "diproses"
                message = f"Pembayaran {order_id} berhasil. Pesanan sedang diproses."
            else:
                payment_status = "gagal"
                order_status = "pembayaran_gagal"
                message = f"Pembayaran {order_id} gagal. Anda dapat mencoba kembali."

            db.execute(
                """
                INSERT INTO payments (order_id, method, amount, status, paid_at, attempt_count)
                VALUES (?, ?, ?, ?, CASE WHEN ? = 'sukses' THEN CURRENT_TIMESTAMP END, 1)
                ON CONFLICT(order_id) DO UPDATE SET
                    method = excluded.method,
                    amount = excluded.amount,
                    status = excluded.status,
                    paid_at = excluded.paid_at,
                    attempt_count = payments.attempt_count + 1
                """,
                (order_id, method, order["total"], payment_status, payment_status),
            )
            db.execute("UPDATE orders SET status = ? WHERE id = ?", (order_status, order_id))
            add_notification(db, user_id, cart_id, order_id, "Status pembayaran diperbarui", message)
        return jsonify(order_snapshot(order_id, cart_id, user_id))

    @app.get("/api/notifications")
    def notifications():
        rows = get_db().execute(
            """
            SELECT id, order_id, title, message, is_read, created_at
            FROM notifications WHERE user_id = ? AND cart_id = ?
            ORDER BY id DESC LIMIT 20
            """,
            (get_user_id(), get_cart_id()),
        ).fetchall()
        return jsonify({
            "items": [dict(row) for row in rows],
            "unread": sum(not row["is_read"] for row in rows),
        })

    @app.post("/api/notifications/read")
    def mark_notifications_read():
        db = get_db()
        db.execute(
            "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND cart_id = ?",
            (get_user_id(), get_cart_id()),
        )
        db.commit()
        return jsonify({"ok": True})

    register_twins(app, get_db)

    @app.teardown_appcontext
    def close_db(_error=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    return app


def get_db():
    if "db" not in g:
        db = sqlite3.connect(current_app.config["DATABASE"], timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        g.db = db
    return g.db


def json_payload():
    payload = request.get_json(silent=True)
    return payload if isinstance(payload, dict) else None


def migrate_schema(db):
    migrations = {
        "orders": "user_id INTEGER REFERENCES users(id)",
        "notifications": "user_id INTEGER REFERENCES users(id)",
        "users": "role TEXT NOT NULL DEFAULT 'customer'",
        "products": "kit_lens TEXT NOT NULL DEFAULT ''",
    }
    for table, definition in migrations.items():
        columns = {row["name"] for row in db.execute(f"PRAGMA table_info({table})")}
        column_name = definition.split()[0]
        if column_name not in columns:
            db.execute(f"ALTER TABLE {table} ADD COLUMN {definition}")
    rebuild_orders_for_new_statuses(db)
    db.execute("CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id)")


def ensure_demo_accounts(db):
    """Buat/perbaiki akun demo. Password acak yang tidak diketahui siapa pun,
    sehingga akun demo hanya bisa dimasuki lewat tombol demo, bukan form login."""
    for role, account in DEMO_ACCOUNTS.items():
        row = db.execute("SELECT id FROM users WHERE email = ?", (account["email"],)).fetchone()
        if row:
            db.execute("UPDATE users SET name = ?, role = ? WHERE id = ?", (account["name"], role, row["id"]))
        else:
            db.execute(
                "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
                (account["name"], account["email"], generate_password_hash(secrets.token_urlsafe(32)), role),
            )


def rebuild_orders_for_new_statuses(db):
    """SQLite tidak bisa mengubah CHECK; bangun ulang tabel orders bila status
    'dikirim' / 'selesai' / 'dibatalkan' belum diizinkan (database lama)."""
    row = db.execute("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'orders'").fetchone()
    if not row or "dibatalkan" in row["sql"]:
        return
    db.executescript(
        """
        PRAGMA foreign_keys = OFF;
        BEGIN;
        CREATE TABLE orders_new (
            id TEXT PRIMARY KEY,
            user_id INTEGER REFERENCES users(id),
            cart_id TEXT NOT NULL,
            recipient TEXT NOT NULL,
            phone TEXT NOT NULL,
            address TEXT NOT NULL,
            city TEXT NOT NULL,
            shipping TEXT NOT NULL,
            shipping_cost INTEGER NOT NULL CHECK (shipping_cost >= 0),
            subtotal INTEGER NOT NULL CHECK (subtotal > 0),
            total INTEGER NOT NULL CHECK (total >= subtotal),
            status TEXT NOT NULL CHECK (
                status IN ('menunggu_pembayaran', 'pembayaran_gagal', 'diproses',
                           'dikirim', 'selesai', 'dibatalkan')
            ),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO orders_new
            (id, user_id, cart_id, recipient, phone, address, city, shipping,
             shipping_cost, subtotal, total, status, created_at)
        SELECT id, user_id, cart_id, recipient, phone, address, city, shipping,
               shipping_cost, subtotal, total, status, created_at FROM orders;
        DROP TABLE orders;
        ALTER TABLE orders_new RENAME TO orders;
        COMMIT;
        PRAGMA foreign_keys = ON;
        """
    )


def normalize_email(value):
    return value.strip().casefold() if isinstance(value, str) else ""


def is_valid_email(email):
    if not email or len(email) > 254 or any(char.isspace() for char in email):
        return False
    local, separator, domain = email.partition("@")
    if not separator or not local or len(local) > 64 or local.startswith(".") or local.endswith(".") or ".." in local:
        return False
    if not re.fullmatch(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]+", local, re.IGNORECASE):
        return False
    labels = domain.split(".")
    return len(labels) >= 2 and all(
        0 < len(label) <= 63
        and re.fullmatch(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?", label, re.IGNORECASE)
        for label in labels
    )


def get_csrf_token():
    if "_csrf_token" not in session:
        session["_csrf_token"] = secrets.token_urlsafe(32)
    return session["_csrf_token"]


def begin_user_session(user_id, name, role="customer"):
    session.clear()
    session.permanent = True
    session_id = secrets.token_urlsafe(32)
    now = int(time.time())
    expires_at = now + int(current_app.permanent_session_lifetime.total_seconds())
    db = get_db()
    db.execute("DELETE FROM auth_sessions WHERE expires_at <= ?", (now,))
    db.execute(
        "INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
        (hash_session_id(session_id), user_id, expires_at),
    )
    db.commit()
    session["user_id"] = user_id
    session["user_name"] = name
    session["user_role"] = role
    session["auth_session_id"] = session_id
    get_csrf_token()


def auth_payload():
    return {
        "user": {"id": get_user_id(), "name": session["user_name"], "role": session["user_role"]},
        "csrf_token": get_csrf_token(),
    }


def get_user_id():
    return session.get("user_id")


def hash_session_id(session_id):
    return hashlib.sha256(session_id.encode("utf-8")).hexdigest()


def get_cart_id():
    return f"account:{get_user_id()}"


def get_product(product_id):
    return get_db().execute(PRODUCT_SELECT + " WHERE p.id = ?", (product_id,)).fetchone()


def serialize_product(row):
    return {
        "id": row["id"],
        "slug": row["slug"],
        "name": row["name"],
        "brand": row["brand"],
        "category": row["category"],
        "description": row["description"],
        "sensor": row["sensor"],
        "resolution_mp": row["resolution_mp"],
        "video": row["video"],
        "feature": row["feature"],
        "kit_lens": row["kit_lens"],
        "price": row["price"],
        "stock": row["stock"],
        "twin": {
            "iso_min": row["iso_min"],
            "iso_max": row["iso_max"],
            "aperture_min": row["aperture_min"],
            "aperture_max": row["aperture_max"],
            "shutter_speeds": json.loads(row["shutter_speeds"]),
        },
    }


def cart_snapshot():
    rows = get_db().execute(
        """
        SELECT p.id, p.name, p.brand, p.category, p.price, p.stock, c.quantity,
               p.price * c.quantity AS subtotal
        FROM cart_items AS c JOIN products AS p ON p.id = c.product_id
        WHERE c.cart_id = ? ORDER BY p.id
        """,
        (get_cart_id(),),
    ).fetchall()
    items = [dict(row) for row in rows]
    return {
        "items": items,
        "count": sum(item["quantity"] for item in items),
        "subtotal": sum(item["subtotal"] for item in items),
    }


def order_snapshot(order_id, cart_id, user_id):
    db = get_db()
    order = db.execute(
        "SELECT * FROM orders WHERE id = ? AND cart_id = ? AND user_id = ?",
        (order_id, cart_id, user_id),
    ).fetchone()
    if not order:
        return None
    items = db.execute(
        """
        SELECT product_name, quantity, unit_price, subtotal
        FROM order_items WHERE order_id = ? ORDER BY id
        """,
        (order_id,),
    ).fetchall()
    payment = db.execute(
        "SELECT method, amount, status, paid_at, attempt_count FROM payments WHERE order_id = ?",
        (order_id,),
    ).fetchone()
    result = dict(order)
    result["items"] = [dict(row) for row in items]
    result["payment"] = dict(payment) if payment else None
    return result


def add_notification(db, user_id, cart_id, order_id, title, message):
    db.execute(
        """
        INSERT INTO notifications (user_id, cart_id, order_id, title, message)
        VALUES (?, ?, ?, ?, ?)
        """,
        (user_id, cart_id, order_id, title, message),
    )


def shutter_to_seconds(value):
    fraction = re.fullmatch(r"1/(\d+)s", value)
    if fraction:
        return 1 / int(fraction.group(1))
    return float(value.removesuffix("s"))


def format_rupiah(amount):
    return f"Rp{amount:,.0f}".replace(",", ".")


def api_error(message, status=400):
    return jsonify({"error": message}), status


app = create_app()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "5000")), debug=False)
