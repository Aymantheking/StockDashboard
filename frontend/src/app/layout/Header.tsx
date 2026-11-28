import type { ReactNode } from "react"
import { LogOut } from "lucide-react"
import type { AuthUser } from "../../features/auth/authTypes"
import Logo from "../../assets/Logo.png"

export function Header({
  currentUser,
  notificationCount,
  notifications,
  onToggleNotifications,
  onLogout,
  onNavigateHome,
}: {
  currentUser: AuthUser
  notificationCount: number
  notifications?: ReactNode
  onToggleNotifications: () => void
  onLogout: () => void
  onNavigateHome: () => void
}) {
  return (
    <header className="sticky top-0 z-50 flex min-h-20 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-white px-4 py-2 text-[var(--text)] shadow-sm sm:px-6">
      <h1 className="min-w-0 text-lg font-bold text-[var(--primary)] sm:text-2xl">
        <button
          type="button"
          onClick={onNavigateHome}
          className="cursor-pointer rounded text-left transition hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--primary)]"
        >
          Scalian Inventory System
        </button>
      </h1>

      <div className="relative ml-auto flex items-center gap-3 sm:gap-4">
        <button
          onClick={onToggleNotifications}
          className="relative rounded-full border border-[var(--border)] p-2 text-[var(--primary)] transition hover:border-[var(--primary)] hover:bg-[var(--hover)]"
          title="Notifications"
        >
          <svg
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {notificationCount > 0 && (
            <span className="absolute -right-2 -top-2 min-w-5 rounded-full bg-[var(--magenta)] px-1.5 py-0.5 text-xs font-bold text-white">
              {notificationCount}
            </span>
          )}
        </button>

        {notifications && (
          <div className="absolute right-0 top-full mt-3 [&>div]:static [&>div]:max-w-[calc(100vw-2rem)]">
            {notifications}
          </div>
        )}

        <div className="hidden text-right sm:block">
          <p className="text-sm font-semibold">{currentUser.name}</p>
          <p className="text-xs text-[var(--text-secondary)]">{currentUser.role}</p>
        </div>

        <button
          type="button"
          onClick={() => onLogout()}
          title="Logout"
          aria-label="Logout"
          className="inline-flex shrink-0 items-center justify-center rounded border border-[var(--primary)] p-2 text-sm font-semibold text-[var(--primary)] transition hover:bg-[var(--hover)]"
        >
          <LogOut className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Crop the asset's transparent padding without stretching the wordmark. */}
        <div className="relative h-10 w-28 shrink-0 overflow-hidden sm:w-36">
          <img
            src={Logo}
            alt="Scalian"
            className="absolute left-0 top-1/2 h-auto w-full -translate-y-1/2"
          />
        </div>
      </div>
    </header>
  )
}
