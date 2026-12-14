const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { postJson, request, startApi } = require("./helpers");

let api;
let showId;
let bookingId;

before(async () => {
  api = await startApi();
  const movies = await request(api.baseUrl, "/api/movies");
  const shows = await request(api.baseUrl, `/api/movies/${movies.body[0].id}/shows`);
  showId = shows.body[0].id;
});

after(async () => {
  await api.close();
});

test("rejects duplicate or invalid seat selections without reserving seats", async () => {
  const duplicateSeats = await postJson(api.baseUrl, "/api/bookings", {
    showId,
    customerName: "Alex Taylor",
    customerEmail: "alex@example.com",
    seats: [3, 3],
  });
  assert.equal(duplicateSeats.response.status, 400);
  assert.match(duplicateSeats.body.error, /unique numbers/);

  const invalidSeat = await postJson(api.baseUrl, "/api/bookings", {
    showId,
    customerName: "Alex Taylor",
    customerEmail: "alex@example.com",
    seats: [41],
  });
  assert.equal(invalidSeat.response.status, 400);

  const seats = await request(api.baseUrl, `/api/shows/${showId}/seats`);
  assert.deepEqual(seats.body.bookedSeats, []);
});

test("creates bookings, prevents seat conflicts, and finds booking history by email", async () => {
  const booking = await postJson(api.baseUrl, "/api/bookings", {
    showId,
    customerName: " Alex Taylor ",
    customerEmail: "Alex@Example.com",
    seats: [3, 2],
  });
  assert.equal(booking.response.status, 201);
  assert.deepEqual(booking.body.seats, [2, 3]);
  assert.equal(booking.body.customer_name, "Alex Taylor");
  assert.equal(booking.body.customer_email, "alex@example.com");
  assert.equal(booking.body.total_amount, booking.body.ticket_price * 2);
  bookingId = booking.body.id;

  const conflict = await postJson(api.baseUrl, "/api/bookings", {
    showId,
    customerName: "Morgan Lee",
    customerEmail: "morgan@example.com",
    seats: [3, 4],
  });
  assert.equal(conflict.response.status, 409);

  const seats = await request(api.baseUrl, `/api/shows/${showId}/seats`);
  assert.deepEqual(seats.body.bookedSeats, [2, 3]);

  const history = await request(api.baseUrl, "/api/bookings?email=Alex%40Example.com");
  assert.equal(history.response.status, 200);
  assert.equal(history.body.length, 1);
  assert.equal(history.body[0].id, bookingId);
  assert.deepEqual(history.body[0].seats, [2, 3]);
});
