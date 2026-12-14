const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { postJson, request, startApi } = require("./helpers");

let api;
let movies;
let showId;

before(async () => {
  api = await startApi();
  const movieResponse = await request(api.baseUrl, "/api/movies");
  movies = movieResponse.body;
  const shows = await request(api.baseUrl, `/api/movies/${movies[0].id}/shows`);
  showId = shows.body[0].id;
});

after(async () => {
  await api.close();
});

test("returns popular picks when no valid booking history exists", async () => {
  const popular = await request(api.baseUrl, "/api/recommendations");
  assert.equal(popular.response.status, 200);
  assert.equal(popular.body.personalized, false);
  assert.ok(popular.body.recommendations.length <= 4);

  const invalidEmail = await request(api.baseUrl, "/api/recommendations?email=not-an-email");
  assert.equal(invalidEmail.response.status, 400);
});

test("personalizes recommendations from confirmed booking history", async () => {
  const booking = await postJson(api.baseUrl, "/api/bookings", {
    showId,
    customerName: "Jamie Rivera",
    customerEmail: "jamie@example.com",
    seats: [5],
  });
  assert.equal(booking.response.status, 201);

  const recommendations = await request(api.baseUrl, "/api/recommendations?email=jamie%40example.com");
  assert.equal(recommendations.response.status, 200);
  assert.equal(recommendations.body.personalized, true);
  assert.ok(recommendations.body.recommendations.every((movie) => movie.id !== movies[0].id));
  assert.ok(recommendations.body.recommendations.every((movie) => Number.isFinite(movie.recommendation_score)));
});
