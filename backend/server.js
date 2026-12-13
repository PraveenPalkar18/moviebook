const express = require("express");
const cors = require("cors");
const db = require("./db");

const app = express();
const port = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

function parseId(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

app.get("/api/movies", (req, res) => {
  const movies = db.prepare("SELECT * FROM movies ORDER BY id").all();
  res.json(movies);
});

app.get("/api/movies/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Movie ID must be a positive integer." });

  const movie = db.prepare("SELECT * FROM movies WHERE id = ?").get(id);
  if (!movie) return res.status(404).json({ error: "Movie not found." });
  res.json(movie);
});

app.get("/api/movies/:id/shows", (req, res) => {
  const movieId = parseId(req.params.id);
  if (!movieId) return res.status(400).json({ error: "Movie ID must be a positive integer." });
  if (!db.prepare("SELECT id FROM movies WHERE id = ?").get(movieId)) {
    return res.status(404).json({ error: "Movie not found." });
  }

  const shows = db.prepare(`
    SELECT id, movie_id, show_time, ticket_price
    FROM shows
    WHERE movie_id = ?
    ORDER BY show_time
  `).all(movieId);
  res.json(shows);
});

app.get("/api/shows/:id/seats", (req, res) => {
  const showId = parseId(req.params.id);
  if (!showId) return res.status(400).json({ error: "Show ID must be a positive integer." });

  const show = db.prepare(`
    SELECT s.id, s.movie_id, s.show_time, s.ticket_price, m.title AS movie_title
    FROM shows s
    JOIN movies m ON m.id = s.movie_id
    WHERE s.id = ?
  `).get(showId);
  if (!show) return res.status(404).json({ error: "Show not found." });

  const bookedSeats = db.prepare(`
    SELECT seat_number FROM booked_seats WHERE show_id = ? ORDER BY seat_number
  `).all(showId).map((row) => row.seat_number);

  res.json({ show, bookedSeats, totalSeats: 40 });
});

app.post("/api/bookings", (req, res) => {
  const { showId: rawShowId, customerName, customerEmail, seats } = req.body || {};
  const showId = parseId(rawShowId);
  const name = typeof customerName === "string" ? customerName.trim() : "";
  const email = typeof customerEmail === "string" ? customerEmail.trim().toLowerCase() : "";

  if (!showId) return res.status(400).json({ error: "A valid show is required." });
  if (name.length < 2 || name.length > 100) {
    return res.status(400).json({ error: "Name must be between 2 and 100 characters." });
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (!Array.isArray(seats) || seats.length === 0 || seats.length > 40) {
    return res.status(400).json({ error: "Choose between 1 and 40 seats." });
  }

  const normalizedSeats = seats;
  if (
    normalizedSeats.some((seat) => !Number.isInteger(seat) || seat < 1 || seat > 40) ||
    new Set(normalizedSeats).size !== normalizedSeats.length
  ) {
    return res.status(400).json({ error: "Seats must be unique numbers between 1 and 40." });
  }

  const show = db.prepare("SELECT id, ticket_price FROM shows WHERE id = ?").get(showId);
  if (!show) return res.status(404).json({ error: "Show not found." });

  const totalAmount = Number((show.ticket_price * normalizedSeats.length).toFixed(2));
  const insertBooking = db.prepare(`
    INSERT INTO bookings (show_id, customer_name, customer_email, total_amount)
    VALUES (?, ?, ?, ?)
  `);
  const insertSeat = db.prepare(`
    INSERT INTO booked_seats (booking_id, show_id, seat_number) VALUES (?, ?, ?)
  `);

  try {
    const createBooking = db.transaction(() => {
      const { lastInsertRowid: bookingId } = insertBooking.run(showId, name, email, totalAmount);
      normalizedSeats.forEach((seat) => insertSeat.run(bookingId, showId, seat));
      return Number(bookingId);
    });

    const bookingId = createBooking();
    const booking = db.prepare(`
      SELECT b.id, b.show_id, b.customer_name, b.customer_email, b.total_amount, b.created_at,
             s.show_time, s.ticket_price, m.title AS movie_title
      FROM bookings b
      JOIN shows s ON s.id = b.show_id
      JOIN movies m ON m.id = s.movie_id
      WHERE b.id = ?
    `).get(bookingId);

    res.status(201).json({ ...booking, seats: normalizedSeats.sort((a, b) => a - b) });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({ error: "One or more selected seats have just been booked. Please choose again." });
    }
    console.error("Could not create booking:", error);
    res.status(500).json({ error: "Unable to complete booking. Please try again." });
  }
});

app.get("/api/bookings", (req, res) => {
  const email = typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address to search bookings." });
  }

  const bookings = db.prepare(`
    SELECT b.id, b.total_amount, b.created_at, s.show_time, m.title AS movie_title,
           GROUP_CONCAT(bs.seat_number, ',') AS seats
    FROM bookings b
    JOIN shows s ON s.id = b.show_id
    JOIN movies m ON m.id = s.movie_id
    JOIN booked_seats bs ON bs.booking_id = b.id
    WHERE b.customer_email = ?
    GROUP BY b.id
    ORDER BY b.created_at DESC
  `).all(email).map((booking) => ({
    ...booking,
    seats: booking.seats.split(",").map(Number).sort((a, b) => a - b),
  }));

  res.json(bookings);
});

app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ error: "Request body must be valid JSON." });
  }
  console.error("Unexpected server error:", error);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

app.listen(port, () => {
  console.log(`MovieBook API is running at http://localhost:${port}`);
});
