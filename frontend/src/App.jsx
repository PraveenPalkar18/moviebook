import React, { useState } from "react";
import { Link, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  createBooking,
  createMovieReview,
  addWatchlistMovie,
  getWatchlist,
  getBookings,
  getMovie,
  getMovieReviews,
  getMovies,
  getRecommendations,
  getSeats,
  getShows,
  getTheatres,
  removeWatchlistMovie,
  validateCoupon,
} from "./api";
import AdminPage from "./AdminPage.jsx";
import { QRCodeSVG } from "qrcode.react";

function useLoad(loader, dependencies) {
  const [state, setState] = useState({ loading: true, error: "", data: null });

  React.useEffect(() => {
    let active = true;
    setState({ loading: true, error: "", data: null });
    loader()
      .then((data) => active && setState({ loading: false, error: "", data }))
      .catch((error) => active && setState({ loading: false, error: error.message, data: null }));
    return () => { active = false; };
  }, dependencies);

  return state;
}

function Header() {
  return (
    <header className="site-header">
      <nav className="container navbar navbar-expand navbar-dark px-0">
        <Link className="navbar-brand fw-bold" to="/">movie<span>book</span></Link>
        <div className="ms-auto d-flex gap-3">
          <Link className="nav-link" to="/bookings">My bookings</Link>
          <Link className="nav-link" to="/watchlist">Watchlist</Link>
          <Link className="nav-link" to="/admin">Admin</Link>
        </div>
      </nav>
    </header>
  );
}

function Status({ loading, error }) {
  if (loading) return <div className="alert alert-light border mt-4">Loading…</div>;
  if (error) return <div className="alert alert-danger mt-4">{error}</div>;
  return null;
}

function HomePage() {
  const { loading, error, data: movies } = useLoad(getMovies, []);
  const [recommendationEmail, setRecommendationEmail] = useState(
    () => sessionStorage.getItem("moviebookCustomerEmail") || "",
  );
  const [emailInput, setEmailInput] = useState(recommendationEmail);
  const recommendationsState = useLoad(
    () => getRecommendations(recommendationEmail),
    [recommendationEmail],
  );

  function personalize(event) {
    event.preventDefault();
    const email = emailInput.trim().toLowerCase();
    sessionStorage.setItem("moviebookCustomerEmail", email);
    setRecommendationEmail(email);
  }

  function showPopular() {
    sessionStorage.removeItem("moviebookCustomerEmail");
    setEmailInput("");
    setRecommendationEmail("");
  }

  return (
    <>
      <section className="hero">
        <div className="container py-5">
          <p className="eyebrow mb-2">YOUR NEXT MOVIE NIGHT</p>
          <h1 className="display-5 fw-bold">Stories worth<br />the big screen.</h1>
          <p className="text-secondary mt-3 mb-0">Pick a movie, choose your seats, and enjoy the show.</p>
        </div>
      </section>
      <section className="container py-4 recommendations-section" aria-labelledby="recommendations-heading">
        <div className="recommendations-heading">
          <div>
            <p className="eyebrow mb-1">{recommendationsState.data?.personalized ? "BASED ON YOUR BOOKINGS" : "POPULAR PICKS"}</p>
            <h2 className="h3 fw-bold mb-1" id="recommendations-heading">Recommended for You</h2>
            <p className="small text-secondary mb-0">
              {recommendationsState.data?.message || "Discover movies picked for you."}
            </p>
          </div>
          <form className="recommendation-email-form" onSubmit={personalize}>
            <label className="visually-hidden" htmlFor="recommendation-email">Booking email</label>
            <input
              id="recommendation-email"
              className="form-control"
              type="email"
              maxLength="254"
              value={emailInput}
              onChange={(event) => setEmailInput(event.target.value)}
              placeholder="Booking email"
              required
            />
            <button className="btn btn-outline-primary" type="submit">Personalize</button>
            {recommendationEmail && <button className="btn btn-link" type="button" onClick={showPopular}>Show popular</button>}
          </form>
        </div>
        <Status loading={recommendationsState.loading} error={recommendationsState.error} />
        {recommendationsState.data && (
          recommendationsState.data.recommendations.length
            ? <MovieGrid movies={recommendationsState.data.recommendations} showReason customerEmail={recommendationEmail} />
            : <p className="text-secondary mt-3">You’ve explored every movie currently available.</p>
        )}
      </section>
      <main className="container py-4">
        <div className="section-heading">
          <div><p className="eyebrow mb-1">NOW SHOWING</p><h2 className="h3 fw-bold">Find your film</h2></div>
        </div>
        <Status loading={loading} error={error} />
        {!loading && !error && (
          <MovieGrid movies={movies} customerEmail={recommendationEmail} />
        )}
      </main>
    </>
  );
}

