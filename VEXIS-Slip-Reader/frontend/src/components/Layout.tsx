import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  FileSpreadsheet,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  ScanLine,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/slips', label: 'Slip Reader', icon: ScanLine },
  { to: '/verification', label: 'Slip Verification', icon: ShieldCheck },
  { to: '/statements', label: 'Statement Reader', icon: FileSpreadsheet },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/accounts', label: 'Receiving Accounts', icon: Landmark },
  { to: '/api-management', label: 'API Management', icon: KeyRound },
  { to: '/api-docs', label: 'API Documentation', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet via-indigo-500 to-cyan shadow-lg shadow-violet/30">
        <span className="font-mono text-lg font-bold text-white">V</span>
        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-void bg-mint" />
      </div>
      <div>
        <p className="font-mono text-sm font-bold tracking-[0.28em] text-ink">VEXIS</p>
        <p className="text-[10px] uppercase tracking-[0.18em] text-faint">Slip Verification</p>
      </div>
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-4">
      {NAV.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                isActive
                  ? 'bg-violet/15 text-ink shadow-[inset_0_0_0_1px_rgba(124,92,255,0.35)]'
                  : 'text-muted hover:bg-white/5 hover:text-ink'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    isActive ? 'text-violet-soft' : 'text-faint group-hover:text-muted'
                  }`}
                />
                <span className="truncate">{item.label}</span>
                {isActive ? (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-violet-soft shadow-[0_0_10px_2px_rgba(124,92,255,0.7)]" />
                ) : null}
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="hidden w-64 shrink-0 border-r border-line bg-panel/70 backdrop-blur lg:flex lg:flex-col">
        <div className="border-b border-line px-5 py-5">
          <Brand />
        </div>
        {nav}
        <div className="border-t border-line px-4 py-4">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-violet/40 bg-violet/15 font-mono text-xs font-bold text-violet-soft">
              {user?.name?.slice(0, 2).toUpperCase() ?? 'VX'}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{user?.name}</p>
              <p className="truncate text-[10px] text-faint">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs text-muted transition hover:bg-white/5 hover:text-rose"
          >
            <LogOut className="h-3.5 w-3.5" /> ออกจากระบบ
          </button>
        </div>
      </aside>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="ปิดเมนู"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div className="vx-in relative flex h-full w-[82%] max-w-xs flex-col border-r border-line bg-panel">
            <div className="flex items-center justify-between border-b border-line px-5 py-5">
              <Brand />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-muted hover:bg-white/5"
                aria-label="ปิดเมนู"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {nav}
            <div className="border-t border-line px-4 py-4">
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs text-muted hover:bg-white/5 hover:text-rose"
              >
                <LogOut className="h-3.5 w-3.5" /> ออกจากระบบ
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-line bg-void/80 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-lg border border-line bg-panel2 p-2 text-muted lg:hidden"
              aria-label="เปิดเมนู"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="lg:hidden">
              <Brand />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-mint/25 bg-mint/5 px-2.5 py-1 font-mono text-[10px] text-mint sm:inline-flex">
                <Activity className="h-3 w-3" /> ONLINE
              </span>
              <span className="hidden rounded-full border border-line bg-panel2 px-2.5 py-1 font-mono text-[10px] text-muted sm:inline">
                {user?.role}
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-violet/40 bg-violet/15 font-mono text-[10px] font-bold text-violet-soft lg:hidden">
                {user?.name?.slice(0, 2).toUpperCase() ?? 'VX'}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>

        <footer className="mx-auto w-full max-w-[1400px] px-4 pb-8 pt-2 sm:px-6">
          <div className="flex flex-col items-center justify-between gap-2 border-t border-line-soft pt-4 text-[11px] text-faint sm:flex-row">
            <span>
              VEXIS Slip Verification Engine · Owner <span className="text-muted">newgamer</span>
            </span>
            <span className="font-mono">Copyright (c) 2026 Newgamer</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
