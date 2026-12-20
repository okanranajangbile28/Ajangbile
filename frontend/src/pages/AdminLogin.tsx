import { useState } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import { getApiBaseUrl, removeStoredAuthToken, setStoredAuthToken } from "../utils/authStorage";

const AdminLogin = () => {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      setLoading(true);

      const res = await axios.post(
        `${getApiBaseUrl()}/user/admin-login`,
        {
          email,
          password,
        },
        {
          withCredentials: true,
        },
      );

      if (res.data.status === "success") {
        setStoredAuthToken("token", res.data.token);

        try {
          const session = await axios.get(
            `${getApiBaseUrl()}/user/me`,
            { withCredentials: true },
          );
          const cookieUser = session.data.data;
          if (cookieUser?.role === "admin" || cookieUser?.role === "developer") {
            removeStoredAuthToken("token");
          }
        } catch {
          // Keep the tab-only bearer fallback if the browser blocks the cookie.
        }

        // Go to dashboard
        navigate("/admin", { replace: true });
      }
    } catch (err) {
      if (axios.isAxiosError(err)) {
        alert(err.response?.data?.message || "Admin login failed");
      } else {
        alert("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white shadow-xl rounded-2xl p-8 w-full max-w-md">
        <h1 className="text-3xl font-bold text-purple-900 text-center mb-6">
          Admin Login
        </h1>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block font-semibold mb-2">Email</label>

            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-purple-700"
              placeholder="Admin email"
              required
            />
          </div>

          <div>
            <label className="block font-semibold mb-2">Password</label>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-purple-700"
              placeholder="Password"
              required
            />
          </div>

          <div className="text-right">
            <Link
              to="/admin-forgot-password"
              className="text-sm font-medium text-purple-800 hover:underline"
            >
              Forgot Password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-purple-900 hover:bg-purple-800 disabled:opacity-50 text-white py-3 rounded-lg font-bold transition"
          >
            {loading ? "Logging in..." : "Login"}
          </button>
        </form>
      </div>
    </div>
  );
};

export default AdminLogin;