function MovieGrid({ movies, showReason = false, customerEmail = sessionStorage.getItem("moviebookCustomerEmail") || "", onFavoriteChange }) {
  const navigate = useNavigate();
  const [favorites, setFavorites] = useState([]);
  const [favoriteError, setFavoriteError] = useState("");
  const [updatingFavorite, setUpdatingFavorite] = useState(null);
  const [favoritesLoading, setFavoritesLoading] = useState(Boolean(customerEmail));

  React.useEffect(() => {
    let active = true;
    setFavoriteError("");
    if (!customerEmail) {
      setFavorites([]);
      setFavoritesLoading(false);
      return () => { active = false; };
    }

    setFavoritesLoading(true);
    getWatchlist(customerEmail)
      .then((movies) => active && setFavorites(movies.map((movie) => movie.id)))
      .catch((error) => active && setFavoriteError(error.message))
      .finally(() => active && setFavoritesLoading(false));
    return () => { active = false; };
  }, [customerEmail]);

  async function toggleFavorite(movieId) {
    setFavoriteError("");
    if (!customerEmail) {
      navigate("/watchlist");
      return;
    }
    setUpdatingFavorite(movieId);
    try {
      if (favorites.includes(movieId)) {
        await removeWatchlistMovie(customerEmail, movieId);
        setFavorites((current) => current.filter((id) => id !== movieId));
      } else {
        await addWatchlistMovie(customerEmail, movieId);
        setFavorites((current) => current.includes(movieId) ? current : [...current, movieId]);
      }
      onFavoriteChange?.();
    } catch (error) {
      setFavoriteError(error.message);
    } finally {
      setUpdatingFavorite(null);
    }
  }

  return (
    <>
      {favoriteError && <div className="alert alert-danger mt-3" role="alert">{favoriteError}</div>}
      <div className="row g-4 mt-1">
      {movies.map((movie) => (
        <div className="col-12 col-sm-6 col-lg-4 col-xl-3" key={movie.id}>
          <article className="movie-card h-100">
            <div className="movie-poster-wrap">
              <img className="movie-poster" src={movie.poster_url} alt={`${movie.title} poster`} />
              <button
                className={`favorite-button ${favorites.includes(movie.id) ? "active" : ""}`}
                type="button"
                aria-label={favorites.includes(movie.id) ? `Remove ${movie.title} from favourites` : `Add ${movie.title} to favourites`}
                aria-pressed={favorites.includes(movie.id)}
                title={customerEmail ? undefined : "Enter your email on the Watchlist page to save favourites"}
                disabled={favoritesLoading || updatingFavorite === movie.id}
                onClick={() => toggleFavorite(movie.id)}
              >{favorites.includes(movie.id) ? "♥" : "♡"}</button>
            </div>
            <div className="p-3">
              <div className="d-flex justify-content-between align-items-start gap-2">
                <h3 className="h5 fw-bold mb-1">{movie.title}</h3>
                <span className="badge genre-badge">{movie.genre}</span>
              </div>
              <p className="small text-secondary mb-2">{movie.duration} min</p>
              <p className="movie-rating mb-2" aria-label={movie.review_count ? `Rated ${movie.average_rating} out of 5 from ${movie.review_count} reviews` : "No reviews yet"}>
                {movie.review_count
                  ? <><span aria-hidden="true">★</span> {Number(movie.average_rating).toFixed(1)} <small>({movie.review_count} review{movie.review_count === 1 ? "" : "s"})</small></>
                  : <small>No reviews yet</small>}
              </p>
              {showReason && <p className="recommendation-reason small mb-2">{movie.recommendation_reason}</p>}
              <p className="movie-description">{movie.description}</p>
              <Link className="btn btn-primary w-100 mt-2" to={`/movies/${movie.id}`}>Book now</Link>
            </div>
          </article>
        </div>
      ))}
      </div>
    </>
  );
}

