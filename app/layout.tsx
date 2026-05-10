import type { Metadata } from "next";
import "./globals.css";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Away Financial Model Generator",
  description: "Real estate deal evaluation for Away.center",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="relative min-h-screen z-10">
          <header className="border-b border-border bg-paper/80 backdrop-blur-sm sticky top-0 z-50 no-print">
            <div className="max-w-[1400px] mx-auto px-6 py-4 flex items-center justify-between">
              <Link href="/" className="flex items-baseline gap-3 group">
                <span className="font-display text-2xl font-medium tracking-tight">
                  away
                </span>
                <span className="text-[11px] uppercase tracking-[0.2em] text-muted">
                  Financial Model
                </span>
              </Link>
              <nav className="flex items-center gap-6 text-sm">
                <Link href="/" className="text-ink hover:text-teal transition-colors">
                  Deals
                </Link>
                <Link
                  href="/create"
                  className="bg-ink text-paper px-4 py-2 rounded-full text-sm font-medium hover:bg-teal transition-colors"
                >
                  + New Deal
                </Link>
              </nav>
            </div>
          </header>
          <main className="max-w-[1400px] mx-auto px-6 py-8">{children}</main>
          <footer className="max-w-[1400px] mx-auto px-6 py-8 text-xs text-muted border-t border-border mt-12">
            Away.center · Financial modeling for real estate deal evaluation. v1.0
          </footer>
        </div>
      </body>
    </html>
  );
}
