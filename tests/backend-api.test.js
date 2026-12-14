const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "moviebook-tests-"));
process.env.MOVIEBOOK_DB_PATH = path.join(temporaryDirectory, "moviebook.sqlite");

const app = require("../backend/server");
const db = require("../backend/db");

let server;
let baseUrl;
let showId;
let bookingId;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  db.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

async function request(endpoint, options) {
  const response = await fetch(`${baseUrl}${endpoint}`, options);
  return { response, body: await response.json() };
}

test("lists seeded movies and rejects an invalid movie ID", async () => {
  const { response, body } = await request("/api/movies");
  assert.equal(response.status, 200);
  assert.ok(body.length > 0);
  assert.equal(body[0].review_count, 0);

  const invalidMovie = await request("/api/movies/0");
  assert.equal(invalidMovie.response.status, 400);
  assert.match(invalidMovie.body.error, /positive integer/);

  const shows = await request(`/api/movies/${body[0].id}/shows`);
  assert.equal(shows.response.status, 200);
  assert.ok(shows.body.length > 0);
  showId = shows.body[0].id;
});

test("validates booking seat selections before creating a booking", async () => {
  const { response, body } = await request("/api/bookings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      showId,
      customerName: "Alex Taylor",
      customerEmail: "alex@example.com",
      seats: [3, 3],
    }),
  });
  assert.equal(response.status, 400);
  assert.match(body.error, /unique numbers/);

  const seats = await request(`/api/shows/${showId}/seats`);
  assert.deepEqual(seats.body.bookedSeats, []);
});

test("creates a booking, rejects overlapping seats, and preserves booking history", async () => {
  const booking = await request("/api/bookings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      showId,
      customerName: " Alex Taylor ",
      customerEmail: "Alex@Example.com",
      seats: [3, 2],
    }),
  });
  assert.equal(booking.response.status, 201);
  assert.deepEqual(booking.body.seats, [2, 3]);
  assert.equal(booking.body.customer_name, "Alex Taylor");
  assert.equal(booking.body.customer_email, "alex@example.com");
  assert.equal(booking.body.total_amount, booking.body.ticket_price * 2);
  bookingId = booking.body.id;

  const conflict = await request("/api/bookings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      showId,
      customerName: "Morgan Lee",
      customerEmail: "morgan@example.com",
      seats: [3, 4],
    }),
  });
  assert.equal(conflict.response.status, 409);

  const seats = await request(`/api/shows/${showId}/seats`);
  assert.deepEqual(seats.body.bookedSeats, [2, 3]);

  const history = await request("/api/bookings?email=Alex%40Example.com");
  assert.equal(history.response.status, 200);
  assert.equal(history.body.length, 1);
  assert.equal(history.body[0].id, bookingId);
  assert.deepEqual(history.body[0].seats, [2, 3]);
});

test("returns popular recommendations and validates optional email", async () => {
  const popular = await request("/api/recommendations");
  assert.equal(popular.response.status, 200);
  assert.equal(popular.body.personalized, false);
  assert.ok(popular.body.recommendations.length <= 4);

  const invalidEmail = await request("/api/recommendations?email=not-an-email");
  assert.equal(invalidEmail.response.status, 400);
});
