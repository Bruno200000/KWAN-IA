"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, ShieldCheck, Sparkles } from "lucide-react";
import { useStoredUser } from "@/lib/useStoredUser";

export function KwanLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 group select-none">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#C6F000]/40 bg-[#151815] shadow-[0_0_20px_-4px_rgba(198,240,0,0.45)]">
        <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M16 4L26 16L16 28L6 16L16 4Z"
            stroke="#C6F000"
            strokeWidth="1.75"
          />
          <circle cx="16" cy="16" r="3.2" fill="#C6F000" />
          <path d="M16 8V11M16 21V24M8 16H11M21 16H24" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-display text-lg font-bold tracking-[0.16em] text-white">
          KWAN <span className="text-[#C6F000]">IA</span>
        </span>
        {!compact && (
          <span className="text-[9px] uppercase tracking-[0.24em] text-[#A1A1A1]">
            L&apos;intelligence de nos langues
          </span>
        )}
      </span>
    </span>
  );
}

export default function Navbar() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const user = useStoredUser();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  const navLinks = [
    { label: "Accueil", href: "/" },
    { label: "Découvrir les langues", href: "/#langues" },
    { label: "Apprendre", href: "/apprendre" },
    { label: "Notre mission", href: "/#mission" },
    { label: "Connexion", href: "/connexion" },
    { label: "Connexion admin", href: "/admin/connexion" },
  ];

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled || pathname !== "/"
          ? "bg-[#080A08]/88 backdrop-blur-xl border-b border-white/10"
          : "bg-transparent border-b border-transparent"
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label="Accueil KWAN AI">
          <KwanLogo />
        </Link>

        {/* Desktop menu */}
        <nav className="hidden lg:flex items-center gap-7" aria-label="Navigation principale">
          {navLinks.map((item) => {
            const active = item.href !== "/" && pathname === item.href;
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`text-sm font-medium transition-colors ${
                  active ? "text-[#C6F000]" : "text-[#A1A1A1] hover:text-white"
                }`}
              >
                {item.label === "Connexion" && user ? user.full_name.split(" ")[0] : item.label}
              </Link>
            );
          })}
          <Link
            href="/assistant"
            className={`inline-flex items-center gap-1.5 text-sm font-medium transition-colors ${
              pathname === "/assistant" ? "text-[#C6F000]" : "text-[#A1A1A1] hover:text-white"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-[#C6F000]" />
            Assistant IA
          </Link>
          {user && (user.role === "admin" || user.role === "contributor") && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-1 rounded-full border border-[#C6F000]/30 bg-[#151815] px-3 py-1 text-xs font-medium text-[#C6F000] hover:bg-[#C6F000]/10"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin
            </Link>
          )}
        </nav>

        <div className="hidden lg:flex items-center gap-3">
          <Link
            href="/apprendre"
            className="rounded-full bg-[#C6F000] px-5 py-2.5 text-xs font-bold tracking-[0.08em] text-[#080A08] transition-all hover:bg-[#d7ff26] hover:shadow-[0_0_26px_rgba(198,240,0,0.45)]"
          >
            COMMENCER À APPRENDRE
          </Link>
        </div>

        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="inline-flex items-center justify-center rounded-full border border-white/15 bg-[#151815] p-2.5 text-white lg:hidden"
          aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#080A08]/98 px-4 py-6 backdrop-blur-xl lg:hidden">
          <div className="flex flex-col gap-4">
            {navLinks.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="text-base font-medium text-white/90 hover:text-[#C6F000]"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/assistant"
              onClick={() => setMobileOpen(false)}
              className="text-base font-medium text-white/90 hover:text-[#C6F000]"
            >
              Assistant conversationnel KWAN
            </Link>
            <Link
              href="/langues"
              onClick={() => setMobileOpen(false)}
              className="text-base font-medium text-white/90 hover:text-[#C6F000]"
            >
              Base de connaissances
            </Link>
            {user && (user.role === "admin" || user.role === "contributor") && (
              <Link
                href="/admin"
                onClick={() => setMobileOpen(false)}
                className="text-base font-medium text-[#A1A1A1] hover:text-[#C6F000]"
              >
                Tableau de bord contributeur
              </Link>
            )}
            <Link
              href="/apprendre"
              onClick={() => setMobileOpen(false)}
              className="mt-2 inline-flex justify-center rounded-full bg-[#C6F000] px-6 py-3 text-xs font-bold tracking-[0.08em] text-[#080A08]"
            >
              COMMENCER À APPRENDRE
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
