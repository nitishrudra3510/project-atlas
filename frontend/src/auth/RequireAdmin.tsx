import { Navigate, Outlet, useLocation } from "react-router";
import { LoadingState } from "../components/states";
import { useAuth } from "./AuthContext";

/** Guards the admin routes. The API enforces access; this only decides what to show. */
export function RequireAdmin() {
  const { session, checking } = useAuth();
  const location = useLocation();
  if (!session) return <Navigate to="/admin/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  if (checking) return <LoadingState label="Checking your session" />;
  return <Outlet />;
}
