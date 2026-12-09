import Link from "next/link";
import { Logo } from "@/components/layout/site-header";
import { site } from "@/config/site";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="border-b bg-background">
        <div className="container-page flex h-16 items-center justify-between">
          <Logo />
          <Link href="/help" className="text-sm text-muted-foreground hover:text-foreground">Need help?</Link>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-10">{children}</main>
      <footer className="py-6 text-center text-xs text-muted-foreground">© {site.name}</footer>
    </div>
  );
}
