const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, test } = require("node:test");
const Database = require("../backend/node_modules/better-sqlite3");

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "moviebook-migration-tests-"));
const databasePath = path.join(temporaryDirectory, "legacy.sqlite");
const legacyDb = new Database(databasePath);
legacyDb.exec(`
  CREATE TABLE movies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    genre TEXT NOT NULL,
    duration INTEGER NOT NULL,
    poster_url TEXT NOT NULL
  );
  CREATE TABLE shows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    movie_id INTEGER NOT NULL REFERENCES movies(id),
    show_time TEXT NOT NULL,
    ticket_price REAL NOT NULL
  );
  CREATE TABLE bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    show_id INTEGER NOT NULL REFERENCES shows(id),
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    total_amount REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE booked_seats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id INTEGER NOT NULL REFERENCES bookings(id),
    show_id INTEGER NOT NULL REFERENCES shows(id),
    seat_number INTEGER NOT NULL,
    UNIQUE (show_id, seat_number)
  );
  INSERT INTO movies (id, title, description, genre, duration, poster_url)
    VALUES (1, 'Existing Movie', 'An existing record.', 'Drama', 100, 'https://example.com/poster.jpg');
  INSERT INTO shows (id, movie_id, show_time, ticket_price)
    VALUES (1, 1, '2026-12-20T19:00:00.000Z', 12.5);
  INSERT INTO bookings (id, show_id, customer_name, customer_email, total_amount)
    VALUES (1, 1, 'Existing Customer', 'existing@example.com', 25);
  INSERT INTO booked_seats (booking_id, show_id, seat_number) VALUES (1, 1, 4);
  INSERT INTO booked_seats (booking_id, show_id, seat_number) VALUES (1, 1, 5);
`);
legacyDb.close();

process.env.MOVIEBOOK_DB_PATH = databasePath;
const migratedDb = require("../backend/db");

after(() => {
  migratedDb.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

test("adds theatre, screen, and pricing schema without changing existing bookings or seats", () => {
  const booking = migratedDb.prepare(`
    SELECT id, customer_name, customer_email, total_amount, status,
           original_amount, discount_amount, final_amount, coupon_id
    FROM bookings WHERE id = 1
  `).get();
  assert.deepEqual(booking, {
    id: 1,
    customer_name: "Existing Customer",
    customer_email: "existing@example.com",
    total_amount: 25,
    status: "CONFIRMED",
    original_amount: 25,
    discount_amount: 0,
    final_amount: 25,
    coupon_id: null,
  });
  assert.deepEqual(migratedDb.prepare(`
    SELECT theatre_name, theatre_location, theatre_address, screen_name
    FROM bookings WHERE id = 1
  `).get(), {
    theatre_name: "MovieBook Cinema",
    theatre_location: "Downtown",
    theatre_address: "1 Main Street",
    screen_name: "Screen 1",
  });

  const seats = migratedDb.prepare("SELECT seat_number FROM booked_seats WHERE booking_id = 1 ORDER BY seat_number").all();
  assert.deepEqual(seats, [{ seat_number: 4 }, { seat_number: 5 }]);
  const legacySeat = migratedDb.prepare(`
    SELECT seat_category, ticket_price FROM booked_seats WHERE booking_id = 1 ORDER BY seat_number LIMIT 1
  `).get();
  assert.deepEqual(legacySeat, { seat_category: "Regular", ticket_price: 12.5 });
  const legacyShow = migratedDb.prepare(`
    SELECT s.screen_id, s.price_regular, s.price_premium, s.price_vip,
           t.name AS theatre_name, sc.capacity
    FROM shows s JOIN screens sc ON sc.id = s.screen_id
    JOIN theatres t ON t.id = sc.theatre_id WHERE s.id = 1
  `).get();
  assert.deepEqual(legacyShow, {
    screen_id: 1,
    price_regular: 12.5,
    price_premium: 12.5,
    price_vip: 12.5,
    theatre_name: "MovieBook Cinema",
    capacity: 40,
  });
  assert.equal(migratedDb.prepare("SELECT COUNT(*) AS count FROM movies").get().count, 1);
  assert.ok(migratedDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'theatres'").get());
  assert.ok(migratedDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'screens'").get());
  assert.ok(migratedDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'coupons'").get());
  assert.ok(migratedDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'watchlist'").get());
});
