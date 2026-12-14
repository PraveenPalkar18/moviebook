const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const dataDirectory = path.join(__dirname, "data");
const databasePath = process.env.MOVIEBOOK_DB_PATH || path.join(dataDirectory, "moviebook.sqlite");
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS theatres (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    location TEXT NOT NULL,
    address TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS screens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    theatre_id INTEGER NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 300),
    UNIQUE (theatre_id, name)
  );

  CREATE TABLE IF NOT EXISTS screen_seats (
    screen_id INTEGER NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
    seat_number INTEGER NOT NULL CHECK (seat_number > 0),
    category TEXT NOT NULL CHECK (category IN ('Regular', 'Premium', 'VIP')),
    PRIMARY KEY (screen_id, seat_number)
  );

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
    ticket_price REAL NOT NULL CHECK (ticket_price > 0),
    screen_id INTEGER REFERENCES screens(id),
    price_regular REAL,
    price_premium REAL,
    price_vip REAL
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    show_id INTEGER NOT NULL REFERENCES shows(id),
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    total_amount REAL NOT NULL CHECK (total_amount >= 0),
    status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'CANCELLED')),
    theatre_name TEXT,
    theatre_location TEXT,
    theatre_address TEXT,
    screen_name TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS booked_seats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    show_id INTEGER NOT NULL REFERENCES shows(id),
    seat_number INTEGER NOT NULL CHECK (seat_number > 0),
    seat_category TEXT NOT NULL DEFAULT 'Regular' CHECK (seat_category IN ('Regular', 'Premium', 'VIP')),
    ticket_price REAL NOT NULL DEFAULT 0 CHECK (ticket_price >= 0),
    UNIQUE (show_id, seat_number)
  );
`);

const showColumns = db.pragma("table_info(shows)").map((column) => column.name);
if (!showColumns.includes("screen_id")) db.exec("ALTER TABLE shows ADD COLUMN screen_id INTEGER REFERENCES screens(id)");
if (!showColumns.includes("price_regular")) db.exec("ALTER TABLE shows ADD COLUMN price_regular REAL");
if (!showColumns.includes("price_premium")) db.exec("ALTER TABLE shows ADD COLUMN price_premium REAL");
if (!showColumns.includes("price_vip")) db.exec("ALTER TABLE shows ADD COLUMN price_vip REAL");

const existingTheatre = db.prepare("SELECT id FROM theatres ORDER BY id LIMIT 1").get();
const defaultTheatreId = existingTheatre
  ? existingTheatre.id
  : Number(db.prepare("INSERT INTO theatres (name, location, address) VALUES (?, ?, ?)").run(
    "MovieBook Cinema",
    "Downtown",
    "1 Main Street",
  ).lastInsertRowid);

const movieIdsBeforeSeeding = db.prepare("SELECT id FROM movies ORDER BY id").all().map(({ id }) => id);
const insertScreen = db.prepare(`
  INSERT OR IGNORE INTO screens (theatre_id, name, capacity) VALUES (?, ?, 40)
`);
movieIdsBeforeSeeding.forEach((movieId, index) => {
  insertScreen.run(defaultTheatreId, `Screen ${index + 1}`);
});
if (!movieIdsBeforeSeeding.length) insertScreen.run(defaultTheatreId, "Screen 1");

const defaultScreens = db.prepare(`
  SELECT id, name FROM screens WHERE theatre_id = ? ORDER BY id
`).all(defaultTheatreId);
const screenByName = new Map(defaultScreens.map((screen) => [screen.name, screen.id]));
const screensByMovie = new Map(movieIdsBeforeSeeding.map((movieId, index) => [
  movieId,
  screenByName.get(`Screen ${index + 1}`),
]));
const existingShows = db.prepare("SELECT id, movie_id, ticket_price, screen_id FROM shows").all();
const assignLegacyShow = db.prepare(`
  UPDATE shows
  SET screen_id = ?, price_regular = COALESCE(price_regular, ticket_price),
      price_premium = COALESCE(price_premium, ticket_price), price_vip = COALESCE(price_vip, ticket_price)
  WHERE id = ?
`);
existingShows.forEach((show) => {
  const screenId = show.screen_id || screensByMovie.get(show.movie_id) || defaultScreens[0].id;
  assignLegacyShow.run(screenId, show.id);
});

const seatCounts = db.prepare("SELECT screen_id, COUNT(*) AS count FROM screen_seats GROUP BY screen_id").all();
const populatedScreens = new Set(seatCounts.map(({ screen_id }) => screen_id));
const insertScreenSeat = db.prepare("INSERT INTO screen_seats (screen_id, seat_number, category) VALUES (?, ?, ?)");
db.prepare("SELECT id, capacity FROM screens").all().forEach(({ id, capacity }) => {
  if (populatedScreens.has(id)) return;
  const regularEnd = Math.ceil(capacity * 0.6);
  const premiumEnd = Math.ceil(capacity * 0.85);
  for (let seatNumber = 1; seatNumber <= capacity; seatNumber += 1) {
    const category = seatNumber <= regularEnd ? "Regular" : seatNumber <= premiumEnd ? "Premium" : "VIP";
    insertScreenSeat.run(id, seatNumber, category);
  }
});

const bookedSeatColumns = db.pragma("table_info(booked_seats)").map((column) => column.name);
const bookedSeatsDefinition = db.prepare(`
  SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'booked_seats'
