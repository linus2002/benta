import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/config/site";
import { PageHeader } from "@/components/common/primitives";

export const metadata: Metadata = { title: "Help center" };

const FAQ: { id?: string; q: string; a: React.ReactNode }[] = [
  { q: "How do I track my order?", a: <>Open <Link href="/account/orders" className="text-primary underline">My orders</Link> and select the order, or use <Link href="/track" className="text-primary underline">Track a package</Link> with your tracking number.</> },
  { q: "Which payment methods are accepted?", a: "Cash on delivery (orders up to ₱20,000), GCash, Maya, credit/debit cards and online banking. Online payments are processed by our payment partner; we never store your card details." },
  { q: "How long do I have to pay for an online order?", a: "Items are reserved for 30 minutes. Unpaid orders are cancelled automatically and the stock is released." },
  { q: "Can I cancel my order?", a: "Yes, while it's unpaid or before the seller ships it. Paid online orders are refunded to the original payment method." },
  { q: "How do returns and refunds work?", a: `You can request a return within 7 days of delivery if the item is damaged, wrong, or not as described. The seller has 2 days to respond; if you can't agree, escalate to ${site.name} support from the order page.` },
  { q: "What is buyer protection?", a: "Payment for your order is only released to the seller after you confirm receipt (or 7 days after delivery). Keep all communication and payments on the platform to stay protected." },
  { q: "How do group buys work?", a: "Join a group buy to lock in a lower price. If enough people join before the deadline, everyone's order is placed at the group price. If not, nobody is charged." },
  { q: "How do I verify an item is authentic?", a: <>Look for the “Authenticity verified” badge, then enter the code on the included tag at <Link href="/verify" className="text-primary underline">Verify authenticity</Link>.</> },
  { q: "How do I become a seller or rider?", a: <>Apply at <Link href="/account/sell" className="text-primary underline">Start selling</Link> or <Link href="/account/ride" className="text-primary underline">Become a rider</Link>. Our team verifies documents within 1–2 business days.</> },
  { id: "terms", q: "Terms of service", a: `By using ${site.name} you agree to buy and sell lawfully, to keep transactions on the platform, and not to list prohibited or counterfeit items. ${site.name} may suspend accounts that violate these terms.` },
  { id: "privacy", q: "Privacy policy", a: `We process your personal data in line with the Data Privacy Act of 2012 (RA 10173): only to fulfil orders, prevent fraud and, if you opt in, send promotions. Sellers and riders only receive the delivery details they need.` },
];

export default function HelpPage() {
  return (
    <div className="container-page max-w-3xl py-8">
      <PageHeader title="Help center" description="Answers to common questions. Still stuck? Chat with the seller from your order page, or open a dispute for order problems." />
      <div className="divide-y rounded-xl border bg-card">
        {FAQ.map((f) => (
          <details key={f.q} id={f.id} className="group scroll-mt-24 p-4">
            <summary className="cursor-pointer list-none font-medium marker:hidden">
              <span className="flex items-center justify-between gap-2">{f.q}<span className="text-muted-foreground transition group-open:rotate-45">+</span></span>
            </summary>
            <div className="mt-2 text-sm text-muted-foreground">{f.a}</div>
          </details>
        ))}
      </div>
    </div>
  );
}
