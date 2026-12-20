import { Navigate, Outlet } from "react-router-dom";
import { useEffect, useState } from "react";
import axios from "axios";
import { getApiBaseUrl, getStoredAuthToken, removeSessionScopedValue, removeStoredAuthToken } from "../../../utils/authStorage";

const AdminRoutes = () => {
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    const checkAdminAccess = async () => {
      const endpoint = `${getApiBaseUrl()}/user/me`;
      const isAdministrator = (user: { role?: string } | undefined) =>
        user?.role === "admin" || user?.role === "developer";

      try {
        const response = await axios.get(endpoint, { withCredentials: true });
        const user = response.data.data;

        if (isAdministrator(user)) {
          removeStoredAuthToken("token");
          setAuthorized(true);
          setLoading(false);
          return;
        }

        setAuthorized(false);
        removeSessionScopedValue("user");
        setLoading(false);
        return;
      } catch {
        // Try the temporary tab-scoped token for browsers that block cookies.
      }

      try {
        const token = getStoredAuthToken("token");
        if (!token) {
          setAuthorized(false);
          removeSessionScopedValue("user");
          return;
        }

        const response = await axios.get(endpoint, {
          withCredentials: true,
          headers: { Authorization: `Bearer ${token}` },
        });
        const user = response.data.data;

        if (isAdministrator(user)) {
          setAuthorized(true);
        } else {
          setAuthorized(false);
          removeSessionScopedValue("user");
        }
      } catch {
        setAuthorized(false);
        removeSessionScopedValue("user");
      } finally {
        setLoading(false);
      }
    };

    void checkAdminAccess();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <p className="text-lg font-semibold text-purple-900">
          Checking admin access...
        </p>
      </div>
    );
  }

  if (!authorized) {
    return <Navigate to="/admin-login" replace />;
  }

  return <Outlet />;
};

export default AdminRoutes;
