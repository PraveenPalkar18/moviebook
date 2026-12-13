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
export const getShows = (id) => request(`/movies/${id}/shows`);
export const getSeats = (id) => request(`/shows/${id}/seats`);
export const createBooking = (booking) =>
  request("/bookings", { method: "POST", body: JSON.stringify(booking) });
export const getBookings = (email) =>
  request(`/bookings?email=${encodeURIComponent(email)}`);
