import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { login, register } from "../api/auth";
import { errorMessage, fieldErrors } from "../api/client";
import { isLoggedIn } from "../api/tokens";
import { Alert, Button, Field } from "../components/ui.jsx";
import AuthShell from "./AuthShell.jsx";

export default function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (isLoggedIn()) return <Navigate to="/" replace />;

  const update = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setErrors({});
    try {
      await register(form);
      await login({ username: form.username, password: form.password });
      navigate("/", { replace: true });
    } catch (err) {
      if (err.response?.status === 429) setError("Too many attempts. Wait a minute and try again.");
      else if (err.response?.status === 400) setErrors(fieldErrors(err));
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Create your account"
      footer={
        <>
          Already registered? <Link to="/login" className="font-medium text-blue-700 hover:underline">Log in</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Alert>{error}</Alert>
        <Field id="username" label="Username" autoComplete="username" required
          value={form.username} onChange={update("username")} error={errors.username} />
        <Field id="email" label="Email (optional)" type="email" autoComplete="email"
          value={form.email} onChange={update("email")} error={errors.email} />
        <Field id="password" label="Password" type="password" autoComplete="new-password" required
          value={form.password} onChange={update("password")} error={errors.password}
          hint="At least 8 characters, not too common, not only numbers." />
        <Button type="submit" className="w-full" disabled={busy || !form.username || !form.password}>
          {busy ? "Creating account…" : "Create account"}
        </Button>
      </form>
    </AuthShell>
  );
}
