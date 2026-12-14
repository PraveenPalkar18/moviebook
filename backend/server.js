const express = require("express");
const cors = require("cors");
const { createHmac, randomBytes, timingSafeEqual } = require("node:crypto");
const db = require("./db");

const app = express();
const port = process.env.PORT || 3001;
const adminTokenSecret = process.env.ADMIN_TOKEN_SECRET || randomBytes(32).toString("hex");
const adminTokenLifetime = 8 * 60 * 60 * 1000;

app.use(cors());
app.use(express.json());

function parseId(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

const movieRatingFields = `
  m.*,
  (SELECT ROUND(AVG(r.rating), 1)
   FROM reviews r
   JOIN bookings b ON b.id = r.booking_id
   JOIN shows s ON s.id = b.show_id
   WHERE s.movie_id = m.id) AS average_rating,
  (SELECT COUNT(*)
   FROM reviews r
   JOIN bookings b ON b.id = r.booking_id
   JOIN shows s ON s.id = b.show_id
   WHERE s.movie_id = m.id) AS review_count
`;

app.get("/api/movies", (req, res) => {
  const movies = db.prepare(`
    SELECT ${movieRatingFields}
    FROM movies m
    ORDER BY m.id
  `).all();
  res.json(movies);
});

app.get("/api/movies/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Movie ID must be a positive integer." });

  const movie = db.prepare(`
    SELECT ${movieRatingFields}
    FROM movies m
    WHERE m.id = ?
  `).get(id);
  if (!movie) return res.status(404).json({ error: "Movie not found." });
  res.json(movie);
});

app.get("/api/movies/:id/reviews", (req, res) => {
  const movieId = parseId(req.params.id);
  if (!movieId) return res.status(400).json({ error: "Movie ID must be a positive integer." });
  if (!db.prepare("SELECT id FROM movies WHERE id = ?").get(movieId)) {
    return res.status(404).json({ error: "Movie not found." });
  }

  const reviews = db.prepare(`
    SELECT r.id, r.rating, r.review_text, r.created_at, b.customer_name
    FROM reviews r
    JOIN bookings b ON b.id = r.booking_id
    JOIN shows s ON s.id = b.show_id
    WHERE s.movie_id = ?
    ORDER BY r.created_at DESC, r.id DESC
  `).all(movieId);
  const summary = db.prepare(`
    SELECT ROUND(AVG(r.rating), 1) AS average_rating, COUNT(r.id) AS review_count
    FROM reviews r
    JOIN bookings b ON b.id = r.booking_id
    JOIN shows s ON s.id = b.show_id
    WHERE s.movie_id = ?
  `).get(movieId);
  const ratingBreakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  db.prepare(`
    SELECT r.rating, COUNT(*) AS count
    FROM reviews r
    JOIN bookings b ON b.id = r.booking_id
    JOIN shows s ON s.id = b.show_id
    WHERE s.movie_id = ?
    GROUP BY r.rating
  `).all(movieId).forEach(({ rating, count }) => {
    ratingBreakdown[rating] = count;
  });

  res.json({ reviews, ...summary, rating_breakdown: ratingBreakdown });
});

