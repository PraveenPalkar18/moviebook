import { useEffect, useState } from "react";
import {
  deleteAdminMovie,
  deleteAdminCoupon,
  deleteAdminReview,
  deleteAdminShow,
  deleteAdminScreen,
  deleteAdminTheatre,
  getAdminBookings,
  getAdminCoupons,
  getAdminDashboard,
  getAdminMovies,
  getAdminReviews,
  getAdminScreens,
  getAdminShows,
  getAdminTheatres,
  loginAdmin,
  saveAdminMovie,
  saveAdminCoupon,
  saveAdminShow,
  saveAdminScreen,
  saveAdminTheatre,
  verifyAdminTicket,
} from "./api";

const sections = [
  { id: "overview", label: "Overview" },
  { id: "movies", label: "Movies" },
  { id: "theatres", label: "Theatres & screens" },
  { id: "shows", label: "Shows" },
  { id: "coupons", label: "Coupons" },
  { id: "bookings", label: "Bookings" },
  { id: "reviews", label: "Reviews" },
  { id: "verification", label: "Verify ticket" },
];

function localDateTime(value) {
  const date = value ? new Date(value) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function displayDate(value) {
  return new Date(value).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatCurrency(value) {
  return `$${Number(value).toFixed(2)}`;
}

function AdminLogin({ onLogin }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await onLogin(username, password);
    } catch (loginError) {
      setError(loginError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="container py-5">
      <section className="admin-login-card mx-auto">
        <p className="eyebrow mb-1">MOVIEBOOK ADMIN</p>
        <h1 className="h3 fw-bold">Sign in to manage bookings</h1>
        <p className="text-secondary">Use the admin credentials configured on the server.</p>
        <form onSubmit={submit}>
          <label className="form-label" htmlFor="admin-username">Username</label>
          <input
            id="admin-username"
            className="form-control mb-3"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
          />
          <label className="form-label" htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            className="form-control"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {error && <div className="alert alert-danger mt-3 mb-0">{error}</div>}
          <button className="btn btn-primary w-100 mt-4" type="submit" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </section>
    </main>
  );
}

function MovieForm({ movie, onSave, onCancel, saving, error }) {
  const [form, setForm] = useState(() => ({
    title: movie?.title || "",
    description: movie?.description || "",
    genre: movie?.genre || "",
    duration: movie?.duration || "",
    poster_url: movie?.poster_url || "",
  }));

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function submit(event) {
    event.preventDefault();
    onSave({ ...form, duration: Number(form.duration) });
  }

  return (
    <form className="admin-edit-form" onSubmit={submit}>
      <h2 className="h5 fw-bold">{movie ? "Edit movie" : "Add a movie"}</h2>
      <div className="row g-3">
        <div className="col-md-6">
          <label className="form-label" htmlFor="movie-title">Title</label>
          <input id="movie-title" className="form-control" value={form.title} maxLength="120" onChange={(event) => update("title", event.target.value)} required />
        </div>
        <div className="col-md-3">
          <label className="form-label" htmlFor="movie-genre">Genre</label>
          <input id="movie-genre" className="form-control" value={form.genre} maxLength="50" onChange={(event) => update("genre", event.target.value)} required />
        </div>
        <div className="col-md-3">
          <label className="form-label" htmlFor="movie-duration">Duration (minutes)</label>
          <input id="movie-duration" className="form-control" type="number" min="1" max="600" value={form.duration} onChange={(event) => update("duration", event.target.value)} required />
        </div>
        <div className="col-12">
          <label className="form-label" htmlFor="movie-description">Description</label>
          <textarea id="movie-description" className="form-control" rows="2" maxLength="1000" value={form.description} onChange={(event) => update("description", event.target.value)} required />
        </div>
        <div className="col-12">
          <label className="form-label" htmlFor="movie-poster">Poster URL</label>
          <input id="movie-poster" className="form-control" type="url" maxLength="2000" value={form.poster_url} onChange={(event) => update("poster_url", event.target.value)} required />
        </div>
      </div>
      {error && <div className="alert alert-danger mt-3 mb-0">{error}</div>}
      <div className="d-flex gap-2 mt-3">
        <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save movie"}</button>
        <button className="btn btn-outline-secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}

function ShowForm({ show, movies, screens, onSave, onCancel, saving, error }) {
  const [form, setForm] = useState(() => ({
    movie_id: show?.movie_id || movies[0]?.id || "",
    screen_id: show?.screen_id || screens[0]?.id || "",
    show_time: localDateTime(show?.show_time),
    price_regular: show?.price_regular ?? show?.ticket_price ?? "",
    price_premium: show?.price_premium ?? show?.ticket_price ?? "",
    price_vip: show?.price_vip ?? show?.ticket_price ?? "",
  }));

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function submit(event) {
    event.preventDefault();
    onSave({
      movie_id: Number(form.movie_id),
      screen_id: Number(form.screen_id),
      show_time: form.show_time,
      price_regular: Number(form.price_regular),
      price_premium: Number(form.price_premium),
      price_vip: Number(form.price_vip),
    });
  }

  return (
    <form className="admin-edit-form" onSubmit={submit}>
      <h2 className="h5 fw-bold">{show ? "Edit show" : "Add a show"}</h2>
      <div className="row g-3">
        <div className="col-md-4">
          <label className="form-label" htmlFor="show-movie">Movie</label>
          <select id="show-movie" className="form-select" value={form.movie_id} onChange={(event) => update("movie_id", event.target.value)} required>
            {movies.map((movie) => <option value={movie.id} key={movie.id}>{movie.title}</option>)}
          </select>
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="show-time">Date and time</label>
          <input id="show-time" className="form-control" type="datetime-local" value={form.show_time} onChange={(event) => update("show_time", event.target.value)} required />
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="show-screen">Theatre screen</label>
          <select id="show-screen" className="form-select" value={form.screen_id} onChange={(event) => update("screen_id", event.target.value)} required>
            {screens.map((screen) => <option value={screen.id} key={screen.id}>{screen.theatre_name} · {screen.name}</option>)}
          </select>
        </div>
        {["regular", "premium", "vip"].map((category) => (
          <div className="col-md-4" key={category}>
            <label className="form-label" htmlFor={`show-price-${category}`}>{category[0].toUpperCase() + category.slice(1)} price ($)</label>
            <input id={`show-price-${category}`} className="form-control" type="number" min="0.01" max="10000" step="0.01" value={form[`price_${category}`]} onChange={(event) => update(`price_${category}`, event.target.value)} required />
          </div>
        ))}
      </div>
      {error && <div className="alert alert-danger mt-3 mb-0">{error}</div>}
      <div className="d-flex gap-2 mt-3">
        <button className="btn btn-primary" type="submit" disabled={saving || movies.length === 0 || screens.length === 0}>{saving ? "Saving…" : "Save show"}</button>
        <button className="btn btn-outline-secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}

function TheatreForm({ theatre, onSave, onCancel, saving, error }) {
  const [form, setForm] = useState(() => ({
    name: theatre?.name || "",
    location: theatre?.location || "",
    address: theatre?.address || "",
  }));
  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }
  return (
    <form className="admin-edit-form" onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
      <h2 className="h5 fw-bold">{theatre ? "Edit theatre" : "Add a theatre"}</h2>
      <div className="row g-3">
        <div className="col-md-4">
          <label className="form-label" htmlFor="theatre-name">Theatre name</label>
          <input id="theatre-name" className="form-control" value={form.name} maxLength="120" onChange={(event) => update("name", event.target.value)} required />
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="theatre-location">Location</label>
          <input id="theatre-location" className="form-control" value={form.location} maxLength="120" onChange={(event) => update("location", event.target.value)} required />
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="theatre-address">Address</label>
          <input id="theatre-address" className="form-control" value={form.address} maxLength="300" onChange={(event) => update("address", event.target.value)} required />
        </div>
      </div>
      {error && <div className="alert alert-danger mt-3 mb-0">{error}</div>}
      <div className="d-flex gap-2 mt-3">
        <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save theatre"}</button>
        <button className="btn btn-outline-secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}

function ScreenForm({ screen, theatres, onSave, onCancel, saving, error }) {
  const [form, setForm] = useState(() => ({
    theatre_id: screen?.theatre_id || theatres[0]?.id || "",
    name: screen?.name || "",
    capacity: screen?.capacity || 40,
  }));
  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }
  return (
    <form className="admin-edit-form" onSubmit={(event) => {
      event.preventDefault();
      onSave({ ...form, theatre_id: Number(form.theatre_id), capacity: Number(form.capacity) });
    }}>
      <h2 className="h5 fw-bold">{screen ? "Edit screen" : "Add a screen"}</h2>
      <div className="row g-3">
        <div className="col-md-4">
          <label className="form-label" htmlFor="screen-theatre">Theatre</label>
          <select id="screen-theatre" className="form-select" value={form.theatre_id} onChange={(event) => update("theatre_id", event.target.value)} required>
            {theatres.map((theatre) => <option value={theatre.id} key={theatre.id}>{theatre.name}</option>)}
          </select>
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="screen-name">Screen name</label>
          <input id="screen-name" className="form-control" value={form.name} maxLength="80" onChange={(event) => update("name", event.target.value)} required />
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="screen-capacity">Seating capacity</label>
          <input id="screen-capacity" className="form-control" type="number" min="1" max="300" step="1" value={form.capacity} onChange={(event) => update("capacity", event.target.value)} required />
        </div>
      </div>
      {error && <div className="alert alert-danger mt-3 mb-0">{error}</div>}
      <div className="d-flex gap-2 mt-3">
        <button className="btn btn-primary" type="submit" disabled={saving || !theatres.length}>{saving ? "Saving…" : "Save screen"}</button>
        <button className="btn btn-outline-secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}

function CouponForm({ coupon, onSave, onCancel, saving, error }) {
  const [form, setForm] = useState(() => ({
    code: coupon?.code || "",
    discount_type: coupon?.discount_type || "PERCENTAGE",
    discount_value: coupon?.discount_value ?? "",
    expires_at: coupon?.expires_at ? localDateTime(coupon.expires_at) : "",
    is_active: coupon ? Boolean(coupon.is_active) : true,
  }));

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function submit(event) {
    event.preventDefault();
    onSave({
      ...form,
      code: form.code.trim().toUpperCase(),
      discount_value: Number(form.discount_value),
      expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
    });
  }

  return (
    <form className="admin-edit-form" onSubmit={submit}>
      <h2 className="h5 fw-bold">{coupon ? "Edit coupon" : "Create a coupon"}</h2>
      <div className="row g-3">
        <div className="col-md-4">
          <label className="form-label" htmlFor="coupon-code">Coupon code</label>
          <input id="coupon-code" className="form-control text-uppercase" value={form.code} onChange={(event) => update("code", event.target.value)} minLength="2" maxLength="32" pattern="[A-Za-z0-9][A-Za-z0-9_-]{1,31}" required />
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="coupon-type">Discount type</label>
          <select id="coupon-type" className="form-select" value={form.discount_type} onChange={(event) => update("discount_type", event.target.value)}>
            <option value="PERCENTAGE">Percentage</option>
            <option value="FIXED">Fixed amount</option>
          </select>
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="coupon-value">Discount {form.discount_type === "PERCENTAGE" ? "(%)" : "($)"}</label>
          <input id="coupon-value" className="form-control" type="number" min="0.01" max={form.discount_type === "PERCENTAGE" ? "100" : "10000"} step="0.01" value={form.discount_value} onChange={(event) => update("discount_value", event.target.value)} required />
        </div>
        <div className="col-md-6">
          <label className="form-label" htmlFor="coupon-expiry">Expiration date and time (optional)</label>
          <input id="coupon-expiry" className="form-control" type="datetime-local" value={form.expires_at} onChange={(event) => update("expires_at", event.target.value)} />
        </div>
        <div className="col-md-6 d-flex align-items-end">
          <div className="form-check mb-2">
            <input id="coupon-active" className="form-check-input" type="checkbox" checked={form.is_active} onChange={(event) => update("is_active", event.target.checked)} />
            <label className="form-check-label" htmlFor="coupon-active">Coupon is active</label>
          </div>
        </div>
      </div>
      {error && <div className="alert alert-danger mt-3 mb-0">{error}</div>}
      <div className="d-flex gap-2 mt-3">
        <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save coupon"}</button>
        <button className="btn btn-outline-secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}

function AdminPage() {
  const [authenticated, setAuthenticated] = useState(() => Boolean(sessionStorage.getItem("adminToken")));
  const [activeSection, setActiveSection] = useState("overview");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [saving, setSaving] = useState(false);
  const [movieFormOpen, setMovieFormOpen] = useState(false);
  const [editingMovie, setEditingMovie] = useState(null);
  const [showFormOpen, setShowFormOpen] = useState(false);
  const [editingShow, setEditingShow] = useState(null);
  const [theatreFormOpen, setTheatreFormOpen] = useState(false);
  const [editingTheatre, setEditingTheatre] = useState(null);
  const [screenFormOpen, setScreenFormOpen] = useState(false);
  const [editingScreen, setEditingScreen] = useState(null);
  const [couponFormOpen, setCouponFormOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState(null);

  useEffect(() => {
    if (!authenticated) return undefined;
    let active = true;
    const loaders = {
      overview: getAdminDashboard,
      movies: getAdminMovies,
      theatres: getAdminTheatres,
      shows: getAdminShows,
      coupons: getAdminCoupons,
      bookings: getAdminBookings,
      reviews: getAdminReviews,
      verification: () => Promise.resolve([]),
    };

    setLoading(true);
    setLoadError("");
    loaders[activeSection]()
      .then((result) => active && setData(result))
      .catch((error) => {
        if (!active) return;
        if (error.status === 401) setAuthenticated(false);
        setLoadError(error.message);
      })
      .finally(() => active && setLoading(false));

    return () => { active = false; };
  }, [authenticated, activeSection, refresh]);

  async function signIn(username, password) {
    const result = await loginAdmin({ username, password });
    sessionStorage.setItem("adminToken", result.token);
    setAuthenticated(true);
  }

  function signOut() {
    sessionStorage.removeItem("adminToken");
    setAuthenticated(false);
    setData(null);
    setActiveSection("overview");
  }

  async function saveMovie(movie) {
    setSaving(true);
    setActionError("");
    try {
      await saveAdminMovie(movie, editingMovie?.id);
      setMovieFormOpen(false);
      setEditingMovie(null);
      setNotice(editingMovie ? "Movie updated." : "Movie added.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeMovie(movie) {
    if (!window.confirm(`Delete "${movie.title}"? This cannot be undone.`)) return;
    setActionError("");
    try {
      await deleteAdminMovie(movie.id);
      setNotice("Movie deleted.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function saveShow(show) {
    setSaving(true);
    setActionError("");
    try {
      await saveAdminShow(show, editingShow?.id);
      setShowFormOpen(false);
      setEditingShow(null);
      setNotice(editingShow ? "Show updated." : "Show added.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeShow(show) {
    if (!window.confirm(`Delete the ${displayDate(show.show_time)} show of "${show.movie_title}"?`)) return;
    setActionError("");
    try {
      await deleteAdminShow(show.id);
      setNotice("Show deleted.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function saveTheatre(theatre) {
    setSaving(true);
    setActionError("");
    try {
      await saveAdminTheatre(theatre, editingTheatre?.id);
      setTheatreFormOpen(false);
      setEditingTheatre(null);
      setNotice(editingTheatre ? "Theatre updated." : "Theatre added.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeTheatre(theatre) {
    if (!window.confirm(`Delete "${theatre.name}" and its screens?`)) return;
    setActionError("");
    try {
      await deleteAdminTheatre(theatre.id);
      setNotice("Theatre deleted.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function saveScreen(screen) {
    setSaving(true);
    setActionError("");
    try {
      await saveAdminScreen(screen, editingScreen?.id);
      setScreenFormOpen(false);
      setEditingScreen(null);
      setNotice(editingScreen ? "Screen updated." : "Screen added.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeScreen(screen) {
    if (!window.confirm(`Delete "${screen.name}"?`)) return;
    setActionError("");
    try {
      await deleteAdminScreen(screen.id);
      setNotice("Screen deleted.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function removeReview(review) {
    if (!window.confirm(`Remove this ${review.rating}-star review of "${review.movie_title}"?`)) return;
    setActionError("");
    try {
      await deleteAdminReview(review.id);
      setNotice("Review removed.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function saveCoupon(coupon) {
    setSaving(true);
    setActionError("");
    try {
      await saveAdminCoupon(coupon, editingCoupon?.id);
      setCouponFormOpen(false);
      setEditingCoupon(null);
      setNotice(editingCoupon ? "Coupon updated." : "Coupon created.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeCoupon(coupon) {
    if (!window.confirm(`Delete coupon "${coupon.code}"?`)) return;
    setActionError("");
    try {
      await deleteAdminCoupon(coupon.id);
      setNotice("Coupon deleted.");
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(error.message);
    }
  }

  function selectSection(section) {
    setActiveSection(section);
    setData(null);
    setLoading(true);
    setActionError("");
    setNotice("");
    setMovieFormOpen(false);
    setEditingMovie(null);
    setShowFormOpen(false);
    setEditingShow(null);
    setTheatreFormOpen(false);
    setEditingTheatre(null);
    setScreenFormOpen(false);
    setEditingScreen(null);
    setCouponFormOpen(false);
    setEditingCoupon(null);
  }

  if (!authenticated) return <AdminLogin onLogin={signIn} />;

  return (
    <main className="container py-5 admin-page">
      <div className="admin-title-row">
        <div>
          <p className="eyebrow mb-1">ADMINISTRATION</p>
          <h1 className="h2 fw-bold mb-0">MovieBook dashboard</h1>
        </div>
        <button className="btn btn-outline-secondary" type="button" onClick={signOut}>Sign out</button>
      </div>

      <nav className="admin-tabs mt-4" aria-label="Admin sections">
        {sections.map((section) => (
          <button
            key={section.id}
            className={`admin-tab ${activeSection === section.id ? "active" : ""}`}
            type="button"
            aria-current={activeSection === section.id ? "page" : undefined}
            onClick={() => selectSection(section.id)}
          >{section.label}</button>
        ))}
      </nav>

      {notice && <div className="alert alert-success mt-4">{notice}</div>}
      {actionError && <div className="alert alert-danger mt-4">{actionError}</div>}
      {loading && <div className="alert alert-light border mt-4">Loading admin data…</div>}
      {loadError && <div className="alert alert-danger mt-4">{loadError}</div>}

      {!loading && !loadError && activeSection === "overview" && data && (
        <Overview dashboard={data} />
      )}
      {!loading && !loadError && activeSection === "movies" && Array.isArray(data) && (
        <section className="mt-4">
          <div className="admin-section-heading">
            <div><h2 className="h4 fw-bold mb-1">Movies</h2><p className="text-secondary mb-0">Add, update or remove titles.</p></div>
            <button className="btn btn-primary" type="button" onClick={() => { setEditingMovie(null); setMovieFormOpen(true); setActionError(""); }}>Add movie</button>
          </div>
          {movieFormOpen && <MovieForm key={editingMovie?.id || "new"} movie={editingMovie} onSave={saveMovie} onCancel={() => { setMovieFormOpen(false); setEditingMovie(null); setActionError(""); }} saving={saving} error={actionError} />}
          <MovieTable
            movies={data}
            onEdit={(movie) => { setEditingMovie(movie); setMovieFormOpen(true); setActionError(""); }}
            onDelete={removeMovie}
          />
        </section>
      )}
      {!loading && !loadError && activeSection === "theatres" && Array.isArray(data) && (
        <TheatresSection
          theatres={data}
          refresh={refresh}
          theatreFormOpen={theatreFormOpen}
          editingTheatre={editingTheatre}
          onAddTheatre={() => { setEditingTheatre(null); setTheatreFormOpen(true); setActionError(""); }}
          onEditTheatre={(theatre) => { setEditingTheatre(theatre); setTheatreFormOpen(true); setActionError(""); }}
          onSaveTheatre={saveTheatre}
          onDeleteTheatre={removeTheatre}
          onCancelTheatre={() => { setTheatreFormOpen(false); setEditingTheatre(null); setActionError(""); }}
          screenFormOpen={screenFormOpen}
          editingScreen={editingScreen}
          onAddScreen={() => { setEditingScreen(null); setScreenFormOpen(true); setActionError(""); }}
          onEditScreen={(screen) => { setEditingScreen(screen); setScreenFormOpen(true); setActionError(""); }}
          onSaveScreen={saveScreen}
          onDeleteScreen={removeScreen}
          onCancelScreen={() => { setScreenFormOpen(false); setEditingScreen(null); setActionError(""); }}
          saving={saving}
          error={actionError}
        />
      )}
      {!loading && !loadError && activeSection === "shows" && Array.isArray(data) && (
        <ShowsSection
          shows={data}
          onEdit={(show) => { setEditingShow(show); setShowFormOpen(true); setActionError(""); }}
          onDelete={removeShow}
          formOpen={showFormOpen}
          editingShow={editingShow}
          onAdd={() => { setEditingShow(null); setShowFormOpen(true); setActionError(""); }}
          onCancel={() => { setShowFormOpen(false); setEditingShow(null); setActionError(""); }}
          onSave={saveShow}
          saving={saving}
          error={actionError}
          refresh={refresh}
        />
      )}
      {!loading && !loadError && activeSection === "coupons" && Array.isArray(data) && (
        <section className="mt-4">
          <div className="admin-section-heading">
            <div><h2 className="h4 fw-bold mb-1">Coupons</h2><p className="text-secondary mb-0">Create percentage or fixed discounts and manage expiration.</p></div>
            <button className="btn btn-primary" type="button" onClick={() => { setEditingCoupon(null); setCouponFormOpen(true); setActionError(""); }}>Create coupon</button>
          </div>
          {couponFormOpen && <CouponForm key={editingCoupon?.id || "new"} coupon={editingCoupon} onSave={saveCoupon} onCancel={() => { setCouponFormOpen(false); setEditingCoupon(null); setActionError(""); }} saving={saving} error={actionError} />}
          <CouponTable coupons={data} onEdit={(coupon) => { setEditingCoupon(coupon); setCouponFormOpen(true); setActionError(""); }} onDelete={removeCoupon} />
        </section>
      )}
      {!loading && !loadError && activeSection === "bookings" && Array.isArray(data) && (
        <BookingsTable bookings={data} />
      )}
      {!loading && !loadError && activeSection === "reviews" && Array.isArray(data) && (
        <ReviewsTable reviews={data} onRemove={removeReview} />
      )}
      {!loading && !loadError && activeSection === "verification" && (
        <TicketVerification />
      )}
    </main>
  );
}

function Overview({ dashboard }) {
  const metrics = [
    { label: "Movies", value: dashboard.total_movies },
    { label: "Shows", value: dashboard.total_shows },
    { label: "Bookings", value: dashboard.total_bookings },
    { label: "Booking revenue", value: formatCurrency(dashboard.total_revenue) },
    { label: "Seats booked", value: dashboard.booked_seats },
    { label: "Seats available", value: dashboard.available_seats },
  ];

  return (
    <section className="mt-4">
      <div className="admin-metrics">
        {metrics.map((metric) => (
          <article className="admin-metric-card" key={metric.label}>
            <p>{metric.label}</p><strong>{metric.value}</strong>
          </article>
        ))}
      </div>
      <h2 className="h4 fw-bold mt-5 mb-3">Seat availability by show</h2>
      <ShowTable shows={dashboard.shows} />
    </section>
  );
}

function TheatresSection({
  theatres,
  refresh,
  theatreFormOpen,
  editingTheatre,
  onAddTheatre,
  onEditTheatre,
  onSaveTheatre,
  onDeleteTheatre,
  onCancelTheatre,
  screenFormOpen,
  editingScreen,
  onAddScreen,
  onEditScreen,
  onSaveScreen,
  onDeleteScreen,
  onCancelScreen,
  saving,
  error,
}) {
  const [screens, setScreens] = useState([]);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let active = true;
    getAdminScreens()
      .then((result) => active && setScreens(result))
      .catch((requestError) => active && setLoadError(requestError.message));
    return () => { active = false; };
  }, [refresh]);

  return (
    <section className="mt-4">
      <div className="admin-section-heading">
        <div><h2 className="h4 fw-bold mb-1">Theatres</h2><p className="text-secondary mb-0">Manage theatre details and their screening rooms.</p></div>
        <button className="btn btn-primary" type="button" onClick={onAddTheatre}>Add theatre</button>
      </div>
      {theatreFormOpen && <TheatreForm key={editingTheatre?.id || "new"} theatre={editingTheatre} onSave={onSaveTheatre} onCancel={onCancelTheatre} saving={saving} error={error} />}
      {!theatres.length ? <p className="text-secondary mt-4">No theatres have been added.</p> : (
        <div className="table-responsive admin-table-wrap mt-4">
          <table className="table align-middle mb-0">
            <thead><tr><th>Theatre</th><th>Location</th><th>Address</th><th>Screens</th><th>Actions</th></tr></thead>
            <tbody>{theatres.map((theatre) => (
              <tr key={theatre.id}>
                <td className="fw-semibold">{theatre.name}</td><td>{theatre.location}</td><td>{theatre.address}</td><td>{theatre.screen_count}</td>
                <td><div className="d-flex gap-2"><button className="btn btn-sm btn-outline-primary" type="button" onClick={() => onEditTheatre(theatre)}>Edit</button><button className="btn btn-sm btn-outline-danger" type="button" onClick={() => onDeleteTheatre(theatre)}>Delete</button></div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <div className="admin-section-heading mt-5">
        <div><h2 className="h4 fw-bold mb-1">Screens</h2><p className="text-secondary mb-0">Set screen names and seating capacity.</p></div>
        <button className="btn btn-primary" type="button" onClick={onAddScreen} disabled={!theatres.length}>Add screen</button>
      </div>
      {loadError && <div className="alert alert-danger mt-3">{loadError}</div>}
      {screenFormOpen && <ScreenForm key={editingScreen?.id || "new"} screen={editingScreen} theatres={theatres} onSave={onSaveScreen} onCancel={onCancelScreen} saving={saving} error={error} />}
      {!screens.length ? <p className="text-secondary mt-4">No screens have been added.</p> : (
        <div className="table-responsive admin-table-wrap mt-4">
          <table className="table align-middle mb-0">
            <thead><tr><th>Theatre</th><th>Screen</th><th>Capacity</th><th>Shows</th><th>Actions</th></tr></thead>
            <tbody>{screens.map((screen) => (
              <tr key={screen.id}>
                <td>{screen.theatre_name}</td><td className="fw-semibold">{screen.name}</td><td>{screen.capacity}</td><td>{screen.show_count}</td>
                <td><div className="d-flex gap-2"><button className="btn btn-sm btn-outline-primary" type="button" onClick={() => onEditScreen(screen)}>Edit</button><button className="btn btn-sm btn-outline-danger" type="button" onClick={() => onDeleteScreen(screen)}>Delete</button></div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TicketVerification() {
  const [qrCode, setQrCode] = useState("");
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setTicket(null);
    setError("");
    setVerifying(true);
    try {
      const result = await verifyAdminTicket(qrCode);
      setTicket(result.booking);
    } catch (verifyError) {
      setError(verifyError.message);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <section className="ticket-verification mt-4">
      <h2 className="h4 fw-bold mb-1">Verify a ticket</h2>
      <p className="text-secondary">Scan or paste the ticket QR text (MOVIEBOOK:booking-id), or enter a booking ID.</p>
      <form className="ticket-verification-form" onSubmit={submit}>
        <label className="form-label" htmlFor="ticket-code">Ticket QR code or booking ID</label>
        <div className="input-group">
          <input id="ticket-code" className="form-control" value={qrCode} onChange={(event) => setQrCode(event.target.value)} maxLength="80" required />
          <button className="btn btn-primary" type="submit" disabled={verifying}>{verifying ? "Checking…" : "Verify ticket"}</button>
        </div>
      </form>
      {error && <div className="alert alert-danger mt-3" role="alert">{error}</div>}
      {ticket && (
        <div className="alert alert-success mt-3" role="status">
          <strong>Valid ticket</strong>
          <div>{ticket.movie_title} · {displayDate(ticket.show_time)}</div>
          <div>{ticket.theatre_name} · {ticket.screen_name}</div>
          <div>Booking #{ticket.id} · Seats: {ticket.seats.join(", ") || "None"}</div>
          {ticket.seat_details?.map((seat) => (
            <div key={seat.seat_number}>Seat {seat.seat_number} · {seat.seat_category} · {formatCurrency(seat.ticket_price)}</div>
          ))}
          <div>Total: {formatCurrency(ticket.total_amount)}</div>
        </div>
      )}
    </section>
  );
}

function MovieTable({ movies, onEdit, onDelete }) {
  if (!movies.length) return <p className="text-secondary mt-4">No movies have been added.</p>;
  return (
    <div className="table-responsive admin-table-wrap mt-4">
      <table className="table align-middle mb-0">
        <thead><tr><th>Movie</th><th>Genre</th><th>Duration</th><th>Shows</th><th>Actions</th></tr></thead>
        <tbody>
          {movies.map((movie) => (
            <tr key={movie.id}>
              <td><div className="admin-movie-cell"><img src={movie.poster_url} alt="" /><div><strong>{movie.title}</strong><small>{movie.description}</small></div></div></td>
              <td>{movie.genre}</td><td>{movie.duration} min</td><td>{movie.show_count}</td>
              <td><div className="d-flex gap-2"><button className="btn btn-sm btn-outline-primary" type="button" onClick={() => onEdit(movie)}>Edit</button><button className="btn btn-sm btn-outline-danger" type="button" onClick={() => onDelete(movie)}>Delete</button></div></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ShowTable({ shows, onEdit, onDelete }) {
  if (!shows.length) return <p className="text-secondary mt-4">No shows have been added.</p>;
  return (
    <div className="table-responsive admin-table-wrap">
      <table className="table align-middle mb-0">
        <thead><tr><th>Movie</th><th>Theatre / screen</th><th>Date and time</th><th>Category prices</th><th>Booked</th><th>Available</th>{onEdit && <th>Actions</th>}</tr></thead>
        <tbody>
          {shows.map((show) => (
            <tr key={show.id}>
              <td className="fw-semibold">{show.movie_title}</td><td>{show.theatre_name} · {show.screen_name}</td><td>{displayDate(show.show_time)}</td>
              <td><small>Regular {formatCurrency(show.price_regular)}<br />Premium {formatCurrency(show.price_premium)}<br />VIP {formatCurrency(show.price_vip)}</small></td>
              <td>{show.booked_seats}</td><td>{show.available_seats}</td>
              {onEdit && <td><div className="d-flex gap-2"><button className="btn btn-sm btn-outline-primary" type="button" onClick={() => onEdit(show)} disabled={show.booked_seats > 0} title={show.booked_seats > 0 ? "Shows with bookings cannot be edited." : undefined}>Edit</button><button className="btn btn-sm btn-outline-danger" type="button" onClick={() => onDelete(show)}>Delete</button></div></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ShowsSection({ shows, onEdit, onDelete, formOpen, editingShow, onAdd, onCancel, onSave, saving, error, refresh }) {
  const [movies, setMovies] = useState([]);
  const [screens, setScreens] = useState([]);
  const [moviesError, setMoviesError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([getAdminMovies(), getAdminScreens()])
      .then(([movieRows, screenRows]) => {
        if (!active) return;
        setMovies(movieRows);
        setScreens(screenRows);
      })
      .catch((loadError) => active && setMoviesError(loadError.message));
    return () => { active = false; };
  }, [refresh]);

  return (
    <section className="mt-4">
      <div className="admin-section-heading">
        <div><h2 className="h4 fw-bold mb-1">Show timings</h2><p className="text-secondary mb-0">Schedule movies by theatre screen and set prices for each seat category.</p></div>
        <button className="btn btn-primary" type="button" onClick={onAdd} disabled={!movies.length || !screens.length}>Add show</button>
      </div>
      {moviesError && <div className="alert alert-danger mt-3">{moviesError}</div>}
      {formOpen && <ShowForm key={editingShow?.id || "new"} show={editingShow} movies={movies} screens={screens} onSave={onSave} onCancel={onCancel} saving={saving} error={error} />}
      <div className="mt-4"><ShowTable shows={shows} onEdit={onEdit} onDelete={onDelete} /></div>
    </section>
  );
}

function BookingsTable({ bookings }) {
  return (
    <section className="mt-4">
      <h2 className="h4 fw-bold mb-1">Customer bookings</h2>
      <p className="text-secondary">All confirmed reservations and seat details.</p>
      {!bookings.length ? <p className="text-secondary mt-4">No bookings have been made.</p> : (
        <div className="table-responsive admin-table-wrap mt-4">
          <table className="table align-middle mb-0">
            <thead><tr><th>Customer</th><th>Movie</th><th>Show time</th><th>Seats</th><th>Total</th></tr></thead>
            <tbody>
              {bookings.map((booking) => (
                <tr key={booking.id}>
                  <td><strong>{booking.customer_name}</strong><small className="d-block text-secondary">{booking.customer_email}</small></td>
                  <td>{booking.movie_title}<small className="d-block text-secondary">{booking.theatre_name} · {booking.screen_name}</small></td><td>{displayDate(booking.show_time)}</td>
                  <td>{booking.seat_details.map((seat) => `${seat.seat_number} · ${seat.seat_category} · ${formatCurrency(seat.ticket_price)}`).join(", ")}</td><td>{formatCurrency(booking.total_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function CouponTable({ coupons, onEdit, onDelete }) {
  if (!coupons.length) return <p className="text-secondary mt-4">No coupons have been created.</p>;
  return (
    <div className="table-responsive admin-table-wrap mt-4">
      <table className="table align-middle mb-0">
        <thead><tr><th>Code</th><th>Discount</th><th>Expires</th><th>Status</th><th>Uses</th><th>Actions</th></tr></thead>
        <tbody>
          {coupons.map((coupon) => {
            const expired = coupon.expires_at && Date.parse(coupon.expires_at) < Date.now();
            return (
              <tr key={coupon.id}>
                <td className="fw-semibold">{coupon.code}</td>
                <td>{coupon.discount_type === "PERCENTAGE" ? `${coupon.discount_value}%` : formatCurrency(coupon.discount_value)}</td>
                <td>{coupon.expires_at ? displayDate(coupon.expires_at) : "Never"}</td>
                <td><span className={`badge ${coupon.is_active && !expired ? "text-bg-success" : "text-bg-secondary"}`}>{expired ? "Expired" : coupon.is_active ? "Active" : "Inactive"}</span></td>
                <td>{coupon.usage_count}</td>
                <td><div className="d-flex gap-2"><button className="btn btn-sm btn-outline-primary" type="button" onClick={() => onEdit(coupon)}>Edit</button><button className="btn btn-sm btn-outline-danger" type="button" onClick={() => onDelete(coupon)}>Delete</button></div></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ReviewsTable({ reviews, onRemove }) {
  return (
    <section className="mt-4">
      <h2 className="h4 fw-bold mb-1">Movie reviews</h2>
      <p className="text-secondary">Remove reviews that do not meet community standards.</p>
      {!reviews.length ? <p className="text-secondary mt-4">No reviews have been submitted.</p> : (
        <div className="table-responsive admin-table-wrap mt-4">
          <table className="table align-middle mb-0">
            <thead><tr><th>Movie</th><th>Customer</th><th>Rating</th><th>Review</th><th>Date</th><th>Actions</th></tr></thead>
            <tbody>
              {reviews.map((review) => (
                <tr key={review.id}>
                  <td className="fw-semibold">{review.movie_title}</td>
                  <td>{review.customer_name}</td>
                  <td><span className="review-card-rating" aria-label={`${review.rating} out of 5 stars`}>★ {review.rating}/5</span></td>
                  <td><div className="admin-review-text">{review.review_text}</div></td>
                  <td>{displayDate(review.created_at)}</td>
                  <td><button className="btn btn-sm btn-outline-danger" type="button" onClick={() => onRemove(review)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default AdminPage;
