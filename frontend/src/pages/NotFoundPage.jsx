import { ArrowLeft, SearchX } from "lucide-react";
import { Link } from "react-router";
import Logo from "../components/Logo.jsx";
import { IconBadge } from "../components/ui.jsx";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-brand-soft px-4 py-12 text-center">
      <div className="mb-10"><Logo /></div>
      <div className="w-full max-w-md animate-scale-in rounded-card border border-line bg-surface p-9 shadow-lift">
        <IconBadge icon={SearchX} tone="brand" />
        <p className="mt-6 bg-brand-gradient bg-clip-text text-5xl font-extrabold tracking-tight text-transparent">404</p>
        <h1 className="mt-2 text-xl font-bold tracking-tight text-ink">Page not found</h1>
        <p className="mt-2 text-sm text-ink-muted">The page you're looking for doesn't exist or has moved.</p>
        <Link to="/"
          className="mt-7 inline-flex h-10 items-center gap-2 rounded-ui bg-brand-gradient px-4 text-sm font-semibold text-white shadow-glow transition duration-150 hover:brightness-110">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Go to your files
        </Link>
      </div>
    </div>
  );
}
