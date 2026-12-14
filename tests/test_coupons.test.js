const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { db, postJson, request, startApi } = require("./helpers");

let api;
let adminHeaders;
let showId;

before(async () => {
  api = await startApi();
  const login = await postJson(api.baseUrl, "/api/admin/login", {
    username: "test-admin",
    password: "test-password",
  });
  adminHeaders = { authorization: `Bearer ${login.body.token}` };
  const movies = await request(api.baseUrl, "/api/movies");
  const shows = await request(api.baseUrl, `/api/movies/${movies.body[0].id}/shows`);
  showId = shows.body[0].id;
});

after(async () => {
  await api.close();
});

test("validates percentage and fixed coupons and rejects invalid, expired, or inactive codes", async () => {
  const percentage = await postJson(api.baseUrl, "/api/admin/coupons", {
    code: "  SAVE25 ",
    discount_type: "PERCENTAGE",
    discount_value: 25,
    expires_at: null,
    is_active: true,
  }, adminHeaders);
  assert.equal(percentage.response.status, 201);
  assert.equal(percentage.body.code, "SAVE25");

  const quote = await postJson(api.baseUrl, "/api/coupons/validate", {
    code: "save25",
    amount: 40,
  });
  assert.equal(quote.response.status, 200);
  assert.deepEqual(
    { original: quote.body.original_amount, discount: quote.body.discount_amount, final: quote.body.final_amount },
    { original: 40, discount: 10, final: 30 },
  );

  const invalid = await postJson(api.baseUrl, "/api/coupons/validate", { code: "NO-SUCH-CODE", amount: 40 });
  assert.equal(invalid.response.status, 404);

  const badCoupon = await postJson(api.baseUrl, "/api/admin/coupons", {
    code: "OVER100",
    discount_type: "PERCENTAGE",
    discount_value: 101,
  }, adminHeaders);
  assert.equal(badCoupon.response.status, 400);

  const expired = await postJson(api.baseUrl, "/api/admin/coupons", {
    code: "EXPIRED",
    discount_type: "FIXED",
    discount_value: 5,
    expires_at: "2020-01-01T00:00:00.000Z",
  }, adminHeaders);
  assert.equal(expired.response.status, 201);
  const expiredValidation = await postJson(api.baseUrl, "/api/coupons/validate", {
    code: "EXPIRED",
    amount: 40,
  });
  assert.equal(expiredValidation.response.status, 409);

  const inactive = await postJson(api.baseUrl, "/api/admin/coupons", {
    code: "PAUSED",
    discount_type: "FIXED",
    discount_value: 5,
    is_active: false,
  }, adminHeaders);
  assert.equal(inactive.response.status, 201);
  const inactiveValidation = await postJson(api.baseUrl, "/api/coupons/validate", {
    code: "PAUSED",
    amount: 40,
  });
  assert.equal(inactiveValidation.response.status, 409);
});

test("applies a validated coupon atomically and preserves usage history", async () => {
  const coupon = await postJson(api.baseUrl, "/api/admin/coupons", {
    code: "FIXED50",
    discount_type: "FIXED",
    discount_value: 50,
    expires_at: null,
    is_active: true,
  }, adminHeaders);
  assert.equal(coupon.response.status, 201);

  const booking = await postJson(api.baseUrl, "/api/bookings", {
    showId,
    customerName: "Casey Morgan",
    customerEmail: "casey@example.com",
    seats: [10],
    couponCode: "fixed50",
  });
  assert.equal(booking.response.status, 201);
  assert.equal(booking.body.original_amount, booking.body.ticket_price);
  assert.equal(booking.body.discount_amount, booking.body.ticket_price);
  assert.equal(booking.body.final_amount, 0);
  assert.equal(booking.body.total_amount, 0);
  assert.equal(booking.body.coupon_code, "FIXED50");
  assert.deepEqual(
    db.prepare(`
      SELECT code, discount_type, discount_value, original_amount, discount_amount, final_amount
      FROM coupon_usages WHERE booking_id = ?
    `).get(booking.body.id),
    {
      code: "FIXED50",
      discount_type: "FIXED",
      discount_value: 50,
      original_amount: booking.body.ticket_price,
      discount_amount: booking.body.ticket_price,
      final_amount: 0,
    },
  );

  const adminCoupons = await request(api.baseUrl, "/api/admin/coupons", { headers: adminHeaders });
  const usedCoupon = adminCoupons.body.find((item) => item.id === coupon.body.id);
  assert.equal(usedCoupon.usage_count, 1);

  const deleteUsed = await request(api.baseUrl, `/api/admin/coupons/${coupon.body.id}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(deleteUsed.response.status, 409);

  const bookings = await request(api.baseUrl, "/api/bookings?email=casey%40example.com");
  assert.equal(bookings.response.status, 200);
  assert.equal(bookings.body[0].coupon_code, "FIXED50");
  assert.equal(bookings.body[0].discount_amount, booking.body.ticket_price);

  const rejectedBooking = await postJson(api.baseUrl, "/api/bookings", {
    showId,
    customerName: "Riley Park",
    customerEmail: "riley@example.com",
    seats: [11],
    couponCode: "DOES_NOT_EXIST",
  });
  assert.equal(rejectedBooking.response.status, 404);
  const malformedCouponBooking = await postJson(api.baseUrl, "/api/bookings", {
    showId,
    customerName: "Jordan Lee",
    customerEmail: "jordan@example.com",
    seats: [12],
    couponCode: 0,
  });
  assert.equal(malformedCouponBooking.response.status, 400);
  const seats = await request(api.baseUrl, `/api/shows/${showId}/seats`);
  assert.deepEqual(seats.body.bookedSeats, [10]);
});

test("supports editing, deactivating, and deleting unused coupons", async () => {
  const created = await postJson(api.baseUrl, "/api/admin/coupons", {
    code: "EDITME",
    discount_type: "PERCENTAGE",
    discount_value: 10,
    is_active: true,
  }, adminHeaders);
  assert.equal(created.response.status, 201);

  const updated = await request(api.baseUrl, `/api/admin/coupons/${created.body.id}`, {
    method: "PUT",
    headers: { ...adminHeaders, "content-type": "application/json" },
    body: JSON.stringify({
      code: "EDITED",
      discount_type: "FIXED",
      discount_value: 7,
      expires_at: null,
      is_active: false,
    }),
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.code, "EDITED");
  assert.equal(updated.body.discount_type, "FIXED");
  assert.equal(updated.body.is_active, 0);

  const deleted = await request(api.baseUrl, `/api/admin/coupons/${created.body.id}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(deleted.response.status, 204);
});
