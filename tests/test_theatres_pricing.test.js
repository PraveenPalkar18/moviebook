const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { postJson, request, startApi } = require("./helpers");

let api;
let adminHeaders;
let theatre;
let screen;
let movieId;
let firstShow;
let secondShow;
let showTime;

before(async () => {
  api = await startApi();
  const login = await postJson(api.baseUrl, "/api/admin/login", {
    username: "test-admin",
    password: "test-password",
  });
  adminHeaders = { authorization: `Bearer ${login.body.token}` };

  const movies = await request(api.baseUrl, "/api/movies");
  movieId = movies.body[0].id;
  const createdTheatre = await postJson(api.baseUrl, "/api/admin/theatres", {
    name: "Riverside Cinema",
    location: "Riverside",
    address: "42 River Road",
  }, adminHeaders);
  assert.equal(createdTheatre.response.status, 201);
  theatre = createdTheatre.body;

  const createdScreen = await postJson(api.baseUrl, "/api/admin/screens", {
    theatre_id: theatre.id,
    name: "Screen A",
    capacity: 42,
  }, adminHeaders);
  assert.equal(createdScreen.response.status, 201);
  screen = createdScreen.body;
  showTime = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
});

after(async () => {
  await api.close();
});

test("creates screens with category seating and schedules shows without overlap", async () => {
  const created = await postJson(api.baseUrl, "/api/admin/shows", {
    movie_id: movieId,
    screen_id: screen.id,
    show_time: showTime,
    price_regular: 10,
    price_premium: 15,
    price_vip: 20,
  }, adminHeaders);
  assert.equal(created.response.status, 201);
  firstShow = created.body;
  assert.equal(firstShow.theatre_name, theatre.name);
  assert.equal(firstShow.screen_name, screen.name);
  assert.equal(firstShow.total_seats, 42);

  const conflicting = await postJson(api.baseUrl, "/api/admin/shows", {
    movie_id: movieId + 1,
    screen_id: screen.id,
    show_time: new Date(Date.parse(showTime) + 60 * 60 * 1000).toISOString(),
    price_regular: 10,
    price_premium: 15,
    price_vip: 20,
  }, adminHeaders);
  assert.equal(conflicting.response.status, 409);

  const second = await postJson(api.baseUrl, "/api/admin/shows", {
    movie_id: movieId + 1,
    screen_id: screen.id,
    show_time: new Date(Date.parse(showTime) + 180 * 60 * 1000).toISOString(),
    price_regular: 10,
    price_premium: 15,
    price_vip: 20,
  }, adminHeaders);
  assert.equal(second.response.status, 201);
  secondShow = second.body;

  const invalidPrices = await postJson(api.baseUrl, "/api/admin/shows", {
    movie_id: movieId,
    screen_id: screen.id,
    show_time: new Date(Date.parse(showTime) + 360 * 60 * 1000).toISOString(),
    price_regular: 10,
    price_premium: -2,
    price_vip: 20,
  }, adminHeaders);
  assert.equal(invalidPrices.response.status, 400);

  const editedConflict = await request(api.baseUrl, `/api/admin/shows/${firstShow.id}`, {
    method: "PUT",
    headers: { ...adminHeaders, "content-type": "application/json" },
    body: JSON.stringify({
      movie_id: movieId,
      screen_id: screen.id,
      show_time: new Date(Date.parse(secondShow.show_time) + 30 * 60 * 1000).toISOString(),
      price_regular: 10,
      price_premium: 15,
      price_vip: 20,
    }),
  });
  assert.equal(editedConflict.response.status, 409);
});

test("prices category seats on the server and preserves pricing, venue, and coupon details", async () => {
  const theatreList = await request(api.baseUrl, "/api/theatres");
  assert.ok(theatreList.body.some((item) => item.id === theatre.id));
  const movieShows = await request(api.baseUrl, `/api/movies/${movieId}/shows?theatreId=${theatre.id}`);
  assert.ok(movieShows.body.some((show) => show.id === firstShow.id));

  const seatMap = await request(api.baseUrl, `/api/shows/${firstShow.id}/seats`);
  assert.equal(seatMap.body.totalSeats, 42);
  assert.equal(seatMap.body.seats[0].category, "Regular");
  assert.equal(seatMap.body.seats[26].category, "Premium");
  assert.equal(seatMap.body.seats[41].category, "VIP");
  assert.equal(seatMap.body.seats[41].ticket_price, 20);

  const coupon = await postJson(api.baseUrl, "/api/admin/coupons", {
    code: "THEATRE10",
    discount_type: "PERCENTAGE",
    discount_value: 10,
    is_active: true,
  }, adminHeaders);
  assert.equal(coupon.response.status, 201);

  const booking = await postJson(api.baseUrl, "/api/bookings", {
    showId: firstShow.id,
    customerName: "Jamie Lee",
    customerEmail: "jamie@example.com",
    seats: [1, 27, 42],
    couponCode: "THEATRE10",
    ticket_price: 0.01,
  });
  assert.equal(booking.response.status, 201);
  assert.equal(booking.body.original_amount, 45);
  assert.equal(booking.body.discount_amount, 4.5);
  assert.equal(booking.body.final_amount, 40.5);
  assert.equal(booking.body.theatre_name, theatre.name);
  assert.equal(booking.body.screen_name, screen.name);
  assert.deepEqual(booking.body.seat_details.map(({ seat_category, ticket_price }) => [seat_category, ticket_price]), [
    ["Regular", 10],
    ["Premium", 15],
    ["VIP", 20],
  ]);

  const history = await request(api.baseUrl, "/api/bookings?email=jamie%40example.com");
  assert.equal(history.body[0].theatre_name, theatre.name);
  assert.equal(history.body[0].screen_name, screen.name);
  assert.deepEqual(history.body[0].seat_details, booking.body.seat_details);
});

test("protects booked venues while preserving confirmation snapshots after venue edits", async () => {
  const updatedTheatre = await request(api.baseUrl, `/api/admin/theatres/${theatre.id}`, {
    method: "PUT",
    headers: { ...adminHeaders, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Riverside Cinema Renovated",
      location: "New Riverside",
      address: "99 River Road",
    }),
  });
  assert.equal(updatedTheatre.response.status, 200);

  const updatedScreen = await request(api.baseUrl, `/api/admin/screens/${screen.id}`, {
    method: "PUT",
    headers: { ...adminHeaders, "content-type": "application/json" },
    body: JSON.stringify({
      theatre_id: theatre.id,
      name: "Screen A Renovated",
      capacity: 45,
    }),
  });
  assert.equal(updatedScreen.response.status, 200);

  const history = await request(api.baseUrl, "/api/bookings?email=jamie%40example.com");
  assert.equal(history.body[0].theatre_name, "Riverside Cinema");
  assert.equal(history.body[0].theatre_location, "Riverside");
  assert.equal(history.body[0].screen_name, "Screen A");
  assert.equal(history.body[0].seat_details[1].seat_category, "Premium");

  const deleteScreen = await request(api.baseUrl, `/api/admin/screens/${screen.id}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(deleteScreen.response.status, 409);
  const deleteTheatre = await request(api.baseUrl, `/api/admin/theatres/${theatre.id}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(deleteTheatre.response.status, 409);
});
