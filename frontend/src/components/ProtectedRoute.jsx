import { Navigate, Outlet, useLocation } from "react-router";
import { isLoggedIn } from "../api/tokens";

/** Sends visitors without tokens to /login, remembering where they wanted to go. */
export default function ProtectedRoute() {
  const location = useLocation();
  if (!isLoggedIn()) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
