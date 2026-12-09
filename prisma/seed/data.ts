/** DEMO catalogue data. Everything created from this file is flagged isDemo = true. */

export const img = (seed: string, label = "", w = 800) => `/img/ph/${encodeURIComponent(seed)}?w=${w}&h=${w}${label ? `&t=${encodeURIComponent(label)}` : ""}`;

export const CATEGORIES: { slug: string; name: string; icon: string; children: { slug: string; name: string; commissionBps?: number; requiresAuthenticity?: boolean }[]; commissionBps?: number }[] = [
  { slug: "electronics", name: "Electronics", icon: "Smartphone", commissionBps: 400, children: [
    { slug: "mobile-phones", name: "Mobile Phones", requiresAuthenticity: true },
    { slug: "laptops", name: "Laptops & Computers" },
    { slug: "audio", name: "Audio & Headphones" },
    { slug: "smart-home", name: "Smart Home" },
  ] },
  { slug: "fashion", name: "Fashion", icon: "Shirt", commissionBps: 600, children: [
    { slug: "mens-apparel", name: "Men's Apparel" },
    { slug: "womens-apparel", name: "Women's Apparel" },
    { slug: "shoes", name: "Shoes", requiresAuthenticity: true },
    { slug: "bags", name: "Bags & Accessories", requiresAuthenticity: true },
  ] },
  { slug: "home-living", name: "Home & Living", icon: "Sofa", children: [
    { slug: "kitchen", name: "Kitchen & Dining" },
    { slug: "furniture", name: "Furniture" },
    { slug: "home-decor", name: "Home Décor" },
  ] },
  { slug: "beauty", name: "Health & Beauty", icon: "Sparkles", children: [
    { slug: "skincare", name: "Skincare" },
    { slug: "makeup", name: "Makeup" },
  ] },
  { slug: "groceries", name: "Groceries", icon: "ShoppingBasket", commissionBps: 300, children: [
    { slug: "snacks", name: "Snacks & Pasalubong" },
    { slug: "coffee", name: "Coffee & Tea" },
  ] },
  { slug: "sports", name: "Sports & Outdoors", icon: "Bike", children: [
    { slug: "fitness", name: "Fitness" },
    { slug: "cycling", name: "Cycling" },
  ] },
  { slug: "toys-kids", name: "Toys & Kids", icon: "ToyBrick", children: [{ slug: "toys", name: "Toys" }] },
  { slug: "pets", name: "Pet Supplies", icon: "PawPrint", children: [{ slug: "pet-food", name: "Pet Food" }] },
];

export const BRANDS = ["Lumen", "Kalye", "Habi", "Tala", "Bayani", "Alon", "Sinag", "Dagat", "Bundok", "Ulan", "Kape Kultura", "Mabuhay Audio"];

export const STORES = [
  { slug: "lumen-tech-official", name: "Lumen Tech Official", city: "Makati", province: "Metro Manila", isOfficial: true, owner: "seller1", desc: "Official store of Lumen devices. 1-year local warranty on all items." },
  { slug: "kalye-streetwear", name: "Kalye Streetwear", city: "Quezon City", province: "Metro Manila", isOfficial: false, owner: "seller2", desc: "Locally designed streetwear, made in Marikina." },
  { slug: "habi-home", name: "Habi Home & Living", city: "Cebu City", province: "Cebu", isOfficial: false, owner: "seller3", desc: "Handwoven home goods from Visayan artisans." },
  { slug: "tala-beauty", name: "Tala Beauty", city: "Pasig", province: "Metro Manila", isOfficial: true, owner: "seller4", desc: "Clean skincare formulated for tropical skin." },
  { slug: "kape-kultura", name: "Kape Kultura", city: "Davao City", province: "Davao del Sur", isOfficial: false, owner: "seller5", desc: "Single-origin Mindanao coffee, roasted weekly." },
  { slug: "bundok-outdoors", name: "Bundok Outdoors", city: "Baguio", province: "Benguet", isOfficial: false, owner: "seller6", desc: "Gear for hikers, campers and weekend riders." },
  { slug: "mabuhay-audio", name: "Mabuhay Audio", city: "Makati", province: "Metro Manila", isOfficial: true, owner: "seller1", desc: "Earbuds, speakers and studio gear." },
  { slug: "pasalubong-hub", name: "Pasalubong Hub", city: "Iloilo City", province: "Iloilo", isOfficial: false, owner: "seller7", desc: "Regional delicacies shipped fresh nationwide." },
];

