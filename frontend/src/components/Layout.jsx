import { Activity, FolderOpen, LogOut, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { fetchMe, logout } from "../api/auth";
import Logo from "./Logo.jsx";

const NAV = [
  { to: "/", label: "Files", icon: FolderOpen, end: true },
  { to: "/activity", label: "Activity", icon: Activity },
];

function Avatar({ name }) {
  return (
    <span
      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand-gradient text-sm font-semibold uppercase text-white shadow-glow ring-2 ring-surface"
      aria-hidden="true"
    >
      {name ? name[0] : "·"}
    </span>
  );
}

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  // Only for the avatar initial; failures (e.g. expired session) are handled elsewhere.
  useEffect(() => {
    let cancelled = false;
    fetchMe()
      .then((me) => !cancelled && setUsername(me.username))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Close the mobile menu after navigating.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync UI with route change
    setMenuOpen(false);
  }, [location.pathname]);

  function onLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  const desktopLink = ({ isActive }) =>
    `relative inline-flex h-16 items-center gap-2 px-1 text-sm font-medium transition duration-150 ${
      isActive ? "text-ink" : "text-ink-soft hover:text-ink"
    }`;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-surface/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-10">
            <Logo />
            <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
              {NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className={desktopLink}>
                  {({ isActive }) => (
                    <>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                      <span
                        className={`absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand-gradient transition-opacity duration-200 ${
                          isActive ? "opacity-100" : "opacity-0"
                        }`}
                        aria-hidden="true"
                      />
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="hidden items-center gap-3 md:flex">
            <div className="flex items-center gap-2.5">
              <Avatar name={username} />
              <span className="max-w-[12rem] truncate text-sm font-medium text-ink">{username}</span>
            </div>
            <span className="h-6 w-px bg-line" aria-hidden="true" />
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex h-9 items-center gap-2 rounded-ui px-3 text-sm font-medium text-ink-muted transition duration-150 hover:bg-surface-muted hover:text-ink"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Log out
            </button>
          </div>

          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-ui text-ink-muted transition hover:bg-surface-muted hover:text-ink md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>

        {menuOpen && (
          <div id="mobile-menu" className="animate-fade-in border-t border-line bg-surface px-4 pb-4 pt-3 md:hidden">
            <div className="mb-3 flex items-center gap-3 rounded-ui bg-surface-muted px-3 py-2.5">
              <Avatar name={username} />
              <span className="truncate text-sm font-medium text-ink">{username || "Your account"}</span>
            </div>
            <nav aria-label="Main mobile" className="grid gap-1">
              {NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-ui px-3 py-2.5 text-sm font-medium transition ${
                      isActive ? "bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-200" : "text-ink-muted hover:bg-surface-muted"
                    }`
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </NavLink>
              ))}
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-3 rounded-ui px-3 py-2.5 text-left text-sm font-medium text-ink-muted transition hover:bg-surface-muted"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Log out
              </button>
            </nav>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <Outlet />
      </main>
    </div>
  );
}