function WatchlistPage() {
  const [email, setEmail] = useState(() => sessionStorage.getItem("moviebookCustomerEmail") || "");
  const [emailInput, setEmailInput] = useState(email);
  const [refresh, setRefresh] = useState(0);
  const watchlistState = useLoad(
    () => email ? getWatchlist(email) : Promise.resolve([]),
    [email, refresh],
  );

  function viewWatchlist(event) {
    event.preventDefault();
    const normalizedEmail = emailInput.trim().toLowerCase();
    sessionStorage.setItem("moviebookCustomerEmail", normalizedEmail);
    setEmail(normalizedEmail);
  }

  return (
    <main className="container py-5">
      <p className="eyebrow mb-1">YOUR MOVIE PICKS</p>
      <h1 className="h2 fw-bold">My watchlist</h1>
      <p className="text-secondary">Use your booking email to save and view favourite movies.</p>
      <form className="booking-search mt-4" onSubmit={viewWatchlist}>
        <label className="form-label" htmlFor="watchlist-email">Email address</label>
        <div className="input-group">
          <input id="watchlist-email" className="form-control" type="email" value={emailInput} onChange={(event) => setEmailInput(event.target.value)} maxLength="254" placeholder="you@example.com" required />
          <button className="btn btn-primary" type="submit">View watchlist</button>
        </div>
      </form>
      {watchlistState.loading && email && <Status loading />}
      {watchlistState.error && <Status error={watchlistState.error} />}
      {!watchlistState.loading && !watchlistState.error && watchlistState.data && (
        !email
          ? <div className="alert alert-light border mt-4">Enter your email address to view your saved movies.</div>
          : watchlistState.data.length
            ? <MovieGrid movies={watchlistState.data} customerEmail={email} onFavoriteChange={() => setRefresh((current) => current + 1)} />
            : <div className="alert alert-light border mt-4">Your watchlist is empty. Add movies using the heart icon.</div>
      )}
    </main>
  );
}

function MoviePage() {
  const { id } = useParams();
  const movieState = useLoad(() => getMovie(id), [id]);
  const theatreState = useLoad(getTheatres, []);
  const [selectedTheatre, setSelectedTheatre] = useState("");
  React.useEffect(() => {
    if (!selectedTheatre && theatreState.data?.length) setSelectedTheatre(String(theatreState.data[0].id));
  }, [selectedTheatre, theatreState.data]);
  const showState = useLoad(() => getShows(id, selectedTheatre), [id, selectedTheatre]);
  const availableShows = showState.data?.filter((show) => show.available_seats > 0) || [];
  return (
    <main className="container py-5">
      <Link to="/" className="back-link">← All movies</Link>
      <Status loading={movieState.loading} error={movieState.error} />
      {movieState.data && (
        <div className="row g-4 mt-2 align-items-center">
          <div className="col-md-4"><img className="detail-poster" src={movieState.data.poster_url} alt={`${movieState.data.title} poster`} /></div>
          <div className="col-md-8">
            <span className="badge genre-badge mb-3">{movieState.data.genre}</span>
            <h1 className="display-6 fw-bold">{movieState.data.title}</h1>
            <p className="text-secondary">{movieState.data.duration} min · {movieState.data.genre}</p>
            <p className="lead fs-6">{movieState.data.description}</p>
            <h2 className="h5 fw-bold mt-4">Choose a show</h2>
            <Status loading={theatreState.loading} error={theatreState.error} />
            {theatreState.data && (
              <div className="mb-3">
                <label className="form-label" htmlFor="booking-theatre">Theatre</label>
                <select
                  id="booking-theatre"
                  className="form-select"
                  value={selectedTheatre}
                  onChange={(event) => setSelectedTheatre(event.target.value)}
                >
                  {theatreState.data.map((theatre) => (
                    <option value={theatre.id} key={theatre.id}>{theatre.name} · {theatre.location}</option>
                  ))}
                </select>
              </div>
            )}
            <Status loading={showState.loading} error={showState.error} />
            {showState.data && availableShows.length > 0 && (
              <div className="d-flex gap-2 flex-wrap">
                {availableShows.map((show) => (
                  <Link key={show.id} className="show-option" to={`/shows/${show.id}`}>
                    <span>{formatDate(show.show_time)}</span><strong>{formatTime(show.show_time)}</strong>
                    <small>{show.theatre_name} · {show.screen_name}</small>
                    <small>Regular ${Number(show.price_regular).toFixed(2)} · Premium ${Number(show.price_premium).toFixed(2)} · VIP ${Number(show.price_vip).toFixed(2)}</small>
                  </Link>
                ))}
              </div>
            )}
            {showState.data && availableShows.length === 0 && (
              <p className="text-secondary">No available shows at this theatre yet.</p>
            )}
          </div>
        </div>
      )}
      {movieState.data && <MovieReviews movieId={Number(id)} />}
    </main>
  );
}

