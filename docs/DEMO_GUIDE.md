# Restaurant demonstration

## Prepare a fictional restaurant
Start the development stack from the repository root. Use the existing .env, or run `node infrastructure/init-env.cjs` once for a fresh checkout.

```sh
docker compose up -d --build --wait
docker compose exec -T api node dist/database/demo.js
```

The second command creates a new isolated Birch Café with four tables, three menu categories and unique owner, manager, waiter, kitchen and cashier credentials. Each run creates another restaurant. Save the output privately. Never paste credentials into a ticket or commit them. Use the printed menu URL or open Tables as the owner to display and download a QR code.

For an optional platform administrator in development, run `docker compose exec -T api node dist/database/demo.js --platform`. Use this login only to demonstrate listing restaurants and provisioning a new restaurant with an owner. Existing owner accounts cannot create platform administrators.

## Walk through a sale
1. Sign in at [Staff](http://localhost:8080/staff). An owner can demonstrate every operational screen. For a multi-device demo, use separate browser sessions for each staff role.
2. Under Tables, open Garden 1 and choose **QR code → Open menu**. Browsing doesn't occupy the table. Start dining, add two Masala Dosas, review the 251.00 INR cart and place the order. Show the reference to the waiter. The table is still available and the kitchen has no ticket.
3. On Floor, match the reference at the table, check Guest present and select Accept Order. Show the occupied table and one ticket. Try **Call waiter** and resolve it. Declining a pending order instead keeps it out of the bill.
4. On Kitchen, select **Start cooking**, then **Mark ready**. The guest sees the status and the waiter sees a ready order. Select **Mark served** on Floor.
5. The diner can request the bill. On Counter, issue a bill for the table. All non-declined orders must be served. Issuing stops further ordering for that session.
6. Record a simulated full cash, UPI or card payment. This records money received elsewhere. No external payment is initiated. View or print the receipt. Check the paid status on the guest screen.
7. Check Reports for sales, orders, dishes and activity. Confirm full payment has already released the table. In the React app, refresh the original guest tab to download the receipt and rate the visit. A new guest starts with an empty cart.
8. To demonstrate management, try changing availability in Menu, creating a staff account in Team and editing the restaurant in Settings.

## Phone and network
localhost links work on the host computer. For phones configure APP_BASE_URL to a trusted origin reachable from the phone, run `docker compose up -d --wait api` and fetch the QR image again. Use HTTPS for real diners. Forward /socket.io/ including WebSocket upgrades at the reverse proxy. A polling indicator means the staff dashboard is using REST.

A dining token lasts 60 minutes in one browser tab. Do not close that tab during the demo. If it expires while orders remain, staff can finish and bill the table. A copied printed QR can start a session when the table is free. Replace compromised codes through Tables.

## Screenshots from the browser test
[Sign in](sign-in.png) · [Dining room](floor.png) · [Order tracking](customer-order.png) · [Counter](counter.png)

## Demonstrate pizza customization

1. In the owner workspace open Menu, add or edit a pizza, set the base price and select Use pizza options under Sizes & extras. The preset appears when both lists are empty. Review the editable example surcharges and save. Keep all extras compatible with the dietary label. Leave the image URL empty to see the animated pizza illustration. A configured dish photo takes priority.
2. Scan a table QR on a separate guest device and choose Start dining. Add a small pizza, then a large pizza with Extra cheese and Onion. With a 199.00 base and the preset surcharges, the large costs 344.00 and the two together cost 543.00 before tax and discounts.
3. Check both lines in the cart, change one quantity, submit and confirm with the waiter. Watch the guest status change at kitchen start, ready and waiter service. Confirm the ticket and receipt show the correct options. Check reduced-motion mode on the guest device.
