import { Eye, EyeOff } from "lucide-react";

/** Small show/hide button placed inside a password Field (`trailing`). Purely visual. */
export default function PasswordToggle({ visible, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? "Hide password" : "Show password"}
      aria-pressed={visible}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft transition hover:bg-surface-muted hover:text-ink"
    >
      {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}