`).get().sql;
if (
  !bookedSeatColumns.includes("seat_category") ||
  !bookedSeatColumns.includes("ticket_price") ||
  /BETWEEN\s+1\s+AND\s+40/i.test(bookedSeatsDefinition)
) {
  const migrateBookedSeats = db.transaction(() => {
    const hasCategory = bookedSeatColumns.includes("seat_category");
    const hasPrice = bookedSeatColumns.includes("ticket_price");
    db.exec(`
      ALTER TABLE booked_seats RENAME TO booked_seats_legacy;
      CREATE TABLE booked_seats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        show_id INTEGER NOT NULL REFERENCES shows(id),
        seat_number INTEGER NOT NULL CHECK (seat_number > 0),
        seat_category TEXT NOT NULL DEFAULT 'Regular' CHECK (seat_category IN ('Regular', 'Premium', 'VIP')),
        ticket_price REAL NOT NULL DEFAULT 0 CHECK (ticket_price >= 0),
        UNIQUE (show_id, seat_number)
      );
    `);
    const categorySelect = hasCategory ? "bs.seat_category" : "'Regular'";
    const priceSelect = hasPrice ? "bs.ticket_price" : "s.ticket_price";
    db.exec(`
      INSERT INTO booked_seats (id, booking_id, show_id, seat_number, seat_category, ticket_price)
      SELECT bs.id, bs.booking_id, bs.show_id, bs.seat_number, ${categorySelect}, ${priceSelect}
      FROM booked_seats_legacy bs
      JOIN shows s ON s.id = bs.show_id;
      DROP TABLE booked_seats_legacy;
    `);
  });
  migrateBookedSeats();
}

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
if (!bookingColumns.includes("theatre_name")) db.exec("ALTER TABLE bookings ADD COLUMN theatre_name TEXT");
if (!bookingColumns.includes("theatre_location")) db.exec("ALTER TABLE bookings ADD COLUMN theatre_location TEXT");
if (!bookingColumns.includes("theatre_address")) db.exec("ALTER TABLE bookings ADD COLUMN theatre_address TEXT");
if (!bookingColumns.includes("screen_name")) db.exec("ALTER TABLE bookings ADD COLUMN screen_name TEXT");
db.exec(`
  UPDATE bookings
  SET original_amount = total_amount, final_amount = total_amount
  WHERE original_amount = 0 AND final_amount = 0 AND total_amount > 0
`);
db.exec(`
  UPDATE bookings
  SET theatre_name = (
        SELECT t.name FROM shows s JOIN screens sc ON sc.id = s.screen_id
        JOIN theatres t ON t.id = sc.theatre_id WHERE s.id = bookings.show_id
      ),
      theatre_location = (
        SELECT t.location FROM shows s JOIN screens sc ON sc.id = s.screen_id
        JOIN theatres t ON t.id = sc.theatre_id WHERE s.id = bookings.show_id
      ),
      theatre_address = (
        SELECT t.address FROM shows s JOIN screens sc ON sc.id = s.screen_id
        JOIN theatres t ON t.id = sc.theatre_id WHERE s.id = bookings.show_id
      ),
      screen_name = (
        SELECT sc.name FROM shows s JOIN screens sc ON sc.id = s.screen_id
        WHERE s.id = bookings.show_id
      )
  WHERE theatre_name IS NULL OR theatre_location IS NULL OR theatre_address IS NULL OR screen_name IS NULL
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
  movies.forEach((movie) => insertMovie.run(movie));
}

const movieIds = db.prepare("SELECT id FROM movies ORDER BY id").all().map(({ id }) => id);
movieIds.forEach((movieId, index) => insertScreen.run(defaultTheatreId, `Screen ${index + 1}`));
const screenIds = db.prepare("SELECT id FROM screens WHERE theatre_id = ? ORDER BY id").all(defaultTheatreId);
const screensWithSeats = new Set(
  db.prepare("SELECT DISTINCT screen_id FROM screen_seats").all().map(({ screen_id }) => screen_id),
);
screenIds.forEach(({ id }) => {
  if (screensWithSeats.has(id)) return;
  const capacity = db.prepare("SELECT capacity FROM screens WHERE id = ?").get(id).capacity;
  const regularEnd = Math.ceil(capacity * 0.6);
  const premiumEnd = Math.ceil(capacity * 0.85);
  for (let seatNumber = 1; seatNumber <= capacity; seatNumber += 1) {
    const category = seatNumber <= regularEnd ? "Regular" : seatNumber <= premiumEnd ? "Premium" : "VIP";
    insertScreenSeat.run(id, seatNumber, category);
  }
});
const insertShow = db.prepare(`
  INSERT INTO shows (movie_id, show_time, ticket_price, screen_id, price_regular, price_premium, price_vip)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);
if (movieCount === 0) {
  movieIds.forEach((movieId, movieIndex) => {
    const screenId = screenIds[movieIndex]?.id || screenIds[0].id;
    [11, 15, 19].forEach((hour, showIndex) => {
      const showDate = new Date();
      showDate.setDate(showDate.getDate() + showIndex + 1);
      showDate.setHours(hour, 0, 0, 0);
      const price = 10 + movieIndex * 1.5;
      insertShow.run(movieId, showDate.toISOString(), price, screenId, price, price, price);
    });
  });
}

module.exports = db;
