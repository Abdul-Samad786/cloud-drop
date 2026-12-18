import { ArrowRight, Lock, Mail, User } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { login, register } from "../api/auth";
import { errorMessage, fieldErrors } from "../api/client";
import { isLoggedIn } from "../api/tokens";
import PasswordToggle from "../components/PasswordToggle.jsx";
import { Alert, Button, Field } from "../components/ui.jsx";
import AuthShell from "./AuthShell.jsx";

export default function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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
      subtitle="Free, private storage in under a minute."
      footer={
        <>
          Already registered?{" "}
          <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <Alert>{error}</Alert>
        <Field id="username" label="Username" icon={User} autoComplete="username" required placeholder="your-username"
          value={form.username} onChange={update("username")} error={errors.username} />
        <Field id="email" label="Email (optional)" icon={Mail} type="email" autoComplete="email" placeholder="you@example.com"
          value={form.email} onChange={update("email")} error={errors.email} />
        <Field id="password" label="Password" icon={Lock} type={showPassword ? "text" : "password"}
          autoComplete="new-password" required placeholder="At least 8 characters"
          value={form.password} onChange={update("password")} error={errors.password}
          hint="At least 8 characters, not too common, not only numbers."
          trailing={<PasswordToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />} />
        <Button type="submit" size="lg" className="w-full" loading={busy}
          disabled={!form.username || !form.password}>
          {busy ? "Creating account…" : "Create account"}
          {!busy && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
        </Button>
      </form>
    </AuthShell>
  );
}
