import Logo from "../components/Logo.jsx";
import { Card } from "../components/ui.jsx";

export default function AuthShell({ title, children, footer }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6">
        <Logo />
      </div>
      <Card className="w-full max-w-sm">
        <h1 className="mb-6 text-xl font-semibold">{title}</h1>
        {children}
      </Card>
      {footer && <p className="mt-4 text-sm text-slate-600">{footer}</p>}
    </div>
  );
}
