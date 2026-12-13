import React, { useState } from "react";
import { Link, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { getBookings, getMovie, getMovies, getSeats, getShows, createBooking } from "./api";
import AdminPage from "./AdminPage.jsx";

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
  return (
    <>
      <section className="hero">
        <div className="container py-5">
          <p className="eyebrow mb-2">YOUR NEXT MOVIE NIGHT</p>
          <h1 className="display-5 fw-bold">Stories worth<br />the big screen.</h1>
          <p className="text-secondary mt-3 mb-0">Pick a movie, choose your seats, and enjoy the show.</p>
        </div>
      </section>
      <main className="container py-4">
        <div className="section-heading">
          <div><p className="eyebrow mb-1">NOW SHOWING</p><h2 className="h3 fw-bold">Find your film</h2></div>
        </div>
        <Status loading={loading} error={error} />
        {!loading && !error && (
          <div className="row g-4 mt-1">
            {movies.map((movie) => (
              <div className="col-12 col-sm-6 col-lg-4 col-xl-3" key={movie.id}>
                <article className="movie-card h-100">
                  <img className="movie-poster" src={movie.poster_url} alt={`${movie.title} poster`} />
                  <div className="p-3">
                    <div className="d-flex justify-content-between align-items-start gap-2">
                      <h3 className="h5 fw-bold mb-1">{movie.title}</h3>
                      <span className="badge genre-badge">{movie.genre}</span>
                    </div>
                    <p className="small text-secondary mb-2">{movie.duration} min</p>
                    <p className="movie-description">{movie.description}</p>
                    <Link className="btn btn-primary w-100 mt-2" to={`/movies/${movie.id}`}>Book now</Link>
                  </div>
                </article>
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}

function MoviePage() {
  const { id } = useParams();
  const movieState = useLoad(() => getMovie(id), [id]);
  const showState = useLoad(() => getShows(id), [id]);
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
            <Status loading={showState.loading} error={showState.error} />
            {showState.data && (
              <div className="d-flex gap-2 flex-wrap">
                {showState.data.map((show) => (
                  <Link key={show.id} className="show-option" to={`/shows/${show.id}`}>
                    <span>{formatDate(show.show_time)}</span><strong>{formatTime(show.show_time)}</strong>
                    <small>${Number(show.ticket_price).toFixed(2)} / ticket</small>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function SeatPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [refresh, setRefresh] = useState(0);
  const { loading, error, data } = useLoad(() => getSeats(id), [id, refresh]);
  const [selected, setSelected] = useState([]);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function toggleSeat(seat) {
    setSelected((current) => current.includes(seat)
      ? current.filter((value) => value !== seat)
      : [...current, seat]);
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
      });
      navigate(`/confirmation/${booking.id}`, { state: { booking } });
    } catch (submitError) {
      setBookingError(submitError.message);
      if (submitError.status === 409) {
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
            <p className="fw-semibold">${Number(data.show.ticket_price).toFixed(2)} per ticket</p>
          </div>
          <div className="screen mx-auto mb-4">SCREEN</div>
          <div className="seat-legend mb-4">
            <span><i className="seat-dot available-dot" />Available</span>
            <span><i className="seat-dot selected-dot" />Selected</span>
            <span><i className="seat-dot booked-dot" />Booked</span>
          </div>
          <div className="seat-grid">
            {Array.from({ length: 40 }, (_, index) => {
              const seat = index + 1;
              const booked = data.bookedSeats.includes(seat);
              const active = selected.includes(seat);
              return (
                <button
                  type="button"
                  key={seat}
                  className={`seat ${booked ? "booked" : active ? "selected" : "available"}`}
                  disabled={booked}
                  aria-label={`Seat ${seat}${booked ? ", booked" : active ? ", selected" : ", available"}`}
                  aria-pressed={active}
                  onClick={() => toggleSeat(seat)}
                >{seat}</button>
              );
            })}
          </div>
          <div className="booking-form-wrap mx-auto mt-5">
            <div className="d-flex justify-content-between border-bottom pb-3 mb-3">
              <span>{selected.length} seat{selected.length === 1 ? "" : "s"} selected</span>
              <strong>Total: ${(selected.length * Number(data.show.ticket_price)).toFixed(2)}</strong>
            </div>
            <form onSubmit={submitBooking}>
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
            <p><span>Seats</span><strong>{booking.seats.join(", ")}</strong></p>
            <p className="mb-0"><span>Total</span><strong>${Number(booking.total_amount).toFixed(2)}</strong></p>
          </>}
        </div>
        {!booking && <p className="small text-secondary mt-3">Keep your booking ID for your records.</p>}
        <Link to="/bookings" className="btn btn-primary w-100 mt-4">View my bookings</Link>
        <Link to="/" className="btn btn-link mt-2">Back to movies</Link>
      </div>
    </main>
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
              <div>
                <p className="eyebrow mb-1">BOOKING #{booking.id}</p>
                <h2 className="h5 fw-bold mb-1">{booking.movie_title}</h2>
                <p className="text-secondary small mb-1">{formatDate(booking.show_time)} · {formatTime(booking.show_time)}</p>
                <p className="small mb-0">Seats: {booking.seats.join(", ")}</p>
              </div>
              <strong>${Number(booking.total_amount).toFixed(2)}</strong>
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
        <Route path="/admin/*" element={<AdminPage />} />
        <Route path="*" element={<main className="container py-5"><h1 className="h3">Page not found</h1><Link to="/">Back to movies</Link></main>} />
      </Routes>
      <footer className="site-footer">MovieBook · Your seat is waiting.</footer>
    </>
  );
}
