import Link from "next/link";
import { site } from "@/config/site";

const cols = [
  { title: "Shop", links: [["Flash deals", "/flash-deals"], ["Live shopping", "/live"], ["Group buys", "/group-buys"], ["Community feed", "/feed"], ["AI assistant", "/assistant"]] },
  { title: "Help", links: [["Help center", "/help"], ["Track an order", "/track"], ["Returns & refunds", "/help#returns"], ["Verify authenticity", "/verify"]] },
  { title: "Sell & earn", links: [["Sell on " + site.name, "/account/sell"], ["Seller Center", "/seller"], ["Become a rider", "/account/ride"], ["Referral program", "/account/referrals"]] },
];

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-muted/30 pb-20 md:pb-0">
      <div className="container-page grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="font-semibold">{site.name}</p>
          <p className="mt-2 max-w-xs text-sm text-muted-foreground">{site.description}</p>
          <p className="mt-4 text-xs text-muted-foreground">We accept GCash, Maya, cards, online banking and cash on delivery.</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="text-sm font-medium">{c.title}</p>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              {c.links.map(([label, href]) => (
                <li key={href}><Link href={href} className="hover:text-foreground">{label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t py-4 text-center text-xs text-muted-foreground">© {site.name}. All rights reserved.</div>
    </footer>
  );
}
