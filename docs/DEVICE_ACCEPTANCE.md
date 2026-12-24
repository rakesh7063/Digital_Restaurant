# Restaurant demonstration acceptance sheet

**MANUAL VERIFICATION REQUIRED** for every unchecked item. Use an authorized HTTPS staging tenant with fictional data. Record date, build, restaurant, devices, OS/browser versions, printer model, tester and evidence per row. Mark PASSED or FAILED after execution. Redact QR tokens, credentials and contact details. Stop on wrong-table access, duplicate orders, missing payments or incorrect dietary labels.

## Before service

- [ ] Open the owner workspace. Record today's revenue and paid-bill count, restaurant timezone, table availability and opening time. Create one confirmed vegetarian dish, one non-vegetarian dish and one unclassified dish. Verify green circle, red triangle and neutral text against the kitchen's recipe list.
- [ ] Under Tables & QR confirm the HTTPS host. Print one code for each of two different tables. Use the printed copies throughout. Check internet access on guest Wi-Fi and cellular data.
- [ ] Use separate browser profiles for waiter, kitchen, cashier and owner. Check sign-in, role-specific navigation and accurate system clocks.

## Phones and orders

- [ ] Android camera and Chrome on Wi-Fi. Scan the first code, verify certificate, restaurant, table, no registration prompt and no token in the resulting address. Check menu, categories, photos and labels. Repeat on cellular.
- [ ] iPhone camera and Safari. Scan the second code. Repeat the identity and privacy checks. Verify portrait, landscape, keyboard and cart controls. Confirm each phone cannot open the other table's order.
- [ ] On each phone add two quantities, change quantity, write a kitchen note and compare server subtotal. Tap submit twice and refresh. Confirm one request reference, have staff verify and accept it in person, then confirm one order number and the original note. Record time to usable menu.
- [ ] Test sold-out and price changes before placing another order. Confirm a clear review prompt. Use an expired or closed session and check the rescan prompt.

## Live service and payment

- [ ] On the waiter device choose Enable sound. Check OS output, media volume, site sound permissions and focus mode. Verify the preview. Test new order, waiter call, water and bill request. Check table, badge, distinct sounds and acknowledgement. Verify mute and no replay of history after reload.
- [ ] On the kitchen device open the board in the foreground, enable sound with a user tap and test preview. Allow sound in browser settings if prompted. Confirm waiter acceptance produces one audible kitchen alert and one ticket with correct table, quantities and notes. Check that unrelated waiter calls stay silent.
- [ ] Start preparation and mark ready. Verify timers and guest status. Disconnect and reconnect Wi-Fi. Check polling recovery, no duplicate tickets and ready notification on the waiter device. Serve the food and verify the guest timeline.
- [ ] Check background and locked-screen behavior separately. Keep the display awake and app in foreground if the device suspends audio. Record any missed alert.
- [ ] Request the bill from the phone. On the cashier device compare items, tax, discount and total. Record a sample cash payment on one table and a simulated external UPI reference on the other. Verify duplicate prevention and paid status. Do not move real funds.
- [ ] Use the physical printer and intended paper width. Check legibility, restaurant name, line wrapping, quantities, rupee amounts, totals, payment method, sample marking and reprint. Cancel a print once and confirm no second payment.
- [ ] Verify both tables become available automatically and old ordering access ends. Scan again for a fresh visit. Check owner sales, payment history, counts, average and popular items against starting values. Check the second tenant remains unchanged.

## Enquiries and sign-off

- [ ] Submit invalid contact details and omit consent. Confirm no success or notification. Then submit an authorized test enquiry. Match the reference on screen to one stored record and the received email. Check spam, sender, recipient, message integrity and receipt time. Do not count SMTP acceptance alone as inbox delivery.
- [ ] Review the backup timestamp, TLS renewal and recovery contact. Record unresolved issues and owner approval before using the system with actual customers.

## Pilot release record

**MANUAL VERIFICATION REQUIRED** for every row. Record the restaurant, commit, tester, date, device and browser version. Use sample identities and redact links, tokens and guest data from evidence.

| Device or workflow | Required observation | Result and evidence |
|---|---|---|
| Android Chrome and iPhone Safari | Scan printed codes separately, place orders and check portrait, landscape and keyboard layout | Pending |
| Waiter phone | Receive the correct table alert, acknowledge requests, confirm order and mark served | Pending |
| Kitchen tablet or desktop | Grant sound after a gesture, verify audible new orders, muted fallback, preparing and ready states | Pending |
| Network interruption | Toggle Wi-Fi during an order, reconnect and confirm exactly one order, ticket and bill | Pending |
| Cashier and thermal printer | Record manual payment once, print at actual paper width and check totals and clipping | Pending |
| Owner and platform | Reconcile the sale, verify separate tenant access and test suspension on a test tenant | Pending |
| External inbox | Confirm demo enquiry, invitation and password reset arrive. Redeem once and verify old sessions end | Pending |