app.post("/api/reviews", (req, res) => {
  const { bookingId: rawBookingId, movieId: rawMovieId, email: rawEmail, rating, review: rawReview } = req.body || {};
  const bookingId = parseId(rawBookingId);
  const movieId = parseId(rawMovieId);
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  const review = typeof rawReview === "string" ? rawReview.trim() : "";

  if (!bookingId) return res.status(400).json({ error: "Enter a valid booking ID." });
  if (!movieId) return res.status(400).json({ error: "Select a valid movie." });
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter the email address used for the booking." });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: "Choose a rating from 1 to 5 stars." });
  }
  if (review.length < 3 || review.length > 500) {
    return res.status(400).json({ error: "Review must be between 3 and 500 characters." });
  }

  try {
    const createReview = db.transaction(() => {
      const booking = db.prepare(`
        SELECT b.id, b.status, b.customer_name, s.show_time, m.duration
        FROM bookings b
        JOIN shows s ON s.id = b.show_id
        JOIN movies m ON m.id = s.movie_id
        WHERE b.id = ? AND s.movie_id = ? AND LOWER(b.customer_email) = ?
      `).get(bookingId, movieId, email);

      if (!booking) return { statusCode: 404, error: "No booking found for that ID, email and movie." };
      if (booking.status !== "CONFIRMED") {
        return { statusCode: 409, error: "Only confirmed bookings can be reviewed." };
      }

      const showEnd = Date.parse(booking.show_time) + booking.duration * 60 * 1000;
      if (!Number.isFinite(showEnd) || showEnd > Date.now()) {
        return { statusCode: 409, error: "You can review this movie after your show has finished." };
      }
      if (db.prepare("SELECT id FROM reviews WHERE booking_id = ?").get(bookingId)) {
        return { statusCode: 409, error: "This booking has already submitted a review." };
      }

      const { lastInsertRowid } = db.prepare(`
        INSERT INTO reviews (booking_id, rating, review_text) VALUES (?, ?, ?)
      `).run(bookingId, rating, review);
      const createdAt = db.prepare("SELECT created_at FROM reviews WHERE id = ?").get(lastInsertRowid).created_at;
      return {
        statusCode: 201,
        review: {
          id: Number(lastInsertRowid),
          rating,
          review_text: review,
          created_at: createdAt,
          customer_name: booking.customer_name,
        },
      };
    });

    const result = createReview();
    if (result.error) return res.status(result.statusCode).json({ error: result.error });
    res.status(result.statusCode).json(result.review);
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({ error: "This booking has already submitted a review." });
    }
    console.error("Could not create movie review:", error);
    res.status(500).json({ error: "Unable to submit review. Please try again." });
  }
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

