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
- Checkout collects name, email, phone and delivery address, then offers two ways to pay:
  - **Pay online** through Razorpay (cards, UPI, netbanking, wallets, EMI).
  - **Cash on Delivery**.
- Prices are recalculated on the server from `data/products.json`, so the amount charged cannot be changed from the browser.
- Online payments are verified on the server before the order is accepted.

**Shipping**
- Every confirmed order (paid or COD) is sent to Shiprocket automatically, ready for pickup from the configured pickup address.

**Stock**
- Stock status comes live from the "Timezone Outlet – Inventory" Google Sheet.
- A watch marked `Sold Out` in the sheet shows a Sold Out badge, cannot be added to the cart, and is rejected at checkout.

**Contact**
- Instagram and email links (timezoneoutlet6@gmail.com) on every page.

## Day-to-day tasks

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

and open http://localhost:4000. The storefront works locally; payment and shipping only work on the deployed site, because they run as Vercel functions.

## Project layout

| Path | What it is |
|---|---|
| `index.html` | Home page, hero and catalogue |
| `checkout.html` | Checkout page |
| `watch/` | One page per watch |
| `data/products.json` | The catalogue: names, prices, images |
| `images/`, `videos/` | Product photos and hero clips |
| `css/style.css` | All styling |
| `js/hero3d.js` | 3D hero and video playlist |
| `js/catalogue.js` | Catalogue grid and filters |
| `js/product.js` | Watch detail page |
| `js/cart.js` | Cart and cart drawer |
| `js/checkout.js` | Checkout form and payment flow |
| `js/stock.js` | Reads stock status from the Google Sheet |
| `api/create-order.js` | Creates the Razorpay order |
| `api/confirm-order.js` | Verifies payment and sends the order to Shiprocket |
| `api/_lib/` | Shared pricing, Razorpay and Shiprocket code |
| `vercel.json` | Vercel settings (clean URLs) |

## Settings kept in Vercel

These are set under **Project → Settings → Environment Variables** on Vercel. They are secrets and must never be committed to this repository.

| Name | Used for |
|---|---|
| `RAZORPAY_KEY_ID` | Razorpay key |
| `RAZORPAY_KEY_SECRET` | Razorpay secret |
| `SHIPROCKET_EMAIL` | Shiprocket API user email |
| `SHIPROCKET_PASSWORD` | Shiprocket API user password |
| `SHIPROCKET_PICKUP_LOCATION` | Name of the pickup address in Shiprocket |

After changing any of these, redeploy for the new value to take effect.

## Current status

- Razorpay is running with **test keys**: no real money is taken yet. To accept real payments, finish Razorpay's website verification, generate live keys, and replace the two Razorpay values in Vercel.
- The site is on the free `vercel.app` address. A custom domain can be added under **Settings → Domains** on Vercel.
