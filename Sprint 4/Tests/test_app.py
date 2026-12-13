import os
import sqlite3
import tempfile
import unittest

from app import create_app


class SprintThreeFlowTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.app = create_app({
            "TESTING": True,
            "SECRET_KEY": "test-key",
            "DATABASE": os.path.join(self.temp_dir.name, "test.sqlite"),
        })
        self.client = self.app.test_client()
        self.client.get("/")
        self.register_user(self.client, "Pembeli Demo", "pembeli@example.test", "password-demo")

    def tearDown(self):
        self.temp_dir.cleanup()

    def request_json(self, client, method, path, payload=None, include_csrf=True):
        headers = {}
        if include_csrf:
            with client.session_transaction() as browser_session:
                token = browser_session.get("_csrf_token")
            if token:
                headers["X-CSRF-Token"] = token
        return client.open(path, method=method, json=payload, headers=headers)

    def register_user(self, client, name, email, password):
        client.get("/")
        return self.request_json(client, "POST", "/api/auth/register", {
            "name": name,
            "email": email,
            "password": password,
        })

    def checkout_order(self, client=None):
        client = client or self.client
        self.request_json(client, "POST", "/api/cart/items", {"product_id": 1, "quantity": 2})
        response = self.request_json(client, "POST", "/api/checkout", {
            "name": "Pembeli Demo",
            "phone": "081234567890",
            "address": "Jalan Contoh Nomor 10",
            "city": "Bandung",
            "shipping": "Reguler",
        })
        self.assertEqual(response.status_code, 201)
        return response.get_json()

    def test_auth_screen_and_shop_api_require_login(self):
        client = self.app.test_client()
        page = client.get("/")
        self.assertEqual(page.status_code, 200)
        self.assertIn(b"Masuk", page.data)
        self.assertIn(b"Daftar", page.data)
        self.assertNotIn(b"Lensa Kawan M1", page.data)
        self.assertEqual(client.get("/api/auth/session").get_json()["user"], None)
        self.assertEqual(client.get("/api/products").status_code, 401)
        self.assertEqual(client.get("/api/cart").status_code, 401)
        self.assertEqual(client.get("/api/notifications").status_code, 401)
        denied = self.request_json(client, "POST", "/api/cart/items", {"product_id": 1})
        self.assertEqual(denied.status_code, 401)

    def test_registration_validates_email_duplicate_and_hashes_password(self):
        client = self.app.test_client()
        response = self.register_user(client, "Akun Baru", "Baru@Example.test", "secret-password")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()["user"]["name"], "Akun Baru")

        db = sqlite3.connect(self.app.config["DATABASE"])
        try:
            password_hash = db.execute(
                "SELECT password_hash FROM users WHERE email = ?",
                ("baru@example.test",),
            ).fetchone()[0]
        finally:
            db.close()
        self.assertNotEqual(password_hash, "secret-password")
        self.assertTrue(password_hash.startswith("scrypt:"))

        duplicate = self.request_json(client, "POST", "/api/auth/register", {
            "name": "Nama Lain",
            "email": "BARU@example.test",
            "password": "another-password",
        })
        invalid_email = self.request_json(client, "POST", "/api/auth/register", {
            "name": "Email Salah",
            "email": "bukan-email",
            "password": "secret-password",
        })
        weak_password = self.request_json(client, "POST", "/api/auth/register", {
            "name": "Kata Sandi",
            "email": "weak@example.test",
            "password": "short",
        })
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(invalid_email.status_code, 400)
        self.assertEqual(weak_password.status_code, 400)

    def test_login_logout_and_csrf_protection(self):
        client = self.app.test_client()
        client.get("/")
        no_csrf = self.request_json(
            client, "POST", "/api/auth/login",
            {"email": "pembeli@example.test", "password": "password-demo"},
            include_csrf=False,
        )
        self.assertEqual(no_csrf.status_code, 403)

        with client.session_transaction() as browser_session:
            pre_login_csrf = browser_session["_csrf_token"]
        wrong_password = self.request_json(client, "POST", "/api/auth/login", {
            "email": "pembeli@example.test",
            "password": "wrong-password",
        })
        self.assertEqual(wrong_password.status_code, 401)
        login = self.request_json(client, "POST", "/api/auth/login", {
            "email": "PEMBELI@example.test",
            "password": "password-demo",
        })
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.get_json()["user"]["name"], "Pembeli Demo")
        session_cookie = login.headers["Set-Cookie"]
        replay_cookie = client.get_cookie(self.app.config["SESSION_COOKIE_NAME"]).value
        self.assertIn("HttpOnly", session_cookie)
        self.assertIn("SameSite=Lax", session_cookie)
        self.assertIn("Expires=", session_cookie)
        stale_csrf = client.post(
            "/api/cart/items",
            json={"product_id": 1},
            headers={"X-CSRF-Token": pre_login_csrf},
        )
        self.assertEqual(stale_csrf.status_code, 403)
        self.assertEqual(client.get("/api/products").status_code, 200)

        logout = self.request_json(client, "POST", "/api/auth/logout", {})
        self.assertEqual(logout.status_code, 200)
        self.assertEqual(client.get("/api/products").status_code, 401)
        self.assertEqual(client.get("/api/cart").status_code, 401)
        client.set_cookie(self.app.config["SESSION_COOKIE_NAME"], replay_cookie)
        self.assertEqual(client.get("/api/products").status_code, 401)

    def test_homepage_and_frontend_assets_are_served(self):
        page = self.client.get("/")
        javascript = self.client.get("/static/app.js")
        stylesheet = self.client.get("/static/styles.css")
        self.assertEqual(page.status_code, 200)
        self.assertIn(b"Jelajahi koleksi", page.data)
        self.assertEqual(javascript.status_code, 200)
        self.assertIn(b"setupViewer", javascript.data)
        self.assertEqual(stylesheet.status_code, 200)
        javascript.close()
        stylesheet.close()

    def test_simulator_checks_camera_limits(self):
        valid = self.request_json(self.client, "POST", "/api/products/1/simulate", {
            "iso": 100, "aperture": 5.6, "shutter": "1/125s",
        })
        invalid = self.request_json(self.client, "POST", "/api/products/1/simulate", {
            "iso": 99999, "aperture": 5.6, "shutter": "1/125s",
        })
        self.assertEqual(valid.status_code, 200)
        self.assertEqual(valid.get_json()["exposure"], "Seimbang")
        self.assertEqual(invalid.status_code, 400)

    def test_successful_payment_decrements_stock_and_notifies(self):
        order = self.checkout_order()
        payment = self.request_json(self.client, "POST", f"/api/orders/{order['id']}/pay", {
            "method": "QRIS", "outcome": "success",
        })
        self.assertEqual(payment.status_code, 200)
        self.assertEqual(payment.get_json()["status"], "diproses")
        self.assertEqual(payment.get_json()["payment"]["status"], "sukses")
        product = self.client.get("/api/products/1").get_json()
        self.assertEqual(product["stock"], 6)
        notifications = self.client.get("/api/notifications").get_json()
        self.assertEqual(notifications["unread"], 2)

    def test_failed_payment_keeps_stock_and_can_be_retried(self):
        order = self.checkout_order()
        failed = self.request_json(self.client, "POST", f"/api/orders/{order['id']}/pay", {
            "method": "DANA", "outcome": "failure",
        }).get_json()
        self.assertEqual(failed["status"], "pembayaran_gagal")
        self.assertEqual(self.client.get("/api/products/1").get_json()["stock"], 8)

        paid = self.request_json(self.client, "POST", f"/api/orders/{order['id']}/pay", {
            "method": "Transfer Bank", "outcome": "success",
        }).get_json()
        self.assertEqual(paid["status"], "diproses")
        self.assertEqual(paid["payment"]["attempt_count"], 2)
        self.assertEqual(self.client.get("/api/products/1").get_json()["stock"], 6)

    def test_payment_rechecks_stock_after_checkout(self):
        first_order = self.checkout_order()
        second_client = self.app.test_client()
        self.register_user(second_client, "Pembeli Kedua", "kedua@example.test", "password-kedua")
        self.request_json(second_client, "POST", "/api/cart/items", {"product_id": 1, "quantity": 8})
        second_order = self.request_json(second_client, "POST", "/api/checkout", {
            "name": "Pembeli Kedua",
            "phone": "081234567891",
            "address": "Jalan Contoh Nomor 11",
            "city": "Bandung",
            "shipping": "Reguler",
        }).get_json()
        second_payment = self.request_json(second_client, "POST", f"/api/orders/{second_order['id']}/pay", {
            "method": "QRIS", "outcome": "success",
        })
        self.assertEqual(second_payment.status_code, 200)

        first_payment = self.request_json(self.client, "POST", f"/api/orders/{first_order['id']}/pay", {
            "method": "QRIS", "outcome": "success",
        })
        self.assertEqual(first_payment.status_code, 409)
        self.assertEqual(self.client.get("/api/products/1").get_json()["stock"], 0)

    def test_cart_and_orders_are_scoped_to_account(self):
        order = self.checkout_order()
        other_client = self.app.test_client()
        self.register_user(other_client, "Pengguna Lain", "lain@example.test", "password-lain")
        self.assertEqual(other_client.get("/api/cart").get_json()["items"], [])
        self.assertEqual(other_client.get(f"/api/orders/{order['id']}").status_code, 404)
        self.assertEqual(other_client.get("/api/notifications").get_json()["items"], [])

    def test_existing_database_gets_auth_owner_columns(self):
        legacy_path = os.path.join(self.temp_dir.name, "legacy.sqlite")
        legacy_db = sqlite3.connect(legacy_path)
        legacy_db.executescript("""
            CREATE TABLE orders (id TEXT PRIMARY KEY, cart_id TEXT NOT NULL);
            CREATE TABLE notifications (
                id INTEGER PRIMARY KEY,
                cart_id TEXT NOT NULL,
                order_id TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
        """)
        legacy_db.close()
        create_app({
            "TESTING": True,
            "SECRET_KEY": "migration-test",
            "DATABASE": legacy_path,
        })
        migrated_db = sqlite3.connect(legacy_path)
        try:
            orders_columns = {row[1] for row in migrated_db.execute("PRAGMA table_info(orders)")}
            notification_columns = {
                row[1] for row in migrated_db.execute("PRAGMA table_info(notifications)")
            }
        finally:
            migrated_db.close()
        self.assertIn("user_id", orders_columns)
        self.assertIn("user_id", notification_columns)

    def test_checkout_rejects_empty_cart(self):
        response = self.request_json(self.client, "POST", "/api/checkout", {
            "name": "Pembeli Demo",
            "phone": "081234567890",
            "address": "Jalan Contoh Nomor 10",
            "city": "Bandung",
            "shipping": "Reguler",
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn("kosong", response.get_json()["error"])


if __name__ == "__main__":
    unittest.main()