app.get("/api/recommendations", (req, res) => {
  const rawEmail = req.query.email;
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (rawEmail !== undefined && (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return res.status(400).json({ error: "Enter a valid booking email to personalize recommendations." });
  }

  const movies = db.prepare(`
    SELECT ${movieRatingFields},
           (SELECT COUNT(*)
            FROM bookings b
            JOIN shows s ON s.id = b.show_id
            WHERE s.movie_id = m.id AND b.status = 'CONFIRMED') AS booking_count
    FROM movies m
  `).all();
  const history = email ? db.prepare(`
    SELECT m.id, m.genre, COUNT(b.id) AS booking_count
    FROM bookings b
    JOIN shows s ON s.id = b.show_id
    JOIN movies m ON m.id = s.movie_id
    WHERE LOWER(b.customer_email) = ? AND b.status = 'CONFIRMED'
    GROUP BY m.id
  `).all(email) : [];

  if (!history.length) {
    const popular = movies
      .map((movie) => ({
        ...movie,
        recommendation_reason: movie.booking_count > 0 ? "Popular with moviegoers" : "Popular pick",
      }))
      .sort((first, second) =>
        second.booking_count - first.booking_count ||
        (second.average_rating || 0) - (first.average_rating || 0) ||
        first.title.localeCompare(second.title)
      )
      .slice(0, 4);
    return res.json({
      personalized: false,
      message: "Popular movies are shown until you have booking history.",
      recommendations: popular,
    });
  }

  const bookedMovieIds = new Set(history.map((item) => item.id));
  const genreCounts = new Map();
  let totalBookings = 0;
  history.forEach((item) => {
    genreCounts.set(item.genre, (genreCounts.get(item.genre) || 0) + item.booking_count);
    totalBookings += item.booking_count;
  });
  const candidates = movies.filter((movie) => !bookedMovieIds.has(movie.id));
  const maxPopularity = Math.max(0, ...candidates.map((movie) => movie.booking_count));
  const recommendations = candidates
    .map((movie) => {
      const genreAffinity = (genreCounts.get(movie.genre) || 0) / totalBookings;
      const ratingScore = (movie.average_rating ?? 3.5) / 5;
      const popularityScore = maxPopularity ? movie.booking_count / maxPopularity : 0;
      const score = genreAffinity * 0.6 + ratingScore * 0.3 + popularityScore * 0.1;
      const reason = genreAffinity
        ? `Because you booked ${movie.genre} movies`
        : movie.average_rating >= 4
          ? "Highly rated"
          : "Popular with moviegoers";
      return {
        ...movie,
        recommendation_score: Number(score.toFixed(4)),
        recommendation_reason: reason,
      };
    })
    .sort((first, second) =>
      second.recommendation_score - first.recommendation_score ||
      (second.average_rating || 0) - (first.average_rating || 0) ||
      first.title.localeCompare(second.title)
    )
    .slice(0, 4);

  res.json({
    personalized: true,
    message: recommendations.length
      ? "Recommendations use your confirmed bookings, preferred genres and movie ratings."
      : "You have booked all currently available movies.",
    recommendations,
  });
});

function validateCustomerEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

app.get("/api/watchlist", (req, res) => {
  const email = validateCustomerEmail(req.query.email);
  if (!email) return res.status(400).json({ error: "Enter a valid email address to view your watchlist." });

  const movies = db.prepare(`
    SELECT ${movieRatingFields}, w.created_at AS added_at
    FROM watchlist w
    JOIN movies m ON m.id = w.movie_id
    WHERE w.customer_email = ?
    ORDER BY w.created_at DESC, m.title
  `).all(email);
  res.json(movies);
});

app.post("/api/watchlist", (req, res) => {
  const email = validateCustomerEmail(req.body?.email);
  const movieId = parseId(req.body?.movieId);
  if (!email) return res.status(400).json({ error: "Enter a valid email address to save favourites." });
  if (!movieId) return res.status(400).json({ error: "Select a valid movie." });
  if (!db.prepare("SELECT id FROM movies WHERE id = ?").get(movieId)) {
    return res.status(404).json({ error: "Movie not found." });
  }

  const result = db.prepare(`
    INSERT OR IGNORE INTO watchlist (customer_email, movie_id) VALUES (?, ?)
  `).run(email, movieId);
  res.status(result.changes ? 201 : 200).json({ added: Boolean(result.changes) });
});

app.delete("/api/watchlist/:movieId", (req, res) => {
  const email = validateCustomerEmail(req.query.email);
  const movieId = parseId(req.params.movieId);
  if (!email) return res.status(400).json({ error: "Enter a valid email address to update your watchlist." });
  if (!movieId) return res.status(400).json({ error: "Select a valid movie." });

  db.prepare("DELETE FROM watchlist WHERE customer_email = ? AND movie_id = ?").run(email, movieId);
  res.status(204).end();
});

function normalizeCouponCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(code) ? code : "";
}

function getCouponError(coupon) {
  if (!coupon) return { statusCode: 404, error: "Coupon code was not found." };
  if (!coupon.is_active) return { statusCode: 409, error: "This coupon is inactive." };
  if (coupon.expires_at && Date.parse(coupon.expires_at) <= Date.now()) {
    return { statusCode: 409, error: "This coupon has expired." };
  }
  return null;
}

function calculateDiscount(coupon, originalAmount) {
  const rawDiscount = coupon.discount_type === "PERCENTAGE"
    ? originalAmount * coupon.discount_value / 100
    : coupon.discount_value;
  const discountAmount = Math.min(originalAmount, Math.round(rawDiscount * 100) / 100);
  return {
    original_amount: originalAmount,
    discount_amount: discountAmount,
    final_amount: Math.round((originalAmount - discountAmount) * 100) / 100,
  };
}

