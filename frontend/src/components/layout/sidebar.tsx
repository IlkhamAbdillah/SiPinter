"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { LogoutButton } from "@/features/auth/components/logout-button";
import { roleLabels, type CurrentUser } from "@/features/auth/types";
import { extendedColor } from "@/utils/extendedColor";
import Image from "next/image";

type NavIconName = "dashboard" | "upload" | "settings" | "users" | "students";

const links: {
  href: string;
  label: string;
  icon: NavIconName;
  adminOnly?: boolean;
}[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/exams", label: "Daftar Ujian", icon: "upload" },
  { href: "/users", label: "Kelola Akun", icon: "users", adminOnly: true },
  { href: "/students", label: "Data Mahasiswa", icon: "students", adminOnly: true },
  // Developer settings (AI provider, connectivity). The API also refuses non-admins.
  { href: "/settings", label: "Pengaturan", icon: "settings", adminOnly: true },
];

function NavIcon({ name }: { name: NavIconName }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.7,
  };

  return (
    <svg
      aria-hidden="true"
      className="size-4 shrink-0"
      viewBox="0 0 24 24"
      {...common}
    >
      {name === "dashboard" && (
        <>
          <rect x="4" y="4" width="6" height="6" rx="1" />
          <rect x="14" y="4" width="6" height="6" rx="1" />
          <rect x="4" y="14" width="6" height="6" rx="1" />
          <rect x="14" y="14" width="6" height="6" rx="1" />
        </>
      )}
      {name === "upload" && (
        <>
          <path d="M12 16V4m0 0L8 8m4-4 4 4" />
          <path d="M5 14v5h14v-5" />
        </>
      )}
      {name === "users" && (
        <>
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 19v-1a5.5 5.5 0 0 1 11 0v1zM16 5.3a3 3 0 0 1 0 5.8M17 14a4.8 4.8 0 0 1 3.5 4.6v.4" />
        </>
      )}
      {name === "students" && (
        <>
          <path d="m3 9 9-4 9 4-9 4z" />
          <path d="M7 11v4.5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V11M21 9v5" />
        </>
      )}
      {name === "settings" && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
        </>
      )}
    </svg>
  );
}

export function Sidebar({ user }: { user: CurrentUser }) {
  const pathname = usePathname();

  return (
    <aside
      className="flex flex-col px-3 py-4 md:sticky md:top-0 md:h-screen md:px-3.5 md:py-5"
      style={{ backgroundColor: extendedColor.brand.deep }}
    >
      <Link
        href="/dashboard"
        className="flex items-center gap-2.5 px-2 font-inter-bold text-lg"
      >
        <span
          className="grid size-7 place-items-center rounded-lg font-inter-extra-bold text-xs"
          style={{
            backgroundColor: extendedColor.auth.ivory,
            color: extendedColor.brand.deep,
          }}
        >
          <Image
            src="/images/logoblack.svg"
            alt="Logo SiPinter"
            width={20}
            height={20}
            className="h-5 w-5"
          />
        </span>
        <span
          className="font-iosevka-charon-mono-bold"
          style={{ color: extendedColor.auth.ivory }}
        >
          SiPinter
        </span>
      </Link>

      <nav
        aria-label="Menu utama"
        className="mt-6 flex gap-1 overflow-x-auto md:flex-col"
      >
        {links
          .filter((link) => !link.adminOnly || user.role === "admin")
          .map(({ href, label, icon }) => {
            const active =
              pathname === href ||
              (href !== "/dashboard" && pathname.startsWith(href));
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className="flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2.5 font-inter-regular text-xs transition-colors hover:bg-[var(--button-hover)] hover:cursor-pointer"
                style={{
                  backgroundColor: active
                    ? `color-mix(in srgb, ${extendedColor.auth.ivory} 12%, transparent)`
                    : undefined,
                  color: active
                    ? extendedColor.auth.ivory
                    : extendedColor.status["info-surface"],
                  "--button-hover": `color-mix(in srgb, ${extendedColor.auth.ivory} 8%, transparent)`,
                } as React.CSSProperties}
              >
                <NavIcon name={icon} />
                {label}
              </Link>
            );
          })}
      </nav>

      <div
        className="mt-5 flex flex-col min-w-0 items-center gap-2 border-t pt-4 md:mt-auto md:items-start"
        style={{
          borderColor: `color-mix(in srgb, ${extendedColor.auth.ivory} 22%, transparent)`,
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full font-inter-bold text-xs"
            style={{
              backgroundColor: extendedColor.auth.ivory,
              color: extendedColor.action.primary,
            }}
          >
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p
              className="truncate font-inter-bold text-sm"
              style={{ color: extendedColor.auth.ivory }}
            >
              {user.name}
            </p>
            <p
              className="truncate font-inter-regular text-[10px]"
              style={{ color: extendedColor.status["info-surface"] }}
            >
              {roleLabels[user.role]}
            </p>
          </div>
        </div>
        <LogoutButton />
      </div>
    </aside>
  );
}
