export const site = {
  name: "Palengke",
  tagline: "Shop local. Shop live. Shop smarter.",
  description:
    "A multi-vendor marketplace for the Philippines — live shopping, group buys, verified sellers and an AI shopping assistant.",
  currency: "PHP",
  supportEmail: "support@palengke.example",
};

/** Admin permission catalogue (granular admin RBAC). */
export const ADMIN_PERMISSIONS = {
  "dashboard.view": "View overview dashboard & analytics",
  "users.manage": "Manage users (suspend, roles)",
  "sellers.manage": "Approve / suspend sellers and verify stores",
  "catalog.moderate": "Moderate products & categories",
  "orders.manage": "View and intervene in orders",
  "finance.view": "View payments, commissions and payouts",
  "finance.payouts": "Approve and pay out seller/rider payouts",
  "finance.refunds": "Process refunds",
  "finance.commissions": "Configure commission rules",
  "disputes.manage": "Resolve disputes",
  "promotions.manage": "Manage platform promotions, vouchers, banners",
  "couriers.manage": "Manage couriers and delivery partners",
  "content.moderate": "Moderate reviews, posts and reports",
  "fraud.manage": "Handle fraud reports",
  "audit.view": "View audit logs",
  "settings.manage": "Configure platform settings & payment methods",
  "admins.manage": "Manage admin roles and memberships",
} as const;

export type AdminPermission = keyof typeof ADMIN_PERMISSIONS;
export const ALL_ADMIN_PERMISSIONS = Object.keys(ADMIN_PERMISSIONS) as AdminPermission[];

/** Store staff permission catalogue. Owners implicitly have all. */
export const STORE_PERMISSIONS = {
  products: "Products & inventory",
  orders: "Orders & shipping",
  chat: "Customer chat",
  promotions: "Vouchers & promotions",
  analytics: "Analytics",
  finance: "Earnings & payouts",
  settings: "Store settings & staff",
  live: "Livestreams",
} as const;
export type StorePermission = keyof typeof STORE_PERMISSIONS;