app.post("/api/coupons/validate", (req, res) => {
  const code = normalizeCouponCode(req.body?.code);
  const originalAmount = req.body?.amount;
  if (!code) return res.status(400).json({ error: "Enter a valid coupon code." });
  if (!Number.isFinite(originalAmount) || originalAmount <= 0 || originalAmount > 1000000) {
    return res.status(400).json({ error: "Booking amount must be greater than 0 and no more than 1000000." });
  }

  const coupon = db.prepare("SELECT * FROM coupons WHERE code = ?").get(code);
  const couponError = getCouponError(coupon);
  if (couponError) return res.status(couponError.statusCode).json({ error: couponError.error });

  res.json({ code: coupon.code, ...calculateDiscount(coupon, Math.round(originalAmount * 100) / 100) });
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
  const { showId: rawShowId, customerName, customerEmail, seats, couponCode: rawCouponCode } = req.body || {};
  const showId = parseId(rawShowId);
  const name = typeof customerName === "string" ? customerName.trim() : "";
  const email = validateCustomerEmail(customerEmail);
  const hasCouponCode = rawCouponCode !== undefined && rawCouponCode !== null && rawCouponCode !== "";
  const couponCode = hasCouponCode ? normalizeCouponCode(rawCouponCode) : "";

  if (!showId) return res.status(400).json({ error: "A valid show is required." });
  if (name.length < 2 || name.length > 100) {
    return res.status(400).json({ error: "Name must be between 2 and 100 characters." });
  }
  if (!email) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (hasCouponCode && !couponCode) return res.status(400).json({ error: "Enter a valid coupon code." });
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

  const originalAmount = Number((show.ticket_price * normalizedSeats.length).toFixed(2));
  const insertBooking = db.prepare(`
    INSERT INTO bookings (
      show_id, customer_name, customer_email, total_amount,
      original_amount, discount_amount, final_amount, coupon_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertSeat = db.prepare(`
    INSERT INTO booked_seats (booking_id, show_id, seat_number) VALUES (?, ?, ?)
  `);

  try {
    const createBooking = db.transaction(() => {
      let coupon = null;
      let amounts = { original_amount: originalAmount, discount_amount: 0, final_amount: originalAmount };
      if (couponCode) {
        coupon = db.prepare("SELECT * FROM coupons WHERE code = ?").get(couponCode);
        const couponError = getCouponError(coupon);
        if (couponError) return { error: couponError.error, statusCode: couponError.statusCode };
        amounts = calculateDiscount(coupon, originalAmount);
      }

      const { lastInsertRowid: bookingId } = insertBooking.run(
        showId,
        name,
        email,
        amounts.final_amount,
        amounts.original_amount,
        amounts.discount_amount,
        amounts.final_amount,
        coupon?.id ?? null,
      );
      normalizedSeats.forEach((seat) => insertSeat.run(bookingId, showId, seat));
      if (coupon) {
        db.prepare(`
          INSERT INTO coupon_usages (
            coupon_id, booking_id, code, discount_type, discount_value,
            original_amount, discount_amount, final_amount
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          coupon.id,
          bookingId,
          coupon.code,
          coupon.discount_type,
          coupon.discount_value,
          amounts.original_amount,
          amounts.discount_amount,
          amounts.final_amount,
        );
      }
      return { bookingId: Number(bookingId) };
    });

    const result = createBooking();
    if (result.error) return res.status(result.statusCode).json({ error: result.error });
    const booking = db.prepare(`
      SELECT b.id, b.show_id, b.customer_name, b.customer_email, b.total_amount, b.status, b.created_at,
             b.original_amount, b.discount_amount, b.final_amount, cu.code AS coupon_code,
             s.show_time, s.ticket_price, m.title AS movie_title
      FROM bookings b
      JOIN shows s ON s.id = b.show_id
      JOIN movies m ON m.id = s.movie_id
      LEFT JOIN coupon_usages cu ON cu.booking_id = b.id
      WHERE b.id = ?
    `).get(result.bookingId);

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
    SELECT b.id, b.total_amount, b.original_amount, b.discount_amount, b.final_amount,
           cu.code AS coupon_code, b.status, b.created_at, s.show_time, m.title AS movie_title,
           GROUP_CONCAT(bs.seat_number, ',') AS seats
    FROM bookings b
    JOIN shows s ON s.id = b.show_id
    JOIN movies m ON m.id = s.movie_id
    JOIN booked_seats bs ON bs.booking_id = b.id
    LEFT JOIN coupon_usages cu ON cu.booking_id = b.id
    WHERE b.customer_email = ?
    GROUP BY b.id
    ORDER BY b.created_at DESC
  `).all(email).map((booking) => ({
    ...booking,
    seats: booking.seats.split(",").map(Number).sort((a, b) => a - b),
  }));

  res.json(bookings);
});

function safeEqual(first, second) {
  const firstBuffer = Buffer.from(first);
  const secondBuffer = Buffer.from(second);
  return firstBuffer.length === secondBuffer.length && timingSafeEqual(firstBuffer, secondBuffer);
}

function signAdminPayload(payload) {
  return createHmac("sha256", adminTokenSecret).update(payload).digest("base64url");
}

function verifyAdminToken(token) {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return false;

  const expectedSignature = signAdminPayload(payload);
  if (!safeEqual(signature, expectedSignature)) return false;

  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return claims.role === "admin" && Number.isInteger(claims.expiresAt) && claims.expiresAt > Date.now();
  } catch {
    return false;
  }
}

app.post("/api/admin/login", (req, res) => {
  const { username, password } = req.body || {};
  const expectedUsername = process.env.ADMIN_USERNAME || "admin";
  const expectedPassword = process.env.ADMIN_PASSWORD;

  if (!expectedPassword) {
    return res.status(503).json({ error: "Admin login is not configured. Set ADMIN_PASSWORD on the server." });
  }
  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    !safeEqual(username, expectedUsername) ||
    !safeEqual(password, expectedPassword)
  ) {
    return res.status(401).json({ error: "Incorrect admin username or password." });
  }

  const expiresAt = Date.now() + adminTokenLifetime;
  const payload = Buffer.from(JSON.stringify({ role: "admin", expiresAt })).toString("base64url");
  res.json({ token: `${payload}.${signAdminPayload(payload)}`, expiresAt });
});

function requireAdmin(req, res, next) {
  const authorization = req.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!token || !verifyAdminToken(token)) {
    return res.status(401).json({ error: "Admin authentication is required. Please sign in again." });
  }
  next();
}

app.use("/api/admin", requireAdmin);

function validateCoupon(input) {
  const code = normalizeCouponCode(input.code);
  const discountType = input.discount_type;
  const discountValue = input.discount_value;
  const expiresAt = input.expires_at;
  const isActive = input.is_active === undefined ? true : input.is_active;

  if (!code) return { error: "Coupon code must be 2-32 letters, numbers, underscores or hyphens." };
  if (discountType !== "PERCENTAGE" && discountType !== "FIXED") {
    return { error: "Choose a percentage or fixed-amount discount." };
  }
  if (!Number.isFinite(discountValue) || discountValue <= 0 || discountValue > 10000) {
    return { error: "Discount must be greater than 0 and no more than 10000." };
  }
  if (discountType === "PERCENTAGE" && discountValue > 100) {
    return { error: "Percentage discounts cannot exceed 100%." };
  }
  if (typeof isActive !== "boolean") return { error: "Coupon active status must be true or false." };

  let normalizedExpiry = null;
  if (expiresAt !== null && expiresAt !== undefined && expiresAt !== "") {
    if (typeof expiresAt !== "string" || !Number.isFinite(Date.parse(expiresAt))) {
      return { error: "Enter a valid coupon expiration date." };
    }
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(expiresAt);
    const expiryDate = dateOnly
      ? new Date(`${expiresAt}T23:59:59.999Z`)
      : new Date(expiresAt);
    if (!Number.isFinite(expiryDate.getTime())) return { error: "Enter a valid coupon expiration date." };
    if (dateOnly && expiryDate.toISOString().slice(0, 10) !== expiresAt) {
      return { error: "Enter a valid coupon expiration date." };
    }
    normalizedExpiry = expiryDate.toISOString();
  }

  return {
    coupon: {
      code,
      discount_type: discountType,
      discount_value: discountValue,
      expires_at: normalizedExpiry,
      is_active: Number(isActive),
    },
  };
}

app.get("/api/admin/coupons", (req, res) => {
  const coupons = db.prepare(`
    SELECT c.*, COUNT(u.id) AS usage_count
    FROM coupons c
    LEFT JOIN coupon_usages u ON u.coupon_id = c.id
    GROUP BY c.id
    ORDER BY c.created_at DESC, c.id DESC
  `).all();
  res.json(coupons);
});

app.post("/api/admin/coupons", (req, res) => {
  const result = validateCoupon(req.body || {});
  if (result.error) return res.status(400).json({ error: result.error });

  try {
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO coupons (code, discount_type, discount_value, expires_at, is_active)
      VALUES (@code, @discount_type, @discount_value, @expires_at, @is_active)
    `).run(result.coupon);
    res.status(201).json(db.prepare("SELECT * FROM coupons WHERE id = ?").get(lastInsertRowid));
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({ error: "A coupon with this code already exists." });
    }
    throw error;
  }
});

