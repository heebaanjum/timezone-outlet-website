# Checkout upgrade: setup guide

The upgraded checkout lives on the `checkout-upgrade` branch. It must not be merged into `main` until step 1 (the database) is done, because the new checkout cannot take orders without it.

Every value below goes into **Vercel → timezone-outlet-website → Settings → Environment Variables**, ticked for **Production** (and Preview if you want to test the branch preview). Never paste these values into chat, email or the code.

## What you need to set up

| # | What | Needed for | Required? |
|---|---|---|---|
| 1 | Postgres database | Saving customers and orders | **Yes** |
| 2 | Admin password and sync secret | The `/admin` page and the daily sync | **Yes** |
| 3 | Razorpay webhook | Confirming payments even if the customer closes the page | **Yes** |
| 4 | Shiprocket webhook | AWB number, tracking link and delivery status | **Yes** |
| 5 | Gmail app password | Order emails | Recommended |
| 6 | Google Maps key | Address suggestions while typing | Optional |
| 7 | WhatsApp Business API | WhatsApp order updates | Optional |

Anything optional that is not set up is simply skipped: the checkout still works, and the admin page shows that notification as "Not sent" with the reason.

### 1. Database

1. In Vercel, open the project → **Storage** → **Create Database** → **Neon** (Postgres). The free plan is enough.
2. Connect it to the `timezone-outlet-website` project for all environments.

Vercel adds `DATABASE_URL` for you. The tables are created automatically the first time the site uses the database.

### 2. Admin password and sync secret

Add two variables:

- `ADMIN_PASSWORD`: the password for `/admin`. At least 10 characters; use a long one that you don't use anywhere else.
- `CRON_SECRET`: any long random text. Vercel uses it to run the daily sync; you never type it anywhere else.

### 3. Razorpay webhook

1. Razorpay Dashboard → **Account & Settings** → **Webhooks** → **Add New Webhook**.
2. URL: `https://timezone-outlet-website.vercel.app/api/razorpay-webhook`
3. Secret: make up a long random text.
4. Events: tick `payment.captured`, `payment.failed` and `order.paid`.
5. Add the same secret to Vercel as `RAZORPAY_WEBHOOK_SECRET`.

Test mode and live mode have separate webhook lists. Do this in test mode now, and again in live mode when you switch to live keys.

### 4. Shiprocket webhook

1. Shiprocket → **Settings** → **Additional Settings** → **Webhooks**.
2. URL: `https://timezone-outlet-website.vercel.app/api/shipment-updates`
3. Token: make up a long random text. Shiprocket sends it with every update so the site can tell the update is genuine.
4. Enable the webhook.
5. Add the same token to Vercel as `SHIPROCKET_WEBHOOK_TOKEN`.

The AWB number is still created the way it is today: when you choose a courier and ship the order in the Shiprocket panel. The site does not pick a courier for you, because that spends your Shiprocket wallet. Once the AWB exists, the site receives it through this webhook (and the daily sync as a backup).

### 5. Order emails (Gmail)

1. Sign in to Google as `timezoneoutlet6@gmail.com` → **Manage your Google Account** → **Security**.
2. Turn on **2-Step Verification** if it is off.
3. Search for **App passwords**, create one named "Timezone Outlet website", and copy the 16 letters.
4. In Vercel add `SMTP_USER` = `timezoneoutlet6@gmail.com` and `SMTP_PASS` = the 16 letters without spaces.

Gmail allows about 500 emails a day, which is plenty for now.

### 6. Address suggestions (Google Maps) — optional

1. Go to console.cloud.google.com and create a project. Google asks for a billing card; autocomplete has a free monthly allowance.
2. Enable **Places API (New)**.
3. **Credentials** → **Create credentials** → **API key**. Restrict the key to Places API (New).
4. Add it to Vercel as `GOOGLE_MAPS_API_KEY`.
5. Under **Quotas**, set a daily cap so a spike can never cost more than you expect.

The key stays on the server; customers' browsers never see it. Without this key the address box is a normal text box, and the PIN code still fills in the city and state.

### 7. WhatsApp updates — optional

This needs a Meta Business account and a phone number that is **not** currently used in the WhatsApp or WhatsApp Business app.

1. At developers.facebook.com create an app, add the **WhatsApp** product, and register the phone number.
2. Create a permanent access token (Business Settings → System Users).
3. In Vercel add `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`.
4. In WhatsApp Manager create these four templates. Category **Utility**, language **English** (`en`), with exactly these names and the same numbered placeholders:

| Template name | Body |
|---|---|
| `tz_order_confirmed` | Hi {{1}}, thank you for your order at Timezone Outlet. Your order {{2}} for {{3}} ({{4}}) is confirmed. We will message you again when it ships. |
| `tz_order_shipped` | Hi {{1}}, your Timezone Outlet order {{2}} has been dispatched. Track it here: {{3}} - thank you for shopping with us. |
| `tz_out_for_delivery` | Hi {{1}}, your Timezone Outlet order {{2}} is out for delivery today. Track it here: {{3}} - please keep your phone handy. |
| `tz_order_delivered` | Hi {{1}}, your Timezone Outlet order {{2}} has been delivered. Thank you for shopping with us. |

Meta reviews templates before they can be used, and charges a small fee per message. Messages are only sent to customers who tick the WhatsApp box at checkout.

### Shiprocket's own messages

Shiprocket can also send its own tracking messages to customers. If you turn on emails here (step 5), check Shiprocket's notification settings so customers don't get two sets of updates for the same shipment. Shiprocket's WhatsApp messages are a paid add-on in their panel and are separate from step 7.

## After the settings are in

Tell Claude the settings are saved. The branch is then merged into `main`, which publishes it, and these are checked on the live site:

1. Cash on Delivery order → appears in `/admin` and in Shiprocket.
2. Online payment with the Razorpay test card → order marked Paid.
3. Failed payment and closed payment window → order stays unpaid, nothing sent to Shiprocket.
4. Same customer ordering twice → one customer, two orders.
5. Shipping a test order in Shiprocket → AWB and tracking link appear in `/admin`.
6. Emails (and WhatsApp, if set up) arrive once each.

## Reference

### Environment variables

| Name | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection (added by Vercel) |
| `ADMIN_PASSWORD` | Password for `/admin` |
| `CRON_SECRET` | Lets Vercel run the daily sync |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Already set |
| `RAZORPAY_WEBHOOK_SECRET` | Verifies Razorpay webhooks |
| `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION` | Already set |
| `SHIPROCKET_WEBHOOK_TOKEN` | Verifies Shiprocket tracking updates |
| `SMTP_USER`, `SMTP_PASS` | Order emails. Optional extras: `SMTP_HOST`, `SMTP_PORT`, `EMAIL_FROM` |
| `GOOGLE_MAPS_API_KEY` | Address suggestions |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp updates. Optional extras: `WHATSAPP_TEMPLATE_LANG`, `WHATSAPP_API_VERSION` |

### Endpoints

| Endpoint | Purpose |
|---|---|
| `POST /api/create-order` | Validates and saves the customer and order. Confirms COD orders; returns a Razorpay order for online payment. |
| `POST /api/confirm-order` | Verifies the Razorpay payment signature, marks the order paid, starts fulfilment. |
| `POST /api/razorpay-webhook` | Razorpay's own confirmation of captured and failed payments. |
| `POST /api/shipment-updates` | Shiprocket tracking updates: AWB, courier, status. |
| `POST /api/address` | PIN code lookup and address suggestions for the checkout form. |
| `POST /api/admin` | Everything the admin page shows and does. Requires sign-in. |
| `GET /api/cron-sync` | Daily at 8:00 am IST: retries failed Shiprocket orders and notifications, refreshes shipment status. |

### Database tables

Created automatically from `api/_lib/schema.js`.

| Table | Holds |
|---|---|
| `customers` | One row per customer, matched by mobile number or email |
| `orders` | Each order: delivery details, payment method and status, Shiprocket IDs, AWB, tracking link, delivery status |
| `order_items` | The watches in each order |
| `notifications` | One row per order, channel and event, with its status. This is what prevents duplicate messages. |
| `webhook_events` | Razorpay webhook deliveries already handled |
| `admin_login_attempts` | Sign-in attempts, used to lock out repeated wrong passwords |

No card numbers, CVVs or UPI details are stored. Those never reach this site; Razorpay handles them.

### What has and hasn't been tested

Tested without real services (logic checks, and the pages in a browser against stand-in server replies): form validation, PIN → city and state, city search, address suggestions, COD and online order flows, failed and cancelled payments, double-click protection, retry reusing the same order, delivery stages only moving forward, webhook and admin access checks, and the admin page.

Not yet tested, because they need the settings above: the real database, a real Razorpay payment and webhook, real Shiprocket order creation and tracking updates, and real email and WhatsApp delivery. The Shiprocket webhook format in particular should be confirmed on the first real shipment.
