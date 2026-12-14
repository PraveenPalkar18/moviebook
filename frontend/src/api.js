const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3001/api";

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error("Cannot connect to the booking server. Make sure the backend is running.");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Something went wrong. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export const getMovies = () => request("/movies");
export const getMovie = (id) => request(`/movies/${id}`);
export const getTheatres = () => request("/theatres");
export const getShows = (id, theatreId) =>
  request(`/movies/${id}/shows${theatreId ? `?theatreId=${encodeURIComponent(theatreId)}` : ""}`);
export const getSeats = (id) => request(`/shows/${id}/seats`);
export const getRecommendations = (email) =>
  request(`/recommendations${email ? `?email=${encodeURIComponent(email)}` : ""}`);
export const createBooking = (booking) =>
  request("/bookings", { method: "POST", body: JSON.stringify(booking) });
export const validateCoupon = (code, amount) =>
  request("/coupons/validate", {
    method: "POST",
    body: JSON.stringify({ code, amount }),
  });
export const getBookings = (email) =>
  request(`/bookings?email=${encodeURIComponent(email)}`);
export const getWatchlist = (email) =>
  request(`/watchlist?email=${encodeURIComponent(email)}`);
export const addWatchlistMovie = (email, movieId) =>
  request("/watchlist", {
    method: "POST",
    body: JSON.stringify({ email, movieId }),
  });
export const removeWatchlistMovie = (email, movieId) =>
  request(`/watchlist/${movieId}?email=${encodeURIComponent(email)}`, { method: "DELETE" });
export const getMovieReviews = (id) => request(`/movies/${id}/reviews`);
export const createMovieReview = (review) =>
  request("/reviews", { method: "POST", body: JSON.stringify(review) });

export const loginAdmin = (credentials) =>
  request("/admin/login", { method: "POST", body: JSON.stringify(credentials) });

async function adminRequest(path, options = {}) {
  const token = sessionStorage.getItem("adminToken");
  try {
    return await request(`/admin${path}`, {
      ...options,
      headers: { ...options.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch (error) {
    if (error.status === 401) sessionStorage.removeItem("adminToken");
    throw error;
  }
}

export const getAdminDashboard = () => adminRequest("/dashboard");
export const getAdminMovies = () => adminRequest("/movies");
export const getAdminTheatres = () => adminRequest("/theatres");
export const saveAdminTheatre = (theatre, id) =>
  adminRequest(id ? `/theatres/${id}` : "/theatres", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(theatre),
  });
export const deleteAdminTheatre = (id) => adminRequest(`/theatres/${id}`, { method: "DELETE" });
export const getAdminScreens = (theatreId) =>
  adminRequest(`/screens${theatreId ? `?theatreId=${encodeURIComponent(theatreId)}` : ""}`);
export const saveAdminScreen = (screen, id) =>
  adminRequest(id ? `/screens/${id}` : "/screens", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(screen),
  });
export const deleteAdminScreen = (id) => adminRequest(`/screens/${id}`, { method: "DELETE" });
export const saveAdminMovie = (movie, id) =>
  adminRequest(id ? `/movies/${id}` : "/movies", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(movie),
  });
export const deleteAdminMovie = (id) => adminRequest(`/movies/${id}`, { method: "DELETE" });
export const getAdminShows = () => adminRequest("/shows");
export const saveAdminShow = (show, id) =>
  adminRequest(id ? `/shows/${id}` : "/shows", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(show),
  });
export const deleteAdminShow = (id) => adminRequest(`/shows/${id}`, { method: "DELETE" });
export const getAdminBookings = () => adminRequest("/bookings");
export const getAdminReviews = () => adminRequest("/reviews");
export const deleteAdminReview = (id) => adminRequest(`/reviews/${id}`, { method: "DELETE" });
export const getAdminCoupons = () => adminRequest("/coupons");
export const saveAdminCoupon = (coupon, id) =>
  adminRequest(id ? `/coupons/${id}` : "/coupons", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(coupon),
  });
export const deleteAdminCoupon = (id) => adminRequest(`/coupons/${id}`, { method: "DELETE" });
export const verifyAdminTicket = (qrCode) =>
  adminRequest("/tickets/verify", { method: "POST", body: JSON.stringify({ qrCode }) });
