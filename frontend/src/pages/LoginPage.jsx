import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { login } from "../api/auth";
import { errorMessage } from "../api/client";
import { isLoggedIn } from "../api/tokens";
import { Alert, Button, Field } from "../components/ui.jsx";
import AuthShell from "./AuthShell.jsx";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (isLoggedIn()) return <Navigate to="/" replace />;

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(form);
      navigate(location.state?.from || "/", { replace: true });
    } catch (err) {
      const status = err.response?.status;
      if (status === 401) setError("Wrong username or password.");
      else if (status === 429) setError("Too many attempts. Wait a minute and try again.");
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Log in"
      footer={
        <>
          No account? <Link to="/register" className="font-medium text-blue-700 hover:underline">Create one</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Alert>{error}</Alert>
        <Field
          id="username" label="Username" autoComplete="username" required
          value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })}
        />
        <Field
          id="password" label="Password" type="password" autoComplete="current-password" required
          value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <Button type="submit" className="w-full" disabled={busy || !form.username || !form.password}>
          {busy ? "Logging in…" : "Log in"}
        </Button>
      </form>
    </AuthShell>
  );
}
