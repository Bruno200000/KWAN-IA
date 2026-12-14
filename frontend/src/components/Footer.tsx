import React from "react";
import Link from "next/link";
import { KwanLogo } from "./Navbar";

export default function Footer() {
  return (
    <footer className="border-t border-white/10 bg-[#080A08] py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2 space-y-4">
            <KwanLogo />
            <p className="max-w-md text-sm leading-relaxed text-[#A1A1A1]">
              KWAN, l&apos;intelligence de nos langues. Plateforme d&apos;intelligence artificielle
              africaine dédiée à l&apos;apprentissage, la compréhension et la préservation du
              patrimoine linguistique ivoirien et africain.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-white">
              Plateforme
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#A1A1A1]">
              <li>
                <Link href="/#mission" className="hover:text-[#C6F000] transition-colors">
                  Notre mission
                </Link>
              </li>
              <li>
                <Link href="/langues" className="hover:text-[#C6F000] transition-colors">
                  Découvrir les langues
                </Link>
              </li>
              <li>
                <Link href="/apprendre" className="hover:text-[#C6F000] transition-colors">
                  Espace Apprentissage
                </Link>
              </li>
              <li>
                <Link href="/assistant" className="hover:text-[#C6F000] transition-colors">
                  Assistant KWAN
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:text-[#C6F000] transition-colors">
                  Espace Administrateur
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-white">
              Informations
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#A1A1A1]">
              <li>
                <a href="mailto:contact@kwan.ai" className="hover:text-[#C6F000] transition-colors">
                  Contact · contact@kwan.ai
                </a>
              </li>
              <li>
                <Link href="/#mission" className="hover:text-[#C6F000] transition-colors">
                  Politique de confidentialité
                </Link>
              </li>
              <li>
                <Link href="/#mission" className="hover:text-[#C6F000] transition-colors">
                  Conditions d&apos;utilisation
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-8 text-xs text-[#A1A1A1] sm:flex-row sm:items-center">
          <p>© 2026 KWAN AI. Tous droits réservés.</p>
          <p className="font-mono text-[11px] text-[#A1A1A1]/80">
            Côte d&apos;Ivoire · Priorité Tagbana (Hambol)
          </p>
        </div>
      </div>
    </footer>
  );
}