app.put("/api/admin/coupons/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Coupon ID must be a positive integer." });
  if (!db.prepare("SELECT id FROM coupons WHERE id = ?").get(id)) {
    return res.status(404).json({ error: "Coupon not found." });
  }
  const result = validateCoupon(req.body || {});
  if (result.error) return res.status(400).json({ error: result.error });

  try {
    db.prepare(`
      UPDATE coupons
      SET code = @code, discount_type = @discount_type, discount_value = @discount_value,
          expires_at = @expires_at, is_active = @is_active
      WHERE id = @id
    `).run({ ...result.coupon, id });
    res.json(db.prepare("SELECT * FROM coupons WHERE id = ?").get(id));
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({ error: "A coupon with this code already exists." });
    }
    throw error;
  }
});

app.delete("/api/admin/coupons/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Coupon ID must be a positive integer." });
  if (!db.prepare("SELECT id FROM coupons WHERE id = ?").get(id)) {
    return res.status(404).json({ error: "Coupon not found." });
  }
  if (db.prepare("SELECT id FROM coupon_usages WHERE coupon_id = ? LIMIT 1").get(id)) {
    return res.status(409).json({ error: "This coupon has usage history and cannot be deleted. Deactivate it instead." });
  }

  db.prepare("DELETE FROM coupons WHERE id = ?").run(id);
  res.status(204).end();
});

