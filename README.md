# Timezone Outlet

Online store for [Timezone Outlet](https://instagram.com/timezone_outlet), selling authentic branded watches: Michael Kors, Coach, Just Cavalli, Emporio Armani, BOSS and Armani Exchange.

Live site: https://timezone-outlet-website.vercel.app

## What the website does

**Storefront**
- Home page with a 3D hero that plays the product videos one after another, with the video's own background removed so only the watch shows against the black page.
- Catalogue of 69 watches with filters for Him / Her and for each brand.
- A detail page for every watch (`/watch/<id>`) with price, MRP, savings and a quantity picker.
- Clean links without `.html` (for example `/checkout`).

**Cart and checkout**
- Add to Cart from the catalogue or a watch page. The cart is kept in the browser, so it survives a refresh.
- Delivery form: name, email, mobile, address, landmark, PIN code, city and state. Entering the PIN code fills in the city and state; city is a searchable list; state is a dropdown. Address suggestions appear while typing if a Google Maps key is set.
- Two ways to pay:
  - **Pay online** through Razorpay (cards, UPI, netbanking, wallets, EMI).
  - **Cash on Delivery**.
- Prices are recalculated on the server from `data/products.json`, so the amount charged cannot be changed from the browser.
- Online payments are verified on the server before the order is confirmed, and Razorpay's webhook confirms the order even if the customer closes the page.

**Customers and orders**
- Every order, paid online or COD, is saved to a database with the customer's details, payment status and delivery status.
- A returning customer (same mobile number or email) is matched to their existing record, with their own order history.
- No card, CVV or UPI details are stored; Razorpay handles those.

**Shipping**
- Every confirmed order is created in Shiprocket once, ready for pickup.
- Shiprocket's tracking updates save the AWB number, tracking link and delivery status.

**Notifications**
- Email and WhatsApp messages for: order confirmed, dispatched, out for delivery, delivered. Each is sent once and logged.
- WhatsApp messages go only to customers who tick the box at checkout.

**Admin**
- `/admin` (password protected): all orders and customers, searchable by name, email, mobile number or order ID, with payment, shipment and notification status.

**Stock**
- Stock status comes live from the "Timezone Outlet – Inventory" Google Sheet.
- A watch marked `Sold Out` in the sheet shows a Sold Out badge, cannot be added to the cart, and is rejected at checkout.

## Day-to-day tasks

### See orders and customers
Open `/admin` and sign in. From an order you can refresh its shipment status, re-send it to Shiprocket if that failed, or re-send a notification that failed.

### Mark a watch as sold out (no code needed)
1. Open the "Timezone Outlet – Inventory" Google Sheet.
2. Find the watch and change its **Status** cell to `Sold Out` (or back to `In Stock`).
3. The site picks it up within about a minute. Nothing to deploy.

### Change a price or add a watch
1. Edit `data/products.json` (each watch has `id`, `brand`, `model`, `name`, `mrp`, `price`, `image`).
2. Put the photo in `images/products/`.
3. A new watch also needs its own page in `watch/` and a row in the inventory sheet with the same `ID`.
4. Commit and push (see below).

### Change the hero videos
The clips live in `videos/`. Their playing order is the `PLAYLIST` list at the top of `js/hero3d.js`.

## Publishing changes (GitHub to Vercel)

The site is hosted on Vercel and connected to this repository. **Every push to the `main` branch is published automatically**, usually in under a minute.

```bash
git status                      # see what changed
git add <files>                 # choose the files to publish
git commit -m "Describe the change"
git push                        # sends it to GitHub; Vercel deploys it
```

Then check the **Deployments** tab of the project on vercel.com. When the newest entry says **Ready**, the change is live.

To preview the site on your own computer before pushing:

```bash
python3 serve.py
```

and open http://localhost:4000. The storefront works locally; checkout, payment, shipping and the admin page only work on the deployed site, because they run as Vercel functions.

## Project layout

| Path | What it is |
|---|---|
| `index.html` | Home page, hero and catalogue |
| `checkout.html` | Checkout page |
| `admin.html` | Admin dashboard |
| `watch/` | One page per watch |
| `data/products.json` | The catalogue: names, prices, images |
| `data/india-locations.json` | Indian states and cities for the checkout form |
| `images/`, `videos/` | Product photos and hero clips |
| `css/style.css`, `css/admin.css` | Styling |
| `js/hero3d.js` | 3D hero and video playlist |
| `js/catalogue.js` | Catalogue grid and filters |
| `js/product.js` | Watch detail page |
| `js/cart.js` | Cart and cart drawer |
| `js/checkout.js` | Checkout form and payment flow |
| `js/admin.js` | Admin dashboard |
| `js/stock.js` | Reads stock status from the Google Sheet |
| `api/create-order.js` | Saves the order; confirms COD or starts an online payment |
| `api/confirm-order.js` | Verifies the payment and confirms the order |
| `api/razorpay-webhook.mjs` | Razorpay's payment confirmations |
| `api/shipment-updates.js` | Shiprocket's tracking updates |
| `api/address.js` | PIN code lookup and address suggestions |
| `api/admin.js` | Data and actions for the admin page |
| `api/cron-sync.js` | Daily retry and sync job |
| `api/_lib/` | Shared code: database, orders, pricing, Razorpay, Shiprocket, email, WhatsApp |
| `vercel.json` | Vercel settings (clean URLs, daily job) |

## Settings kept in Vercel

All keys and passwords are set under **Project → Settings → Environment Variables** on Vercel. They are secrets and must never be committed to this repository. The full list, and how to get each one, is in [SETUP.md](SETUP.md). After changing any of them, redeploy for the new value to take effect.

## Current status

- Razorpay is running with **test keys**: no real money is taken yet. To accept real payments, finish Razorpay's website verification, generate live keys, replace the two Razorpay values in Vercel, and add the webhook again in live mode.
- The site is on the free `vercel.app` address. A custom domain can be added under **Settings → Domains** on Vercel.
