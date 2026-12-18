import { Link2, ShieldCheck, Zap } from "lucide-react";
import Logo from "../components/Logo.jsx";

const BENEFITS = [
  { icon: ShieldCheck, title: "Private by default", text: "Your files are only reachable through short-lived signed links." },
  { icon: Zap, title: "Straight to the cloud", text: "Uploads go directly to storage, fast and with live progress." },
  { icon: Link2, title: "Share on your terms", text: "Expiry dates, passwords and download limits on every link." },
];

/** Split layout: gradient brand panel on large screens, form on the right (single column on mobile). */
export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-brand-gradient text-white lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        {/* Decorative shapes (pure SVG; no images, CSP-safe). */}
        <svg className="pointer-events-none absolute -right-24 -top-24 h-[28rem] w-[28rem] opacity-25" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="80" fill="none" stroke="white" strokeWidth="0.6" />
          <circle cx="100" cy="100" r="60" fill="none" stroke="white" strokeWidth="0.6" />
          <circle cx="100" cy="100" r="40" fill="none" stroke="white" strokeWidth="0.6" />
        </svg>
        <svg className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 opacity-20" viewBox="0 0 200 200" aria-hidden="true">
          <path d="M45 120a35 35 0 0 1 9-69 48 48 0 0 1 92 14 30 30 0 0 1-5 59H55" fill="none" stroke="white" strokeWidth="1.2" />
        </svg>

        <Logo inverted />
        <div className="relative max-w-md">
          <h2 className="text-4xl font-bold leading-tight tracking-tight xl:text-[2.75rem]">
            Your files, safely in the cloud.
          </h2>
          <p className="mt-4 text-lg text-white/80">Store, share and track everything from one calm place.</p>
          <ul className="mt-10 space-y-6">
            {BENEFITS.map(({ icon: Icon, title: t, text }) => (
              <li key={t} className="flex gap-4">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-ui bg-white/15 ring-1 ring-white/25">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-semibold">{t}</p>
                  <p className="text-sm text-white/75">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-white/60">© CloudDrop</p>
      </aside>

      <div className="flex flex-col items-center justify-center bg-brand-soft px-4 py-10 sm:px-8">
        <div className="mb-8 lg:hidden">
          <Logo />
        </div>
        <div className="w-full max-w-[26rem] animate-scale-in">
          <div className="rounded-card border border-line bg-surface p-7 shadow-lift sm:p-9">
            <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-ink-soft">{subtitle}</p>}
            <div className="mt-7">{children}</div>
          </div>
          {footer && <p className="mt-6 text-center text-sm text-ink-muted">{footer}</p>}
        </div>
      </div>
    </div>
  );
}
