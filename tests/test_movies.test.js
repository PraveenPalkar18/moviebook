const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { request, startApi } = require("./helpers");

let api;

before(async () => {
  api = await startApi();
});

after(async () => {
  await api.close();
});

test("lists seeded movies with review summaries and available shows", async () => {
  const movies = await request(api.baseUrl, "/api/movies");
  assert.equal(movies.response.status, 200);
  assert.ok(movies.body.length > 0);
  assert.equal(movies.body[0].review_count, 0);

  const shows = await request(api.baseUrl, `/api/movies/${movies.body[0].id}/shows`);
  assert.equal(shows.response.status, 200);
  assert.ok(shows.body.length > 0);
});

test("returns client errors for invalid and unknown movie IDs", async () => {
  const invalidId = await request(api.baseUrl, "/api/movies/0");
  assert.equal(invalidId.response.status, 400);
  assert.match(invalidId.body.error, /positive integer/);

  const unknownMovie = await request(api.baseUrl, "/api/movies/999999");
  assert.equal(unknownMovie.response.status, 404);
  assert.match(unknownMovie.body.error, /not found/);
});