function MovieReviews({ movieId }) {
  const [refresh, setRefresh] = useState(0);
  const reviewState = useLoad(() => getMovieReviews(movieId), [movieId, refresh]);
  const [sort, setSort] = useState("NEWEST");
  const [bookingId, setBookingId] = useState("");
  const [email, setEmail] = useState("");
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [notice, setNotice] = useState("");

  async function submitReview(event) {
    event.preventDefault();
    setSubmitting(true);
    setSubmitError("");
    setNotice("");
    try {
      await createMovieReview({
        movieId,
        bookingId: Number(bookingId),
        email,
        rating,
        review,
      });
      setBookingId("");
      setEmail("");
      setRating(0);
      setReview("");
      setNotice("Thanks for sharing your review.");
      setRefresh((current) => current + 1);
    } catch (error) {
      setSubmitError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  const reviews = reviewState.data?.reviews || [];
  const sortedReviews = [...reviews].sort((first, second) => {
    if (sort === "HIGHEST") return second.rating - first.rating || second.id - first.id;
    if (sort === "LOWEST") return first.rating - second.rating || second.id - first.id;
    return new Date(second.created_at) - new Date(first.created_at) || second.id - first.id;
  });

  return (
    <section className="movie-reviews mt-5" aria-labelledby="movie-reviews-heading">
      <div className="review-section-heading">
        <div>
          <p className="eyebrow mb-1">AUDIENCE REVIEWS</p>
          <h2 className="h3 fw-bold" id="movie-reviews-heading">Ratings and reviews</h2>
        </div>
        {reviewState.data?.review_count > 0 && (
          <p className="review-average mb-0">
            <strong><span aria-hidden="true">★</span> {Number(reviewState.data.average_rating).toFixed(1)}</strong>
            <span className="text-secondary"> / 5 · {reviewState.data.review_count} review{reviewState.data.review_count === 1 ? "" : "s"}</span>
          </p>
        )}
      </div>
      <Status loading={reviewState.loading} error={reviewState.error} />
      {reviewState.data && (
        <>
          {reviewState.data.review_count > 0 && (
            <div className="rating-breakdown mt-3" aria-label="Rating distribution">
              {[5, 4, 3, 2, 1].map((stars) => {
                const count = reviewState.data.rating_breakdown[stars];
                const width = `${(count / reviewState.data.review_count) * 100}%`;
                return (
                  <div className="rating-breakdown-row" key={stars}>
                    <span>{stars} <span aria-hidden="true">★</span></span>
                    <div className="rating-breakdown-track"><span style={{ width }} /></div>
                    <small>{count}</small>
                  </div>
                );
              })}
            </div>
          )}
          <form className="review-form mt-4" onSubmit={submitReview}>
            <h3 className="h5 fw-bold">Write a review</h3>
            <p className="small text-secondary">Reviews are available after your booked show has finished. Use the booking ID and email from your reservation.</p>
            <div className="row g-3">
              <div className="col-md-4">
                <label className="form-label" htmlFor="review-booking-id">Booking ID</label>
                <input id="review-booking-id" className="form-control" type="number" min="1" step="1" value={bookingId} onChange={(event) => setBookingId(event.target.value)} required />
              </div>
              <div className="col-md-8">
                <label className="form-label" htmlFor="review-email">Booking email</label>
                <input id="review-email" className="form-control" type="email" maxLength="254" value={email} onChange={(event) => setEmail(event.target.value)} required />
              </div>
              <div className="col-12">
                <span className="form-label d-block">Your rating</span>
                <div className="review-star-input" role="group" aria-label="Choose a rating from 1 to 5 stars">
                  {[1, 2, 3, 4, 5].map((stars) => (
                    <button
                      aria-label={`${stars} star${stars === 1 ? "" : "s"}`}
                      aria-pressed={rating === stars}
                      className={stars <= rating ? "active" : ""}
                      key={stars}
                      onClick={() => setRating(stars)}
                      type="button"
                    >★</button>
                  ))}
                  <span className="small text-secondary">{rating ? `${rating} out of 5` : "Select 1–5 stars"}</span>
                </div>
              </div>
              <div className="col-12">
                <label className="form-label" htmlFor="review-text">Your review</label>
                <textarea id="review-text" className="form-control" rows="3" minLength="3" maxLength="500" value={review} onChange={(event) => setReview(event.target.value)} placeholder="Share a few thoughts about the movie…" required />
                <small className="text-secondary">{review.trim().length}/500 characters</small>
              </div>
            </div>
            {submitError && <div className="alert alert-danger mt-3 mb-0" role="alert">{submitError}</div>}
            {notice && <div className="alert alert-success mt-3 mb-0" role="status">{notice}</div>}
            <button className="btn btn-primary mt-3" type="submit" disabled={submitting || !rating}>
              {submitting ? "Submitting…" : "Submit review"}
            </button>
          </form>
          <div className="reviews-toolbar mt-5">
            <h3 className="h5 fw-bold mb-0">All reviews ({reviewState.data.review_count})</h3>
            {reviews.length > 1 && (
              <div>
                <label className="form-label mb-1" htmlFor="review-sort">Sort reviews</label>
                <select id="review-sort" className="form-select form-select-sm" value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="NEWEST">Newest first</option>
                  <option value="HIGHEST">Highest rated</option>
                  <option value="LOWEST">Lowest rated</option>
                </select>
              </div>
            )}
          </div>
          {!reviews.length ? <p className="text-secondary mt-3">No reviews yet. Be the first after seeing the movie.</p> : (
            <div className="review-list mt-3">
              {sortedReviews.map((item) => (
                <article className="review-card" key={item.id}>
                  <div className="review-card-heading">
                    <strong>{item.customer_name}</strong>
                    <time className="small text-secondary" dateTime={item.created_at}>{formatReviewDate(item.created_at)}</time>
                  </div>
                  <p className="review-card-rating" aria-label={`${item.rating} out of 5 stars`}>
                    <span aria-hidden="true">{"★".repeat(item.rating)}{"☆".repeat(5 - item.rating)}</span>
                    <small>{item.rating}/5</small>
                  </p>
                  <p className="mb-0 review-card-text">{item.review_text}</p>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function SeatPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [refresh, setRefresh] = useState(0);
  const { loading, error, data } = useLoad(() => getSeats(id), [id, refresh]);
  const [selected, setSelected] = useState([]);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState(
    () => sessionStorage.getItem("moviebookCustomerEmail") || "",
  );
  const [couponInput, setCouponInput] = useState("");
  const [couponQuote, setCouponQuote] = useState(null);
  const [couponError, setCouponError] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [bookingError, setBookingError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const selectedSeatDetails = (data?.seats || []).filter((seat) => selected.includes(seat.seat_number));
  const originalAmount = Number(selectedSeatDetails
    .reduce((total, seat) => total + Number(seat.ticket_price), 0)
    .toFixed(2));
  const discountAmount = couponQuote?.original_amount === originalAmount ? couponQuote.discount_amount : 0;
  const finalAmount = Number((originalAmount - discountAmount).toFixed(2));

  function toggleSeat(seat) {
    setSelected((current) => current.includes(seat)
      ? current.filter((value) => value !== seat)
      : [...current, seat]);
    setCouponQuote(null);
    setCouponError("");
  }

  async function applyCoupon() {
    setCouponError("");
    setCouponQuote(null);
    setApplyingCoupon(true);
    try {
      const quote = await validateCoupon(couponInput, originalAmount);
      setCouponQuote(quote);
    } catch (error) {
      setCouponError(error.message);
    } finally {
      setApplyingCoupon(false);
    }
  }

  async function submitBooking(event) {
    event.preventDefault();
    setBookingError("");
    setSubmitting(true);
    try {
      const booking = await createBooking({
        showId: Number(id),
        customerName,
        customerEmail,
        seats: selected,
        ...(couponQuote ? { couponCode: couponQuote.code } : {}),
      });
      sessionStorage.setItem("moviebookCustomerEmail", customerEmail.trim().toLowerCase());
      navigate(`/confirmation/${booking.id}`, { state: { booking } });
    } catch (submitError) {
      setBookingError(submitError.message);
      if (submitError.status === 409 && submitError.message.includes("selected seats")) {
        setSelected([]);
        setRefresh((current) => current + 1);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="container py-5">
      <Link to="/" className="back-link">← All movies</Link>
      <Status loading={loading} error={error} />
      {data && (
        <>
          <div className="text-center mt-4 mb-4">
            <p className="eyebrow mb-1">SELECT YOUR SEATS</p>
            <h1 className="h3 fw-bold">{data.show.movie_title}</h1>
            <p className="text-secondary mb-1">{formatDate(data.show.show_time)} · {formatTime(data.show.show_time)}</p>
            <p className="text-secondary mb-1">{data.show.theatre_name} · {data.show.screen_name}</p>
            <p className="small text-secondary mb-0">{data.show.theatre_address}</p>
          </div>
          <div className="screen mx-auto mb-4">{data.show.screen_name.toUpperCase()}</div>
          <div className="seat-legend mb-4">
            <span><i className="seat-dot regular-dot" />Regular</span>
            <span><i className="seat-dot premium-dot" />Premium</span>
            <span><i className="seat-dot vip-dot" />VIP</span>
            <span><i className="seat-dot selected-dot" />Selected</span>
            <span><i className="seat-dot booked-dot" />Booked</span>
          </div>
          <div className="seat-grid">
            {data.seats.map((seatData) => {
              const seat = seatData.seat_number;
              const booked = Boolean(seatData.booked);
              const active = selected.includes(seat);
              return (
                <button
                  type="button"
                  key={seat}
                  className={`seat ${booked ? "booked" : active ? "selected" : seatData.category.toLowerCase()}`}
                  disabled={booked}
                  aria-label={`Seat ${seat}, ${seatData.category}, $${Number(seatData.ticket_price).toFixed(2)}${booked ? ", booked" : active ? ", selected" : ", available"}`}
                  aria-pressed={active}
                  onClick={() => toggleSeat(seat)}
                ><span>{seat}</span><small>${Number(seatData.ticket_price).toFixed(2)}</small></button>
              );
            })}
          </div>
          <div className="booking-form-wrap mx-auto mt-5">
            <div className="d-flex justify-content-between border-bottom pb-3 mb-3">
              <span>{selected.length} seat{selected.length === 1 ? "" : "s"} selected</span>
              <strong>Payable: ${finalAmount.toFixed(2)}</strong>
            </div>
            {selectedSeatDetails.length > 0 && (
              <div className="selected-seat-prices mb-3">
                {selectedSeatDetails.map((seat) => (
                  <span key={seat.seat_number}>Seat {seat.seat_number} · {seat.category} · ${Number(seat.ticket_price).toFixed(2)}</span>
                ))}
              </div>
            )}
            <form onSubmit={submitBooking}>
              <div className="coupon-entry mb-3">
                <label className="form-label" htmlFor="booking-coupon">Coupon code</label>
                <div className="input-group">
                  <input id="booking-coupon" className="form-control text-uppercase" value={couponInput} onChange={(event) => { setCouponInput(event.target.value); setCouponQuote(null); setCouponError(""); }} maxLength="32" placeholder="Enter code" />
                  <button className="btn btn-outline-primary" type="button" onClick={applyCoupon} disabled={!selected.length || applyingCoupon || !couponInput.trim()}>
                    {applyingCoupon ? "Applying…" : "Apply"}
                  </button>
                </div>
                {couponError && <p className="small text-danger mt-2 mb-0" role="alert">{couponError}</p>}
                {couponQuote && <p className="small text-success mt-2 mb-0" role="status">{couponQuote.code} applied.</p>}
              </div>
              <div className="booking-total-breakdown mb-3" aria-live="polite">
                <div><span>Original amount</span><strong>${originalAmount.toFixed(2)}</strong></div>
                <div><span>Discount</span><strong>−${discountAmount.toFixed(2)}</strong></div>
                <div className="booking-payable"><span>Final payable amount</span><strong>${finalAmount.toFixed(2)}</strong></div>
              </div>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label" htmlFor="customer-name">Your name</label>
                  <input id="customer-name" className="form-control" value={customerName} onChange={(event) => setCustomerName(event.target.value)} minLength="2" maxLength="100" required />
                </div>
                <div className="col-md-6">
                  <label className="form-label" htmlFor="customer-email">Email address</label>
                  <input id="customer-email" className="form-control" type="email" value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} maxLength="254" required />
                </div>
              </div>
              {bookingError && <div className="alert alert-danger mt-3 mb-0">{bookingError}</div>}
              <button className="btn btn-primary w-100 mt-4" type="submit" disabled={!selected.length || submitting}>
                {submitting ? "Confirming…" : "Confirm booking"}
              </button>
              <p className="small text-secondary text-center mt-2 mb-0">No payment required for this reservation.</p>
            </form>
          </div>
        </>
      )}
    </main>
  );
}

function ConfirmationPage() {
  const { id } = useParams();
  const { state } = useLocation();
  const booking = state?.booking;
  return (
    <main className="container py-5">
      <div className="confirmation-card mx-auto text-center">
        <div className="confirmation-check">✓</div>
        <p className="eyebrow mb-1">YOU'RE ALL SET</p>
        <h1 className="h2 fw-bold">Booking confirmed</h1>
        <p className="text-secondary">Your seats are reserved. Enjoy the show!</p>
        <div className="confirmation-details text-start mt-4">
          <p><span>Booking ID</span><strong>#{booking?.id || id}</strong></p>
          {booking && <>
            <p><span>Movie</span><strong>{booking.movie_title}</strong></p>
            <p><span>Showtime</span><strong>{formatDate(booking.show_time)} · {formatTime(booking.show_time)}</strong></p>
            <p><span>Theatre</span><strong>{booking.theatre_name}</strong></p>
            <p><span>Location</span><strong>{booking.theatre_location}</strong></p>
            <p><span>Address</span><strong>{booking.theatre_address}</strong></p>
            <p><span>Screen</span><strong>{booking.screen_name}</strong></p>
            <p><span>Seats</span><strong>{booking.seats.join(", ")}</strong></p>
            <p className="d-block"><span>Seat pricing</span>{booking.seat_details?.map((seat) => (
              <strong className="d-block text-end" key={seat.seat_number}>
                Seat {seat.seat_number} · {seat.seat_category} · ${Number(seat.ticket_price).toFixed(2)}
              </strong>
            ))}</p>
            <p><span>Original amount</span><strong>${Number(booking.original_amount ?? booking.total_amount).toFixed(2)}</strong></p>
            {booking.coupon_code && <p><span>Coupon</span><strong>{booking.coupon_code}</strong></p>}
            <p><span>Discount</span><strong>−${Number(booking.discount_amount || 0).toFixed(2)}</strong></p>
            <p className="mb-0"><span>Final payable amount</span><strong>${Number(booking.final_amount ?? booking.total_amount).toFixed(2)}</strong></p>
          </>}
        </div>
        {!booking && <p className="small text-secondary mt-3">Keep your booking ID for your records.</p>}
        {booking?.status === "CONFIRMED" && <TicketPass booking={booking} />}
        <Link to="/bookings" className="btn btn-primary w-100 mt-4">View my bookings</Link>
        <Link to="/" className="btn btn-link mt-2">Back to movies</Link>
      </div>
    </main>
  );
}

function TicketPass({ booking }) {
  const qrRef = React.useRef(null);
  const [downloadError, setDownloadError] = useState("");

  function downloadTicket() {
    const qrSvg = qrRef.current?.querySelector("svg");
    if (!qrSvg) {
      setDownloadError("The QR code is not ready yet. Please try again.");
      return;
    }

    const qrMarkup = new XMLSerializer().serializeToString(qrSvg).replace(
      "<svg ",
      '<svg x="540" y="58" ',
    );
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="740" height="280" viewBox="0 0 740 280">
      <rect width="740" height="280" rx="20" fill="#ffffff" stroke="#dbe2ea" stroke-width="2"/>
      <text x="32" y="45" fill="#2563eb" font-family="Arial, sans-serif" font-size="15" font-weight="700">MOVIEBOOK TICKET</text>
      <text x="32" y="88" fill="#172033" font-family="Arial, sans-serif" font-size="26" font-weight="700" textLength="470" lengthAdjust="spacingAndGlyphs">${escapeXml(booking.movie_title)}</text>
      <text x="32" y="126" fill="#475569" font-family="Arial, sans-serif" font-size="17">Booking #${booking.id}</text>
      <text x="32" y="160" fill="#475569" font-family="Arial, sans-serif" font-size="17">${escapeXml(`${formatDate(booking.show_time)} · ${formatTime(booking.show_time)}`)}</text>
      <text x="32" y="194" fill="#475569" font-family="Arial, sans-serif" font-size="17">Seats: ${escapeXml(booking.seats.join(", "))}</text>
      <text x="32" y="228" fill="#475569" font-family="Arial, sans-serif" font-size="17">Total: $${Number(booking.total_amount).toFixed(2)}</text>
      ${qrMarkup}
    </svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `moviebook-ticket-${booking.id}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloadError("");
  }

  return (
    <div className="ticket-pass">
      <div className="ticket-qr" ref={qrRef} data-qr-value={`MOVIEBOOK:${booking.id}`}>
        <QRCodeSVG value={`MOVIEBOOK:${booking.id}`} size={144} level="M" includeMargin />
      </div>
      <p className="small text-secondary mb-2">Show this QR code at the theatre. It contains only your booking ID.</p>
      <button className="btn btn-outline-primary btn-sm" type="button" onClick={downloadTicket}>Download ticket</button>
      {downloadError && <p className="small text-danger mt-2 mb-0" role="alert">{downloadError}</p>}
    </div>
  );
}

function BookingsPage() {
  const [email, setEmail] = useState("");
  const [searchState, setSearchState] = useState({ loading: false, error: "", data: null });

  async function search(event) {
    event.preventDefault();
    setSearchState({ loading: true, error: "", data: null });
    try {
      const data = await getBookings(email);
      sessionStorage.setItem("moviebookCustomerEmail", email.trim().toLowerCase());
      setSearchState({ loading: false, error: "", data });
    } catch (error) {
      setSearchState({ loading: false, error: error.message, data: null });
    }
  }

  return (
    <main className="container py-5 history-page">
      <p className="eyebrow mb-1">YOUR TICKETS</p>
      <h1 className="h2 fw-bold">My bookings</h1>
      <p className="text-secondary">Enter the email address used when booking.</p>
      <form className="booking-search mt-4" onSubmit={search}>
        <label className="form-label" htmlFor="search-email">Email address</label>
        <div className="input-group">
          <input id="search-email" className="form-control" type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength="254" placeholder="you@example.com" required />
          <button className="btn btn-primary" type="submit">Search bookings</button>
        </div>
      </form>
      {searchState.loading && <Status loading />}
      {searchState.error && <Status error={searchState.error} />}
      {searchState.data && (searchState.data.length ? (
        <div className="booking-list mt-4">
          {searchState.data.map((booking) => (
            <article className="booking-history-card" key={booking.id}>
              <div className="booking-history-details">
                <p className="eyebrow mb-1">BOOKING #{booking.id}</p>
                <h2 className="h5 fw-bold mb-1">{booking.movie_title}</h2>
                <p className="text-secondary small mb-1">{formatDate(booking.show_time)} · {formatTime(booking.show_time)}</p>
                <p className="small mb-1">{booking.theatre_name} · {booking.screen_name}</p>
                {booking.coupon_code && <p className="small text-success mb-1">{booking.coupon_code} · saved ${Number(booking.discount_amount).toFixed(2)}</p>}
                <p className="small mb-0">
                  Seats: {booking.seat_details.map((seat) => `${seat.seat_number} ${seat.seat_category} $${Number(seat.ticket_price).toFixed(2)}`).join(", ")}
                </p>
              </div>
              <div className="booking-history-ticket">
                {booking.coupon_code && <small className="text-secondary">Was ${Number(booking.original_amount).toFixed(2)}</small>}
                <strong>${Number(booking.final_amount ?? booking.total_amount).toFixed(2)}</strong>
                {booking.status === "CONFIRMED"
                  ? <TicketPass booking={booking} />
                  : <span className="small text-danger">Cancelled tickets are not valid.</span>}
              </div>
            </article>
          ))}
        </div>
      ) : <div className="alert alert-light border mt-4">No bookings found for that email address.</div>)}
    </main>
  );
}

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function formatTime(value) {
  return new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatReviewDate(value) {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function escapeXml(value) {
  return String(value).replace(/[<>&'"]/g, (character) => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    "'": "&apos;",
    "\"": "&quot;",
  })[character]);
}

export default function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/movies/:id" element={<MoviePage />} />
        <Route path="/shows/:id" element={<SeatPage />} />
        <Route path="/confirmation/:id" element={<ConfirmationPage />} />
        <Route path="/bookings" element={<BookingsPage />} />
        <Route path="/watchlist" element={<WatchlistPage />} />
        <Route path="/admin/*" element={<AdminPage />} />
        <Route path="*" element={<main className="container py-5"><h1 className="h3">Page not found</h1><Link to="/">Back to movies</Link></main>} />
      </Routes>
      <footer className="site-footer">MovieBook · Your seat is waiting.</footer>
    </>
  );
}