function validateMovie(input) {
  const movie = {
    title: typeof input.title === "string" ? input.title.trim() : "",
    description: typeof input.description === "string" ? input.description.trim() : "",
    genre: typeof input.genre === "string" ? input.genre.trim() : "",
    duration: input.duration,
    poster_url: typeof input.poster_url === "string" ? input.poster_url.trim() : "",
  };

  if (!movie.title || movie.title.length > 120) return { error: "Title is required and must be 120 characters or fewer." };
  if (!movie.description || movie.description.length > 1000) return { error: "Description is required and must be 1000 characters or fewer." };
  if (!movie.genre || movie.genre.length > 50) return { error: "Genre is required and must be 50 characters or fewer." };
  if (!Number.isInteger(movie.duration) || movie.duration < 1 || movie.duration > 600) {
    return { error: "Duration must be a whole number between 1 and 600 minutes." };
  }
  if (!movie.poster_url || movie.poster_url.length > 2000) {
    return { error: "A poster URL of 2000 characters or fewer is required." };
  }

  try {
    const url = new URL(movie.poster_url);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Unsupported poster URL protocol.");
  } catch {
    return { error: "Poster URL must be a valid HTTP or HTTPS URL." };
  }

  return { movie };
}

function validateShow(input) {
  const movieId = parseId(input.movie_id);
  const ticketPrice = input.ticket_price;
  const showTime = typeof input.show_time === "string" ? input.show_time.trim() : "";

  if (!movieId) return { error: "Select a valid movie." };
  if (!showTime || showTime.length > 64 || !Number.isFinite(Date.parse(showTime))) {
    return { error: "Enter a valid show date and time." };
  }
  if (!Number.isFinite(ticketPrice) || ticketPrice <= 0 || ticketPrice > 10000) {
    return { error: "Ticket price must be greater than 0 and no more than 10000." };
  }

  return { show: { movie_id: movieId, show_time: new Date(showTime).toISOString(), ticket_price: ticketPrice } };
}

const adminShowsSelect = `
  SELECT s.id, s.movie_id, s.show_time, s.ticket_price, m.title AS movie_title,
         COUNT(bs.id) AS booked_seats, 40 - COUNT(bs.id) AS available_seats
  FROM shows s
  JOIN movies m ON m.id = s.movie_id
  LEFT JOIN booked_seats bs ON bs.show_id = s.id
`;
const adminShowsQuery = `${adminShowsSelect} GROUP BY s.id ORDER BY s.show_time`;