type P = {
  store: string; cat: string; brand?: string; name: string; price: number; compare?: number; weight?: number;
  options?: Record<string, string[]>; specs?: [string, string][]; tags: string[]; desc: string; warranty?: string; stock?: number;
};

export const PRODUCTS: P[] = [
  // Lumen Tech
  { store: "lumen-tech-official", cat: "mobile-phones", brand: "Lumen", name: "Lumen X5 5G Smartphone 8GB/256GB", price: 18999, compare: 22999, weight: 450, options: { Color: ["Graphite", "Seafoam", "Sunset"] }, specs: [["Display", "6.6\" AMOLED 120Hz"], ["Chipset", "Octa-core 2.8GHz"], ["Battery", "5000 mAh, 67W fast charge"], ["Camera", "64MP + 8MP + 2MP"], ["Storage", "256GB"], ["RAM", "8GB"]], tags: ["phone", "5g", "android", "smartphone"], desc: "Flagship-grade performance at a mid-range price. Bright 120Hz AMOLED display, all-day 5000 mAh battery and a 64MP camera that shines at night.", warranty: "1 year local warranty" },
  { store: "lumen-tech-official", cat: "mobile-phones", brand: "Lumen", name: "Lumen A2 Budget Phone 4GB/64GB", price: 5499, compare: 6499, weight: 400, options: { Color: ["Black", "Blue"] }, specs: [["Display", "6.5\" HD+ LCD"], ["Battery", "5000 mAh"], ["Camera", "13MP"], ["Storage", "64GB"]], tags: ["phone", "budget", "android"], desc: "Dependable everyday phone with a big battery — perfect for students and first-time smartphone owners.", warranty: "1 year local warranty" },
  { store: "lumen-tech-official", cat: "laptops", brand: "Lumen", name: "Lumen Book 14 Laptop Ryzen 5 16GB/512GB", price: 38999, compare: 44999, weight: 1800, options: { Color: ["Silver", "Space Gray"] }, specs: [["Processor", "Ryzen 5 7530U"], ["RAM", "16GB DDR4"], ["Storage", "512GB NVMe SSD"], ["Display", "14\" FHD IPS"], ["Weight", "1.4 kg"], ["OS", "Windows 11 Home"]], tags: ["laptop", "notebook", "work", "student"], desc: "Thin, light and fast. A 14-inch laptop that handles school, work and light creative tasks with ease.", warranty: "1 year local warranty" },
  { store: "lumen-tech-official", cat: "laptops", brand: "Lumen", name: "Lumen Book Pro 16 Core i7 32GB/1TB", price: 74999, compare: 82999, weight: 2600, options: { Color: ["Space Gray"] }, specs: [["Processor", "Intel Core i7-13700H"], ["RAM", "32GB DDR5"], ["Storage", "1TB NVMe SSD"], ["GPU", "RTX 4060 8GB"], ["Display", "16\" 2.5K 165Hz"]], tags: ["laptop", "gaming", "creator"], desc: "Creator and gaming powerhouse with a stunning 165Hz 2.5K display.", warranty: "2 years local warranty" },
  { store: "lumen-tech-official", cat: "smart-home", brand: "Lumen", name: "Lumen Smart Plug (2-Pack)", price: 899, compare: 1299, weight: 300, specs: [["Connectivity", "Wi-Fi 2.4GHz"], ["Max load", "10A"], ["Voice", "Works with Google & Alexa"]], tags: ["smart home", "plug", "wifi"], desc: "Control appliances from your phone, set schedules and track energy use." },
  { store: "lumen-tech-official", cat: "smart-home", brand: "Lumen", name: "Lumen 2K Wi-Fi Security Camera", price: 1899, compare: 2499, weight: 500, options: { Pack: ["1 camera", "2 cameras"] }, specs: [["Resolution", "2K (2304×1296)"], ["Night vision", "Up to 10 m"], ["Storage", "microSD up to 256GB"]], tags: ["cctv", "camera", "security"], desc: "Pan-tilt indoor camera with motion tracking and two-way audio." },
  // Mabuhay Audio
  { store: "mabuhay-audio", cat: "audio", brand: "Mabuhay Audio", name: "Mabuhay Buds Pro ANC Wireless Earbuds", price: 2499, compare: 3999, weight: 200, options: { Color: ["Black", "White", "Sage"] }, specs: [["Noise cancelling", "Hybrid ANC up to 42dB"], ["Battery", "8h + 32h case"], ["Bluetooth", "5.3"], ["Water resistance", "IPX5"]], tags: ["earbuds", "wireless", "anc", "bluetooth", "headphones"], desc: "Immersive sound with hybrid active noise cancellation. Commute-proof and sweat-resistant.", warranty: "1 year" },
  { store: "mabuhay-audio", cat: "audio", brand: "Mabuhay Audio", name: "Mabuhay Boom Portable Bluetooth Speaker", price: 1799, compare: 2299, weight: 700, options: { Color: ["Black", "Red", "Teal"] }, specs: [["Output", "20W"], ["Battery", "15 hours"], ["Waterproof", "IPX7"]], tags: ["speaker", "bluetooth", "portable"], desc: "Big sound for beach trips and videoke nights. Floats and survives a splash." },
  { store: "mabuhay-audio", cat: "audio", brand: "Mabuhay Audio", name: "Mabuhay Studio Over-Ear Headphones", price: 3299, compare: 4499, weight: 600, options: { Color: ["Black", "Cream"] }, specs: [["Driver", "40mm"], ["Battery", "60 hours"], ["ANC", "Yes"], ["Multipoint", "Yes"]], tags: ["headphones", "over-ear", "anc"], desc: "Plush comfort and 60-hour battery for long work-from-home days.", warranty: "1 year" },
  { store: "mabuhay-audio", cat: "audio", brand: "Alon", name: "Alon Neckband Sports Earphones", price: 699, compare: 999, weight: 150, options: { Color: ["Black", "Blue"] }, specs: [["Battery", "20h"], ["Water resistance", "IPX5"]], tags: ["earphones", "sports", "bluetooth"], desc: "Lightweight neckband earphones that stay put during runs." },
  // Kalye
  { store: "kalye-streetwear", cat: "mens-apparel", brand: "Kalye", name: "Kalye Oversized Heavyweight Tee", price: 549, compare: 699, weight: 300, options: { Color: ["Black", "White", "Olive"], Size: ["S", "M", "L", "XL"] }, specs: [["Material", "100% cotton, 240 GSM"], ["Fit", "Oversized"], ["Made in", "Marikina, PH"]], tags: ["shirt", "tshirt", "streetwear", "oversized"], desc: "Boxy, heavyweight cotton tee that holds its shape wash after wash." },
  { store: "kalye-streetwear", cat: "mens-apparel", brand: "Kalye", name: "Kalye Cargo Jogger Pants", price: 1199, compare: 1499, weight: 500, options: { Color: ["Black", "Khaki"], Size: ["S", "M", "L", "XL"] }, specs: [["Material", "Cotton twill with stretch"], ["Pockets", "6"]], tags: ["pants", "jogger", "cargo"], desc: "Utility joggers with tapered fit and plenty of pockets." },
  { store: "kalye-streetwear", cat: "womens-apparel", brand: "Kalye", name: "Kalye Cropped Hoodie", price: 999, compare: 1299, weight: 450, options: { Color: ["Lilac", "Cream", "Black"], Size: ["XS", "S", "M", "L"] }, specs: [["Material", "French terry cotton"]], tags: ["hoodie", "women", "cropped"], desc: "Soft French terry hoodie with a relaxed cropped fit." },
  { store: "kalye-streetwear", cat: "shoes", brand: "Bayani", name: "Bayani Runner Sneakers", price: 2899, compare: 3499, weight: 900, options: { Color: ["White/Gum", "Black"], Size: ["38", "39", "40", "41", "42", "43", "44"] }, specs: [["Upper", "Engineered mesh"], ["Sole", "Natural rubber"], ["Made in", "Marikina, PH"]], tags: ["shoes", "sneakers", "running"], desc: "Proudly Marikina-made runners with a cushioned, breathable build." },
  { store: "kalye-streetwear", cat: "bags", brand: "Kalye", name: "Kalye Everyday Sling Bag", price: 799, compare: 999, weight: 300, options: { Color: ["Black", "Sand"] }, specs: [["Material", "Water-resistant nylon"], ["Capacity", "3L"]], tags: ["bag", "sling", "crossbody"], desc: "Hands-free carry for your phone, wallet and powerbank." },
  // Habi
  { store: "habi-home", cat: "home-decor", brand: "Habi", name: "Handwoven Abaca Storage Basket Set of 3", price: 1450, compare: 1800, weight: 1200, options: { Finish: ["Natural", "Two-tone"] }, specs: [["Material", "Abaca fiber"], ["Sizes", "S/M/L"], ["Origin", "Catanduanes"]], tags: ["basket", "storage", "abaca", "handwoven", "decor"], desc: "Sturdy nesting baskets handwoven by artisans — organise in style." },
  { store: "habi-home", cat: "home-decor", brand: "Habi", name: "Rattan Wall Mirror 60cm", price: 2350, weight: 2500, specs: [["Diameter", "60 cm"], ["Material", "Rattan, glass"]], tags: ["mirror", "rattan", "decor"], desc: "Sunburst rattan mirror that warms up any room." },
  { store: "habi-home", cat: "kitchen", brand: "Habi", name: "Acacia Wood Serving Board", price: 690, compare: 850, weight: 900, options: { Size: ["Medium", "Large"] }, specs: [["Material", "Solid acacia"], ["Care", "Hand wash, oil monthly"]], tags: ["kitchen", "wood", "serving board"], desc: "Food-safe acacia board for charcuterie and everyday prep." },
  { store: "habi-home", cat: "kitchen", brand: "Habi", name: "Hand-thrown Ceramic Mug", price: 420, weight: 450, options: { Glaze: ["Sea Glass", "Volcanic", "Sand"] }, specs: [["Capacity", "350 ml"], ["Microwave safe", "Yes"]], tags: ["mug", "ceramic", "coffee"], desc: "Each mug is unique — glazed and fired in small batches." },
  { store: "habi-home", cat: "furniture", brand: "Habi", name: "Solihiya Accent Chair", price: 7800, compare: 8900, weight: 9000, specs: [["Material", "Narra frame, rattan weave"], ["Dimensions", "60 × 62 × 80 cm"]], tags: ["chair", "furniture", "solihiya", "rattan"], desc: "A modern take on the classic Filipino solihiya weave." },
  // Tala
  { store: "tala-beauty", cat: "skincare", brand: "Tala", name: "Tala Niacinamide 10% Serum 30ml", price: 499, compare: 650, weight: 120, specs: [["Key ingredients", "10% niacinamide, 1% zinc"], ["Skin type", "Oily / combination"]], tags: ["serum", "skincare", "niacinamide"], desc: "Lightweight serum that refines pores and controls shine in humid weather." },
  { store: "tala-beauty", cat: "skincare", brand: "Tala", name: "Tala Daily Sunscreen SPF50 PA++++", price: 599, compare: 749, weight: 120, options: { Size: ["50ml", "100ml"] }, specs: [["Protection", "SPF50 PA++++"], ["Finish", "Invisible, no white cast"]], tags: ["sunscreen", "spf", "skincare"], desc: "Featherlight daily sunscreen that layers well under makeup." },
  { store: "tala-beauty", cat: "skincare", brand: "Tala", name: "Tala Gentle Gel Cleanser 150ml", price: 349, weight: 200, specs: [["pH", "5.5"], ["Fragrance", "Free"]], tags: ["cleanser", "skincare"], desc: "Low-pH gel cleanser that won't strip your skin." },
  { store: "tala-beauty", cat: "makeup", brand: "Tala", name: "Tala Lip & Cheek Tint", price: 299, compare: 399, weight: 60, options: { Shade: ["Santan", "Gumamela", "Sampaguita"] }, specs: [["Finish", "Dewy"], ["Use", "Lips and cheeks"]], tags: ["tint", "makeup", "lip"], desc: "Buildable, long-wearing tint in shades inspired by Filipino blooms." },
  // Kape Kultura
  { store: "kape-kultura", cat: "coffee", brand: "Kape Kultura", name: "Mt. Apo Arabica Whole Beans 250g", price: 450, weight: 300, options: { Grind: ["Whole bean", "Espresso", "Drip", "French press"] }, specs: [["Origin", "Mt. Apo, Davao"], ["Roast", "Medium"], ["Notes", "Cacao, citrus, honey"]], tags: ["coffee", "arabica", "beans", "davao"], desc: "Award-winning Mt. Apo arabica, roasted weekly and shipped fresh." },
  { store: "kape-kultura", cat: "coffee", brand: "Kape Kultura", name: "Barako Blend Ground Coffee 500g", price: 380, compare: 420, weight: 550, specs: [["Origin", "Batangas liberica blend"], ["Roast", "Dark"]], tags: ["coffee", "barako", "ground"], desc: "Bold, strong kapeng barako for your morning kick." },
  { store: "kape-kultura", cat: "coffee", brand: "Kape Kultura", name: "Cold Brew Coffee Bags (10 pcs)", price: 320, weight: 250, specs: [["Yield", "10 × 1L"]], tags: ["coffee", "cold brew"], desc: "Steep overnight in the fridge for smooth, low-acid cold brew." },
  // Bundok
  { store: "bundok-outdoors", cat: "fitness", brand: "Bundok", name: "Bundok Trekking Backpack 40L", price: 2690, compare: 3290, weight: 1300, options: { Color: ["Forest", "Charcoal"] }, specs: [["Capacity", "40L"], ["Rain cover", "Included"], ["Frame", "Ventilated back panel"]], tags: ["backpack", "hiking", "trekking", "outdoor"], desc: "Built for Philippine trails — Pulag, Apo and everything in between." },
  { store: "bundok-outdoors", cat: "fitness", brand: "Bundok", name: "Insulated Steel Tumbler 1L", price: 690, compare: 890, weight: 600, options: { Color: ["Black", "Sage", "Sand", "Blue"] }, specs: [["Cold", "24 hours"], ["Hot", "12 hours"]], tags: ["tumbler", "bottle", "insulated"], desc: "Keeps drinks icy all day in Manila heat." },
  { store: "bundok-outdoors", cat: "cycling", brand: "Bundok", name: "Bike Rear Rack + Pannier Set", price: 1990, weight: 2200, specs: [["Load", "25 kg"], ["Pannier volume", "2 × 15L"]], tags: ["cycling", "bike", "pannier"], desc: "Commute or tour with waterproof panniers and a sturdy alloy rack." },
  { store: "bundok-outdoors", cat: "fitness", brand: "Bundok", name: "Yoga Mat 6mm Non-slip", price: 799, compare: 999, weight: 1100, options: { Color: ["Purple", "Teal", "Grey"] }, specs: [["Thickness", "6mm"], ["Material", "TPE"]], tags: ["yoga", "mat", "fitness"], desc: "Cushioned, grippy mat for home workouts." },
  // Pasalubong
  { store: "pasalubong-hub", cat: "snacks", brand: "Sinag", name: "Iloilo Butterscotch Box of 12", price: 280, weight: 500, specs: [["Shelf life", "14 days"], ["Origin", "Iloilo City"]], tags: ["pasalubong", "snacks", "butterscotch", "iloilo"], desc: "Chewy, buttery bars baked fresh in Iloilo." },
  { store: "pasalubong-hub", cat: "snacks", brand: "Sinag", name: "Dried Mangoes 500g", price: 360, compare: 420, weight: 550, tags: ["dried mango", "snacks", "cebu", "pasalubong"], specs: [["Origin", "Cebu"]], desc: "Sweet, tangy Cebu dried mangoes — the classic pasalubong." },
  { store: "pasalubong-hub", cat: "snacks", brand: "Sinag", name: "Piaya Ube Pack of 10", price: 180, weight: 400, tags: ["piaya", "snacks", "ube", "negros"], specs: [["Flavor", "Ube"]], desc: "Flaky flatbread filled with ube halaya." },
  { store: "pasalubong-hub", cat: "snacks", brand: "Sinag", name: "Biscocho Garlic Toast 250g", price: 150, weight: 300, tags: ["biscocho", "snacks"], specs: [["Flavor", "Garlic butter"]], desc: "Crunchy twice-baked bread with garlic butter." },
];

export const DEMO_PASSWORD = "Password123";
