import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "KWAN AI — L'intelligence de nos langues",
  description:
    "Plateforme d'intelligence artificielle dédiée à l'apprentissage, la compréhension, la transmission et la préservation des langues africaines (Tagbana, Djimini, Djamala, Mangoro, Dioula).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      className={`${jakarta.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#080A08] text-white font-sans selection:bg-[#C6F000] selection:text-[#080A08]">
        {children}
      </body>
    </html>
  );
}