Record outstanding failures, responsible person, retest date and restaurant manager sign-off before live use.

## Verified ratings and public QR — MANUAL VERIFICATION REQUIRED

Record restaurant, device, browser, date and observed results. Use a test restaurant and avoid publishing real Google reviews.

- [ ] Download the public QR PNG, print it and scan on Android and iPhone over mobile data. Check the HTTPS hostname, brand, address, prices, photos, dietary labels, category search and both ranking filters.
- [ ] Confirm no table opens, no cart, service or billing actions appear, and the public menu works without staff sign-in. Scan the actual table QR separately and complete a purchase.
- [ ] Before payment check that no rating is offered. After payment compare the amount and check all five stars, Skip and Submit Rating. Confirm automatic closure, reload in the original tab and rate a purchased dish. Verify repeat submissions are blocked.
- [ ] Use separate paid visits to test Skip and each score. For every visit check the same optional Google destination appears once on the farewell screen. Confirm no Google link on the rating form or in the PDF. Confirm the correct business profile opens without automatic submission.
- [ ] With the owner signed in on a second device, submit a low score. Verify the live complaint alert, acknowledge, investigate, resolve and reload. Confirm a different restaurant receives nothing. Check neutral and positive scores in the distribution.
- [ ] Check actual paid quantities and ratings against the dashboard. Verify the configured Top Rated threshold. Disconnect and reconnect the owner device and confirm saved complaints remain visible.

## Mobile menu and guest receipts — MANUAL VERIFICATION REQUIRED

- [ ] On a narrow Android and iPhone, check that Best Sellers and Top Rated stay readable, categories scroll horizontally, and the search and order controls remain usable.
- [ ] Confirm the open bill has no guest PDF or print controls. After automatic release download the PDF on a trusted HTTPS origin. Confirm only the cashier can use the built-in print action. Compare dish options, price, quantity, totals and payment method with the cashier receipt. Test multiple pages and local-language names.
- [ ] Seat another party and confirm only the original guest tab can reload its paid receipt. After 24 hours check that download and ratings are denied. Check that the optional Google link remains available during the feedback window.
- [ ] Verify each restaurant’s public menu link and Google listing from a guest phone. Test an actual printer separately from browser preview.

- [ ] Check private owner and staff onboarding with authorized inboxes. Confirm the invite opens once, managers cannot assign Manager, mobile numbers stay off public pages and receipts, and deactivation disconnects a signed-in staff device.

### Secure mobile preview

Use a trusted HTTPS origin for the entire visit. An HTTP LAN address can trigger insecure download warnings. The PDF remains available on loopback in supported desktop browsers. Switching origins cannot move an existing receipt token.

For local testing, use an existing certificate trusted by the phone whose subject alternative names include the chosen hostname or LAN IP. Keep the certificate and private key outside this repository. From the frontend directory on a trusted network, substitute the actual paths and IP below. Use a separate port so the existing HTTP preview stays available.

```powershell
$env:LOCAL_PREVIEW_CERT = 'C:\certs\restaurant.pem'
$env:LOCAL_PREVIEW_KEY = 'C:\certs\restaurant-key.pem'
npm.cmd run build
npm.cmd exec -- vite preview --host 192.168.29.114 --port 4174 --strictPort
```

- [ ] Verify the phone trusts the HTTPS address without bypassing certificate warnings. For a fresh QR test use a QR targeting that HTTPS origin and preserve the table path and fragment. Never send private keys or guest credentials.
- [ ] Verify a private note is visible to the correct owner only. Check the star, dish and farewell transitions, including reduced motion and Skip.
- [ ] Check Android and iPhone PDF downloads, no guest print action, no Google link in the document and an unchanged cashier print flow.

- [ ] On Android and iPhone, try Share on Google with copying unchecked and checked. Verify the exact note is available to paste only after opting in. Deny clipboard permission and check manual selection and the option to continue. Check the correct business opens and exit without posting a test review.

## First order verification — physical checks pending
- [ ] Scan the same printed code on two independent devices. Build and submit two carts. Refresh both. Verify two distinct references, an available table, no service access and no kitchen ticket.
- [ ] Match the seated guest’s screen on Floor. Approve only that request. Check one occupied session and one kitchen ticket. Reject the remote request. Check its phone cannot see the order.
- [ ] Rescan on the second device. Verify no access until staff approve the new join request. Check shared orders, later orders, service, settlement, release and the paid receipt and rating.
- [ ] Change owner expiry, let a request expire and retry. Check history, audio after a staff gesture and fallback updates during a socket interruption. Repeat on Android and iPhone.
