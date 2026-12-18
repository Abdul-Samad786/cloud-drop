import { useEffect } from "react";
import { Route, Routes, useNavigate } from "react-router";
import { setAuthFailureHandler } from "./api/client";
import Layout from "./components/Layout.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import ActivityPage from "./pages/ActivityPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";
import PublicSharePage from "./pages/PublicSharePage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";

export default function App() {
  const navigate = useNavigate();

  // When a refresh fails, the API client clears the tokens and calls this.
  useEffect(() => {
    setAuthFailureHandler(() => navigate("/login", { replace: true }));
  }, [navigate]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/s/:token" element={<PublicSharePage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/activity" element={<ActivityPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
