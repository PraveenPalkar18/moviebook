const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { postJson, request, startApi } = require("./helpers");

let api;
let movieId;

before(async () => {
  api = await startApi();
  const movies = await request(api.baseUrl, "/api/movies");
  movieId = movies.body[0].id;
});

after(async () => {
  await api.close();
});

test("validates watchlist customers and rejects unknown movies", async () => {
  const invalidEmail = await request(api.baseUrl, "/api/watchlist?email=invalid");
  assert.equal(invalidEmail.response.status, 400);

  const unknownMovie = await postJson(api.baseUrl, "/api/watchlist", {
    email: "sam@example.com",
    movieId: 999999,
  });
  assert.equal(unknownMovie.response.status, 404);

  const missingMovieId = await postJson(api.baseUrl, "/api/watchlist", {
    email: "sam@example.com",
    movieId: 0,
  });
  assert.equal(missingMovieId.response.status, 400);
});

test("adds favourites once, keeps customers separate, and removes favourites", async () => {
  const added = await postJson(api.baseUrl, "/api/watchlist", {
    email: "Sam@Example.com",
    movieId,
  });
  assert.equal(added.response.status, 201);
  assert.equal(added.body.added, true);

  const duplicate = await postJson(api.baseUrl, "/api/watchlist", {
    email: "sam@example.com",
    movieId,
  });
  assert.equal(duplicate.response.status, 200);
  assert.equal(duplicate.body.added, false);

  const customerList = await request(api.baseUrl, "/api/watchlist?email=sam%40example.com");
  assert.equal(customerList.response.status, 200);
  assert.equal(customerList.body.length, 1);
  assert.equal(customerList.body[0].id, movieId);
  assert.equal(customerList.body[0].title.length > 0, true);

  const otherCustomerList = await request(api.baseUrl, "/api/watchlist?email=other%40example.com");
  assert.deepEqual(otherCustomerList.body, []);

  const removed = await request(api.baseUrl, `/api/watchlist/${movieId}?email=sam%40example.com`, {
    method: "DELETE",
  });
  assert.equal(removed.response.status, 204);
  const emptyList = await request(api.baseUrl, "/api/watchlist?email=sam%40example.com");
  assert.deepEqual(emptyList.body, []);
});
