# MovieBook

A beginner-friendly movie ticket booking MVP with a React/Vite frontend, Express REST API, and SQLite database. Reservations do not require payment.

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Run locally

Open two terminals from the project root.

### Backend

```powershell
cd backend
npm install
$env:ADMIN_USERNAME = "admin"
$env:ADMIN_PASSWORD = "choose-a-strong-password"
$env:ADMIN_TOKEN_SECRET = "use-a-long-random-secret"
npm run dev
```

The API starts at `http://localhost:3001`. On its first start, it creates `backend/data/moviebook.sqlite` and seeds five movies with three shows each.

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`). The frontend uses `http://localhost:3001/api` by default. To use a different backend URL, define `VITE_API_URL` in a `frontend/.env` file.

## Run backend tests

From the project root, run `npm --prefix backend test`. Tests use an isolated temporary SQLite database and do not modify local movie bookings.

## Admin access

Set the environment variables in the backend terminal before starting the server. `ADMIN_USERNAME` defaults to `admin`; `ADMIN_PASSWORD` is required to enable login, and there is no default password. If `ADMIN_TOKEN_SECRET` is omitted, the server generates a temporary signing secret on startup, so admin sessions end when the server restarts. Sign in at `/admin`. The API issues an expiring bearer token and protects all admin dashboard and management endpoints. Use HTTPS if exposing the app outside a trusted local network.

## Booking flow

1. Choose a movie, theatre and available screen/show.
2. Select seats from the screen map. Regular, Premium and VIP seats have distinct colours and prices; optionally apply a coupon and enter a name and email.
3. Confirm the reservation. The backend determines each seat category and price, validates the coupon, calculates the discount and saves the booking and coupon usage in a SQLite transaction.
4. Visit **My bookings** and search with the same email address.

Each screen has a configurable capacity of 1-300 seats. New screen layouts use Regular, Premium and VIP sections, and admins set the price for each category on each show. Seat numbers are unique per show. Concurrent attempts to reserve the same seat are protected by a SQLite unique constraint; the losing request receives an HTTP 409 response. Booking confirmations and history include theatre, screen, seat categories and their price snapshots.

Admins can add, edit and delete theatres and screens in **Theatres & screens**. Shows are assigned to a specific screen and the API rejects schedules that overlap the movie duration on that screen. Existing shows are migrated to a default theatre and screens without changing booking records; legacy ticket prices are applied to all three seat categories.

## Coupons and watchlist

Admins can create, edit, deactivate or delete coupons from the dashboard. Coupons support percentage or fixed-amount discounts and optional expiration dates. Applied discounts are recalculated on the backend at booking time; coupon usage (including a snapshot of the applied coupon terms) and original, discount and final amounts are saved with the reservation. Coupons with usage history cannot be deleted, preserving records.

Customers can favourite movies with the heart button on movie cards and manage them from **Watchlist**. Favourites are stored in SQLite and associated with the booking email used elsewhere in the app. Enter that email on the Watchlist page; duplicate favourites are ignored.

## Ratings and reviews

Customers can submit one 1-to-5-star rating and a review of up to 500 characters for a movie after a show they booked has finished. The booking ID and the email used for that booking are required. Cancelled bookings are not eligible. Movie cards show the average rating, and movie details include the rating distribution and sortable customer reviews.

The admin dashboard includes a Reviews section for removing inappropriate reviews. The database adds a booking status column to existing databases (existing bookings are marked `CONFIRMED`) and creates a reviews table with a unique booking constraint. Since this MVP has no customer accounts, booking email plus booking ID is used to verify review eligibility.

## Recommendations and tickets

The home page shows popular picks for new customers. Enter a booking email to personalize suggestions from confirmed booking genres, previously booked movies, movie review ratings, and booking popularity. A successful booking remembers its email for the current browser session, so recommendations refresh when the customer returns home. This is a local content-based scoring algorithm; it does not call an AI service.

Every confirmed booking gets a QR code containing only `MOVIEBOOK:<booking-id>`. Customers can display the code on the confirmation page and in booking history, and download a ticket as an SVG. Admins can verify a QR code or booking ID from the protected **Verify ticket** section. Only confirmed bookings are accepted; unknown and cancelled tickets are rejected.

## REST endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/movies` | List movies |
| GET | `/api/movies/:id` | Get a movie |
| GET | `/api/movies/:id/reviews` | Get movie reviews, average rating and rating distribution |
| GET | `/api/movies/:id/shows` | List its shows |
| GET | `/api/theatres` | List theatres |
| GET | `/api/recommendations?email=...` | Get personalized or popular recommendations; email is optional |
| POST | `/api/coupons/validate` | Validate a coupon and preview the discount for a booking amount |
| GET, POST | `/api/watchlist` | List or add customer favourites |
| DELETE | `/api/watchlist/:movieId?email=...` | Remove a customer favourite |
| GET | `/api/shows/:id/seats` | Get theatre, screen, seat categories, prices and booked seats |
| POST | `/api/bookings` | Create a booking |
| GET | `/api/bookings?email=...` | Search bookings by customer email |
| POST | `/api/reviews` | Submit a review for a completed booking |

### Admin endpoints

Except for `POST /api/admin/login`, admin endpoints require the bearer token returned by login.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/admin/login` | Sign in with the configured admin credentials |
| GET | `/api/admin/dashboard` | Read totals, revenue and per-show seat availability |
| GET, POST | `/api/admin/movies` | List or add movies |
| PUT, DELETE | `/api/admin/movies/:id` | Update or delete a movie |
| GET, POST | `/api/admin/theatres` | List or add theatres |
| PUT, DELETE | `/api/admin/theatres/:id` | Update or delete a theatre |
| GET, POST | `/api/admin/screens` | List or add screens |
| PUT, DELETE | `/api/admin/screens/:id` | Update or delete a screen |
| GET, POST | `/api/admin/shows` | List or add show timings |
| PUT, DELETE | `/api/admin/shows/:id` | Update or delete a show |
| GET | `/api/admin/bookings` | View customer bookings and seats |
| GET, DELETE | `/api/admin/reviews` | List or remove customer reviews |
| GET, POST | `/api/admin/coupons` | List or create coupons |
| PUT, DELETE | `/api/admin/coupons/:id` | Update or delete an unused coupon |
| POST | `/api/admin/tickets/verify` | Verify a booking ID or QR value such as `MOVIEBOOK:12` |

Movies and shows with existing bookings cannot be deleted, and booked shows cannot be edited. These safeguards preserve customer booking history.

Booking request example:

```json
{
  "showId": 1,
  "customerName": "Alex Taylor",
  "customerEmail": "alex@example.com",
  "seats": [3, 4],
  "couponCode": "SAVE25"
}
```

`couponCode` is optional. Seat prices are never accepted from the customer; the server calculates them from the selected screen seat categories and the show's configured prices. A successful booking response includes `seat_details`, theatre/screen fields, `original_amount`, `discount_amount`, `final_amount`, and `coupon_code`.

Review request example:

```json
{
  "movieId": 1,
  "bookingId": 1,
  "email": "alex@example.com",
  "rating": 5,
  "review": "A great movie with a memorable ending."
}
```