function getAdminShow(showId) {
  return db.prepare(`${adminShowsSelect} WHERE s.id = ? GROUP BY s.id`).get(showId);
}

app.get("/api/admin/dashboard", (req, res) => {
  const totals = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM movies) AS total_movies,
      (SELECT COUNT(*) FROM shows) AS total_shows,
      (SELECT COUNT(*) FROM bookings) AS total_bookings,
      (SELECT COALESCE(SUM(total_amount), 0) FROM bookings) AS total_revenue,
      (SELECT COUNT(*) FROM booked_seats) AS booked_seats,
      (SELECT COUNT(*) FROM shows) * 40 - (SELECT COUNT(*) FROM booked_seats) AS available_seats
  `).get();
  const shows = db.prepare(adminShowsQuery).all();
  res.json({ ...totals, shows });
});

app.get("/api/admin/movies", (req, res) => {
  const movies = db.prepare(`
    SELECT m.*, COUNT(s.id) AS show_count
    FROM movies m LEFT JOIN shows s ON s.movie_id = m.id
    GROUP BY m.id
    ORDER BY m.title
  `).all();
  res.json(movies);
});

app.post("/api/admin/movies", (req, res) => {
  const result = validateMovie(req.body || {});
  if (result.error) return res.status(400).json({ error: result.error });

  const { lastInsertRowid } = db.prepare(`
    INSERT INTO movies (title, description, genre, duration, poster_url)
    VALUES (@title, @description, @genre, @duration, @poster_url)
  `).run(result.movie);
  res.status(201).json(db.prepare("SELECT * FROM movies WHERE id = ?").get(lastInsertRowid));
});

app.put("/api/admin/movies/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Movie ID must be a positive integer." });
  if (!db.prepare("SELECT id FROM movies WHERE id = ?").get(id)) {
    return res.status(404).json({ error: "Movie not found." });
  }
  const result = validateMovie(req.body || {});
  if (result.error) return res.status(400).json({ error: result.error });

  db.prepare(`
    UPDATE movies
    SET title = @title, description = @description, genre = @genre,
        duration = @duration, poster_url = @poster_url
    WHERE id = @id
  `).run({ ...result.movie, id });
  res.json(db.prepare("SELECT * FROM movies WHERE id = ?").get(id));
});

app.delete("/api/admin/movies/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Movie ID must be a positive integer." });
  if (!db.prepare("SELECT id FROM movies WHERE id = ?").get(id)) {
    return res.status(404).json({ error: "Movie not found." });
  }

  const existingBookings = db.prepare(`
    SELECT COUNT(b.id) AS count
    FROM bookings b JOIN shows s ON s.id = b.show_id
    WHERE s.movie_id = ?
  `).get(id).count;
  if (existingBookings) {
    return res.status(409).json({ error: "This movie has customer bookings and cannot be deleted." });
  }

  db.prepare("DELETE FROM movies WHERE id = ?").run(id);
  res.status(204).end();
});

app.get("/api/admin/shows", (req, res) => {
  res.json(db.prepare(adminShowsQuery).all());
});

app.post("/api/admin/shows", (req, res) => {
  const result = validateShow(req.body || {});
  if (result.error) return res.status(400).json({ error: result.error });
  if (!db.prepare("SELECT id FROM movies WHERE id = ?").get(result.show.movie_id)) {
    return res.status(404).json({ error: "Movie not found." });
  }

  const { lastInsertRowid } = db.prepare(`
    INSERT INTO shows (movie_id, show_time, ticket_price)
    VALUES (@movie_id, @show_time, @ticket_price)
  `).run(result.show);
  res.status(201).json(getAdminShow(Number(lastInsertRowid)));
});

app.put("/api/admin/shows/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Show ID must be a positive integer." });
  if (!db.prepare("SELECT id FROM shows WHERE id = ?").get(id)) {
    return res.status(404).json({ error: "Show not found." });
  }
  if (db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE show_id = ?").get(id).count) {
    return res.status(409).json({ error: "This show has customer bookings and cannot be edited." });
  }
  const result = validateShow(req.body || {});
  if (result.error) return res.status(400).json({ error: result.error });
  if (!db.prepare("SELECT id FROM movies WHERE id = ?").get(result.show.movie_id)) {
    return res.status(404).json({ error: "Movie not found." });
  }

  db.prepare(`
    UPDATE shows SET movie_id = @movie_id, show_time = @show_time, ticket_price = @ticket_price
    WHERE id = @id
  `).run({ ...result.show, id });
  res.json(getAdminShow(id));
});

app.delete("/api/admin/shows/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Show ID must be a positive integer." });
  if (!db.prepare("SELECT id FROM shows WHERE id = ?").get(id)) {
    return res.status(404).json({ error: "Show not found." });
  }
  if (db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE show_id = ?").get(id).count) {
    return res.status(409).json({ error: "This show has customer bookings and cannot be deleted." });
  }

  db.prepare("DELETE FROM shows WHERE id = ?").run(id);
  res.status(204).end();
});

app.get("/api/admin/bookings", (req, res) => {
  const bookings = db.prepare(`
    SELECT b.id, b.customer_name, b.customer_email, b.total_amount, b.original_amount,
           b.discount_amount, b.final_amount, cu.code AS coupon_code, b.created_at,
           s.show_time, m.title AS movie_title,
           GROUP_CONCAT(bs.seat_number, ',') AS seats
    FROM bookings b
    JOIN shows s ON s.id = b.show_id
    JOIN movies m ON m.id = s.movie_id
    JOIN booked_seats bs ON bs.booking_id = b.id
    LEFT JOIN coupon_usages cu ON cu.booking_id = b.id
    GROUP BY b.id
    ORDER BY b.created_at DESC
  `).all().map((booking) => ({
    ...booking,
    seats: booking.seats.split(",").map(Number).sort((a, b) => a - b),
  }));
  res.json(bookings);
});

app.get("/api/admin/reviews", (req, res) => {
  const reviews = db.prepare(`
    SELECT r.id, r.rating, r.review_text, r.created_at,
           b.customer_name, m.title AS movie_title
    FROM reviews r
    JOIN bookings b ON b.id = r.booking_id
    JOIN shows s ON s.id = b.show_id
    JOIN movies m ON m.id = s.movie_id
    ORDER BY r.created_at DESC, r.id DESC
  `).all();
  res.json(reviews);
});

app.delete("/api/admin/reviews/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Review ID must be a positive integer." });
  const result = db.prepare("DELETE FROM reviews WHERE id = ?").run(id);
  if (!result.changes) return res.status(404).json({ error: "Review not found." });
  res.status(204).end();
});

app.post("/api/admin/tickets/verify", (req, res) => {
  const rawCode = typeof req.body?.qrCode === "string" ? req.body.qrCode.trim() : "";
  const match = rawCode.match(/^MOVIEBOOK:(\d+)$/i);
  const bookingId = parseId(match ? match[1] : rawCode);
  if (!bookingId) return res.status(400).json({ error: "Enter a valid MovieBook QR code or booking ID." });

  const booking = db.prepare(`
    SELECT b.id, b.status, b.total_amount, s.show_time, m.title AS movie_title
    FROM bookings b
    JOIN shows s ON s.id = b.show_id
    JOIN movies m ON m.id = s.movie_id
    WHERE b.id = ?
  `).get(bookingId);
  if (!booking) return res.status(404).json({ error: "Ticket not found." });
  if (booking.status !== "CONFIRMED") {
    return res.status(409).json({ error: "This ticket is cancelled and is not valid." });
  }

  const seats = db.prepare(`
    SELECT seat_number FROM booked_seats WHERE booking_id = ? ORDER BY seat_number
  `).all(bookingId).map((row) => row.seat_number);
  res.json({ valid: true, booking: { ...booking, seats } });
});

app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ error: "Request body must be valid JSON." });
  }
  console.error("Unexpected server error:", error);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`MovieBook API is running at http://localhost:${port}`);
  });
}

module.exports = app;
