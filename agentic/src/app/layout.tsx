import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Vibe Coder | LinkedIn Photo Refinery",
  description:
    "Upload a headshot, dial in the cinematic vibe, and download a LinkedIn-ready portrait in seconds.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className={`${inter.className} bg-surface text-slate-100 antialiased`}>
        {children}
      </body>
    </html>
  );
}
