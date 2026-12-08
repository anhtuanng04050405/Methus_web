"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  LogOut,
  Settings,
  KeyRound,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { MethusLogo } from "./MethusLogo";
import { UserAvatar } from "./UserAvatar";

export interface ShellNavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  exact?: boolean;
}

interface AppShellProps {
  roleTitle: string;
  roleSubtitle: string;
  headerSubtitle?: string;
  headerExtra?: React.ReactNode;
  settingsHref: string;
  navItems: ShellNavItem[];
  onRefresh?: () => void;
  isRefreshing?: boolean;
  children: React.ReactNode;
}

export function AppShell({
  roleTitle,
  roleSubtitle,
  headerSubtitle,
  headerExtra,
  settingsHref,
  navItems,
  onRefresh,
  isRefreshing = false,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const { profile, warning, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const isActive = (item: ShellNavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] text-[#111827]">
      <div className="mx-auto flex min-h-screen max-w-[1440px] flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden w-[240px] shrink-0 flex-col border-r border-[#E2E8E4] bg-white px-3.5 py-5 lg:sticky lg:top-0 lg:flex lg:h-screen">
          <div className="px-2">
            <MethusLogo href={navItems[0]?.href ?? "/"} />
          </div>
          <p className="mt-6 mb-2 px-2 text-[11px] font-bold tracking-widest text-[#6B7280] uppercase">
            {roleTitle}
          </p>
          <nav className="flex flex-col gap-1" aria-label="Điều hướng chính">
            {navItems.map((item) => {
              const active = isActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    active
                      ? "border border-[#C8DEC1] bg-[#EDF6ED] font-bold text-[#1B3B2E]"
                      : "border border-transparent text-[#374151] hover:bg-[#F3F6F4] hover:text-[#1B3B2E]"
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="mt-auto border-t border-[#E2E8E4] pt-4 text-xs text-[#6B7280]">
            <p className="px-2 font-medium text-[#374151]">Methus Platform</p>
            <p className="mt-0.5 px-2 text-[11px]">{roleSubtitle}</p>
            <button
              type="button"
              onClick={() => void signOut()}
              className="mt-3 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất
            </button>
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top AppBar */}
          <header className="sticky top-0 z-30 border-b border-[#E2E8E4] bg-white/95 backdrop-blur-sm">
            <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
              <div className="flex items-center gap-3">
                <div className="lg:hidden">
                  <MethusLogo href={navItems[0]?.href ?? "/"} size="sm" />
                </div>
                <span className="hidden text-sm font-medium text-[#6B7280] lg:inline">
                  {headerSubtitle ?? roleSubtitle}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                {headerExtra}
                {onRefresh && (
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={isRefreshing}
                    title="Làm mới dữ liệu"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8E4] bg-white text-[#1B3B2E] transition hover:bg-[#EDF6ED] disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
                    />
                  </button>
                )}

                <div className="relative" ref={menuRef}>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-right transition hover:bg-[#F3F6F4]"
                  >
                    <div className="hidden max-w-[180px] sm:block">
                      <p className="truncate text-sm font-bold leading-tight text-[#111827]">
                        {roleTitle}
                      </p>
                      <p className="truncate text-xs leading-tight text-[#6B7280]">
                        {profile?.fullName ?? ""}
                      </p>
                    </div>
                    <UserAvatar
                      name={profile?.fullName}
                      avatarUrl={profile?.avatarUrl}
                      size="md"
                    />
                    <ChevronDown className="h-4 w-4 text-[#6B7280]" />
                  </button>

                  {menuOpen && (
                    <div className="absolute right-0 mt-2 w-56 rounded-xl border border-[#E2E8E4] bg-white p-1.5 shadow-xl">
                      <div className="border-b border-[#E2E8E4] px-3 py-2 sm:hidden">
                        <p className="truncate text-sm font-bold text-[#111827]">
                          {profile?.fullName}
                        </p>
                        <p className="truncate text-xs text-[#6B7280]">
                          {profile?.email}
                        </p>
                      </div>
                      <Link
                        href={settingsHref}
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[#111827] hover:bg-[#F3F6F4]"
                      >
                        <Settings className="h-4 w-4 text-[#1B3B2E]" />
                        Cài đặt tài khoản
                      </Link>
                      <Link
                        href="/update-password"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[#111827] hover:bg-[#F3F6F4]"
                      >
                        <KeyRound className="h-4 w-4 text-[#1B3B2E]" />
                        Đổi mật khẩu
                      </Link>
                      <div className="my-1 border-t border-[#E2E8E4]" />
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          void signOut();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        <LogOut className="h-4 w-4" />
                        Đăng xuất
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Mobile Horizontal Nav Bar */}
            <nav
              className="flex gap-1 overflow-x-auto border-t border-[#E2E8E4] bg-[#F9FAF9] px-3 py-2 lg:hidden"
              aria-label="Điều hướng di động"
            >
              {navItems.map((item) => {
                const active = isActive(item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-[#1B3B2E] text-white"
                        : "bg-white text-[#374151] border border-[#E2E8E4]"
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </header>

          {/* Main Content */}
          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-6xl">
              {warning && (
                <div className="mb-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
                  {warning}
                </div>
              )}
              {children}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
