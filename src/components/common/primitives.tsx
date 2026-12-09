import Link from "next/link";
import { Star, PackageOpen, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { peso, discountPercent, compactNumber } from "@/lib/money";

export function Price({ value, compareAt, size = "md", className }: { value: number; compareAt?: number | null; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  const pct = discountPercent(value, compareAt);
  const sz = { sm: "text-sm", md: "text-base", lg: "text-xl", xl: "text-3xl" }[size];
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}>
      <span className={cn("font-semibold text-foreground", sz, pct > 0 && "text-sale")}>{peso(value)}</span>
      {pct > 0 && (
        <>
          <span className="text-xs text-muted-foreground line-through">{peso(compareAt!)}</span>
          <span className="rounded bg-sale/10 px-1 text-xs font-medium text-sale">-{pct}%</span>
        </>
      )}
    </span>
  );
}

export function Stars({ value, size = 14, className }: { value: number; size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center", className)} aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i + 1));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star className="absolute inset-0 text-muted-foreground/30" style={{ width: size, height: size }} fill="currentColor" strokeWidth={0} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className="text-rating" style={{ width: size, height: size }} fill="currentColor" strokeWidth={0} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function RatingLine({ rating, count, sold }: { rating: number; count: number; sold?: number }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {count > 0 ? (
        <span className="flex items-center gap-0.5">
          <Star className="size-3 fill-rating text-rating" aria-hidden />
          <span>{rating.toFixed(1)}</span>
        </span>
      ) : (
        <span>No ratings yet</span>
      )}
      {sold != null && sold > 0 && <span>· {compactNumber(sold)} sold</span>}
    </span>
  );
}

export function EmptyState({ title, description, action, icon: Icon = PackageOpen, className }: { title: string; description?: string; action?: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-14 text-center", className)}>
      <Icon className="mb-3 size-10 text-muted-foreground/60" />
      <p className="font-medium">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions, back }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {back && (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" /> {back.label}
          </Link>
        )}
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function SectionHeader({ title, href, linkLabel = "See all", extra }: { title: string; href?: string; linkLabel?: string; extra?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {extra}
      </div>
      {href && (
        <Link href={href} className="inline-flex items-center gap-0.5 text-sm font-medium text-primary hover:underline">
          {linkLabel} <ChevronRight className="size-4" />
        </Link>
      )}
    </div>
  );
}

/** Server-rendered pagination using query-string links. */
export function PaginationLinks({ page, pages, buildHref }: { page: number; pages: number; buildHref: (p: number) => string }) {
  if (pages <= 1) return null;
  const nums: (number | "…")[] = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== "…") nums.push("…");
  }
  const cls = "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-3 text-sm";
  return (
    <nav className="mt-8 flex items-center justify-center gap-1.5" aria-label="Pagination">
      {page > 1 ? <Link className={cls + " hover:bg-muted"} href={buildHref(page - 1)} aria-label="Previous page"><ChevronLeft className="size-4" /></Link> : <span className={cls + " opacity-40"}><ChevronLeft className="size-4" /></span>}
      {nums.map((n, i) =>
        n === "…" ? <span key={"e" + i} className="px-1 text-muted-foreground">…</span>
        : n === page ? <span key={n} aria-current="page" className={cls + " border-primary bg-primary text-primary-foreground"}>{n}</span>
        : <Link key={n} href={buildHref(n)} className={cls + " hover:bg-muted"}>{n}</Link>,
      )}
      {page < pages ? <Link className={cls + " hover:bg-muted"} href={buildHref(page + 1)} aria-label="Next page"><ChevronRight className="size-4" /></Link> : <span className={cls + " opacity-40"}><ChevronRight className="size-4" /></span>}
    </nav>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; tone?: "default" | "warn" | "good" }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{label}</span>
        {Icon && <Icon className={cn("size-4", tone === "warn" && "text-sale", tone === "good" && "text-success")} />}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

const STATUS_TONES: Record<string, string> = {
  green: "bg-success/10 text-success",
  red: "bg-sale/10 text-sale",
  amber: "bg-rating/15 text-amber-700",
  blue: "bg-primary/10 text-primary",
  gray: "bg-muted text-muted-foreground",
};

export function StatusPill({ children, tone = "gray" }: { children: React.ReactNode; tone?: keyof typeof STATUS_TONES }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", STATUS_TONES[tone])}>{children}</span>;
}

export function orderTone(status: string): keyof typeof STATUS_TONES {
  if (["COMPLETED", "DELIVERED"].includes(status)) return "green";
  if (["CANCELLED", "FAILED_DELIVERY", "REFUNDED", "RETURNED"].includes(status)) return "red";
  if (["PENDING_PAYMENT", "RETURN_REQUESTED"].includes(status)) return "amber";
  return "blue";
}

/** Native <select> styled to match inputs — posts naturally with FormData. */
export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export function Img({ src, alt, className }: { src: string | null | undefined; alt: string; className?: string }) {
  // Plain <img>: demo images are SVG placeholders and uploads may come from any configured storage host.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src || "/img/ph/none?w=400"} alt={alt} loading="lazy" decoding="async" className={cn("bg-muted object-cover", className)} />;
}

export function KeyValue({ items, className }: { items: [React.ReactNode, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
