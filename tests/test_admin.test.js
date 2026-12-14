const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { postJson, request, startApi } = require("./helpers");

let api;

before(async () => {
  api = await startApi();
});

after(async () => {
  await api.close();
});

test("requires valid admin credentials and protects the dashboard", async () => {
  const unauthorized = await request(api.baseUrl, "/api/admin/dashboard");
  assert.equal(unauthorized.response.status, 401);

  const invalidLogin = await postJson(api.baseUrl, "/api/admin/login", {
    username: "test-admin",
    password: "wrong-password",
  });
  assert.equal(invalidLogin.response.status, 401);

  const login = await postJson(api.baseUrl, "/api/admin/login", {
    username: "test-admin",
    password: "test-password",
  });
  assert.equal(login.response.status, 200);
  assert.ok(login.body.token);
  assert.ok(login.body.expiresAt > Date.now());

  const dashboard = await request(api.baseUrl, "/api/admin/dashboard", {
    headers: { authorization: `Bearer ${login.body.token}` },
  });
  assert.equal(dashboard.response.status, 200);
  assert.ok(dashboard.body.total_movies > 0);
});

test("verifies confirmed movie tickets using their QR code", async () => {
  const movies = await request(api.baseUrl, "/api/movies");
  const shows = await request(api.baseUrl, `/api/movies/${movies.body[0].id}/shows`);
  const booking = await postJson(api.baseUrl, "/api/bookings", {
    showId: shows.body[0].id,
    customerName: "Taylor Reed",
    customerEmail: "taylor@example.com",
    seats: [8],
  });
  assert.equal(booking.response.status, 201);

  const login = await postJson(api.baseUrl, "/api/admin/login", {
    username: "test-admin",
    password: "test-password",
  });
  const headers = { authorization: `Bearer ${login.body.token}` };
  const ticket = await postJson(api.baseUrl, "/api/admin/tickets/verify", {
    qrCode: `MOVIEBOOK:${booking.body.id}`,
  }, headers);

  assert.equal(ticket.response.status, 200);
  assert.equal(ticket.body.valid, true);
  assert.equal(ticket.body.booking.id, booking.body.id);
  assert.deepEqual(ticket.body.booking.seats, [8]);
});
