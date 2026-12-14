const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const dataDirectory = path.join(__dirname, "data");
const databasePath = process.env.MOVIEBOOK_DB_PATH || path.join(dataDirectory, "moviebook.sqlite");
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS movies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    genre TEXT NOT NULL,
    duration INTEGER NOT NULL,
    poster_url TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    show_time TEXT NOT NULL,
    ticket_price REAL NOT NULL CHECK (ticket_price > 0)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    show_id INTEGER NOT NULL REFERENCES shows(id),
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    total_amount REAL NOT NULL CHECK (total_amount >= 0),
    status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'CANCELLED')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS booked_seats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    show_id INTEGER NOT NULL REFERENCES shows(id),
    seat_number INTEGER NOT NULL CHECK (seat_number BETWEEN 1 AND 40),
    UNIQUE (show_id, seat_number)
  );
`);

const bookingColumns = db.pragma("table_info(bookings)").map((column) => column.name);
if (!bookingColumns.includes("status")) {
  db.exec("ALTER TABLE bookings ADD COLUMN status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'CANCELLED'))");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS coupons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE COLLATE NOCASE,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('PERCENTAGE', 'FIXED')),
    discount_value REAL NOT NULL CHECK (discount_value > 0),
    expires_at TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS coupon_usages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    coupon_id INTEGER NOT NULL REFERENCES coupons(id) ON DELETE RESTRICT,
    booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('PERCENTAGE', 'FIXED')),
    discount_value REAL NOT NULL CHECK (discount_value > 0),
    original_amount REAL NOT NULL CHECK (original_amount >= 0),
    discount_amount REAL NOT NULL CHECK (discount_amount >= 0),
    final_amount REAL NOT NULL CHECK (final_amount >= 0),
    used_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS watchlist (
    customer_email TEXT NOT NULL,
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (customer_email, movie_id)
  );
`);

if (!bookingColumns.includes("original_amount")) {
  db.exec("ALTER TABLE bookings ADD COLUMN original_amount REAL NOT NULL DEFAULT 0");
}
if (!bookingColumns.includes("discount_amount")) {
  db.exec("ALTER TABLE bookings ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0");
}
if (!bookingColumns.includes("final_amount")) {
  db.exec("ALTER TABLE bookings ADD COLUMN final_amount REAL NOT NULL DEFAULT 0");
}
if (!bookingColumns.includes("coupon_id")) {
  db.exec("ALTER TABLE bookings ADD COLUMN coupon_id INTEGER REFERENCES coupons(id)");
}
db.exec(`
  UPDATE bookings
  SET original_amount = total_amount, final_amount = total_amount
  WHERE original_amount = 0 AND final_amount = 0 AND total_amount > 0
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    review_text TEXT NOT NULL CHECK (length(trim(review_text)) BETWEEN 1 AND 500),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const movieCount = db.prepare("SELECT COUNT(*) AS count FROM movies").get().count;

if (movieCount === 0) {
  const movies = [
    {
      title: "The Last Horizon",
      description: "A daring crew sets out beyond the known stars to find a new home for humanity.",
      genre: "Sci-Fi",
      duration: 132,
      poster_url: "https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=800&q=85",
    },
    {
      title: "Midnight in Paris",
      description: "One unexpected evening turns a quiet Paris visit into a journey through time.",
      genre: "Romance",
      duration: 108,
      poster_url: "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=800&q=85",
    },
    {
      title: "Wildwood",
      description: "A young naturalist discovers a hidden world deep in an ancient forest.",
      genre: "Adventure",
      duration: 119,
      poster_url: "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=800&q=85",
    },
    {
      title: "The Little Things",
      description: "A warm-hearted chef finds a new direction after returning to their hometown.",
      genre: "Drama",
      duration: 101,
      poster_url: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=85",
    },
    {
      title: "Laugh Track",
      description: "Two lifelong friends take on a comedy competition with everything to prove.",
      genre: "Comedy",
      duration: 96,
      poster_url: "https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=800&q=85",
    },
  ];

  const insertMovie = db.prepare(`
    INSERT INTO movies (title, description, genre, duration, poster_url)
    VALUES (@title, @description, @genre, @duration, @poster_url)
  `);
  const insertShow = db.prepare(`
    INSERT INTO shows (movie_id, show_time, ticket_price)
    VALUES (?, ?, ?)
  `);

  const seed = db.transaction(() => {
    movies.forEach((movie, movieIndex) => {
      const { lastInsertRowid: movieId } = insertMovie.run(movie);
      [11, 15, 19].forEach((hour, showIndex) => {
        const showDate = new Date();
        showDate.setDate(showDate.getDate() + showIndex + 1);
        showDate.setHours(hour, 0, 0, 0);
        insertShow.run(movieId, showDate.toISOString(), 10 + movieIndex * 1.5);
      });
    });
  });

  seed();
}

module.exports = db;
