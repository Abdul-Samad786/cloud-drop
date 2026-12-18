import { ArrowRight, Lock, User } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { login } from "../api/auth";
import { errorMessage } from "../api/client";
import { isLoggedIn } from "../api/tokens";
import PasswordToggle from "../components/PasswordToggle.jsx";
import { Alert, Button, Field } from "../components/ui.jsx";
import AuthShell from "./AuthShell.jsx";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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
      title="Welcome back"
      subtitle="Log in to reach your files."
      footer={
        <>
          No account yet?{" "}
          <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300">
            Create one
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <Alert>{error}</Alert>
        <Field
          id="username" label="Username" icon={User} autoComplete="username" required placeholder="your-username"
          value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })}
        />
        <Field
          id="password" label="Password" icon={Lock} type={showPassword ? "text" : "password"}
          autoComplete="current-password" required placeholder="Your password"
          value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
          trailing={<PasswordToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
        />
        <Button type="submit" size="lg" className="w-full" loading={busy}
          disabled={!form.username || !form.password}>
          {busy ? "Logging in…" : "Log in"}
          {!busy && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
        </Button>
      </form>
    </AuthShell>
  );
}
