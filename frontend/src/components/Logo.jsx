import { Cloud } from "lucide-react";
import { Link } from "react-router";

/** Brand mark. `inverted` is for use on the gradient panel. */
export default function Logo({ inverted = false, to = "/" }) {
  return (
    <Link
      to={to}
      className={`inline-flex items-center gap-2.5 rounded-ui font-semibold tracking-tight ${
        inverted ? "text-white" : "text-ink"
      }`}
    >
      <span
        className={`inline-flex h-8 w-8 items-center justify-center rounded-[0.6rem] ${
          inverted ? "bg-white/15 ring-1 ring-white/25" : "bg-brand-gradient shadow-glow"
        }`}
      >
        <Cloud className="h-[18px] w-[18px] text-white" strokeWidth={2.4} aria-hidden="true" />
      </span>
      <span className="text-[17px]">CloudDrop</span>
    </Link>
  );
}
