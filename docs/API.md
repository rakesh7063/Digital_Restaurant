# HTTP API
The base path is /api/v1. Use JSON request bodies.

| Method | Path | Authorization and response |
|---|---|---|
| GET | /health/live | Public, 200 |
| GET | /health/ready | Public, database status or 503 |
| POST | /auth/login | Staff email and password, 200 |
| POST | /auth/refresh | Current refreshToken, 200 |
| GET | /auth/me | Bearer, current account |
| GET | /auth/users/{id} | Bearer, owner or manager, same restaurant only |
| POST | /auth/logout | Bearer, 204 with no body |

Login accepts email and password. Refresh accepts only refreshToken. Both return accessToken, refreshToken, expiresIn in seconds and tokenType Bearer. Replace the previous refresh credential after each success. Send Authorization with the Bearer scheme and access token for protected requests. Account responses contain id, email, restaurantId and roles.

Errors include statusCode, message and requestId matching X-Request-ID. Expect 400 for invalid input, 401 for invalid credentials, 403 for insufficient roles or conflicting tenant context, 404 for absent or out-of-tenant staff and 429 for throttling.

Development documentation lives at /api/docs and /api/docs-json outside the version prefix.

## Restaurant, staff and menu

All paths below use /api/v1 and require a staff bearer token. The server determines the restaurant. Do not send a tenant ID.

| Method | Path | Permission | Fields |
|---|---|---|---|
| GET | /restaurant | Staff | Returns id, name, timeZone and any configured address and logoUrl |
| PATCH | /restaurant | Owner | name, IANA timeZone, address (300 characters) or logoUrl |
| GET | /staff or /staff/{id} | Owner, manager | Profiles include mobile, joinedAt and inactive accounts. Managers see operational roles only |
| GET | /staff/me | Restaurant staff | Own fullName, mobile and email |
| PATCH | /staff/me | Owner | fullName and mobile |
| POST | /staff | Owner, manager | displayName, email, mobile and role. Returns invitationSent |
| PATCH | /staff/{id} | Owner, manager | displayName, mobile, role, active |
| GET | /menu/categories or /menu/categories/{id} | Staff | id and name |
| POST | /menu/categories | Owner, manager | name |
| PATCH | /menu/categories/{id} | Owner, manager | name |
| DELETE | /menu/categories/{id} | Owner, manager | Empty categories only |
| GET | /menu/items or /menu/items/{id} | Staff | Optional categoryId on list |
| POST | /menu/items | Owner, manager | name, categoryId, price, optional description, imageUrl and available |
| PATCH | /menu/items/{id} | Owner, manager | Any nonempty subset of item fields |
| DELETE | /menu/items/{id} | Owner, manager | Removes an item |

List routes take page (default 1) and limit (default 20, max 100) and return items, page, limit and hasMore. Sort order is alphabetical with UUID as a tie breaker. Staff IDs are account UUIDs. The roster contains accounts with managed staff profiles. Existing owners do not automatically receive profiles.

The account holder chooses a password via a private email invitation. Only owners can create, assign or edit managers. Managers can manage WAITER, CASHIER and KITCHEN_STAFF only. Mobile numbers accept ten Indian digits starting with 6–9 and an optional +91 prefix. Manager audit views mask staff identities. Set active to false to deactivate a user. Email is immutable here. Password resets and deactivation revoke sessions.

Use positive price strings with up to ten integer digits and two fractional digits, such as "149.50". Prices return with exactly two fractional digits. Staff lists include unavailable items. New items default to available.

POST returns 201, GET and PATCH return 200 and DELETE returns 204. Missing or foreign IDs return 404. Duplicate records and attempts to delete a populated category return 409.

## Tables and QR check-in

All paths use /api/v1. Table operations require staff bearer authentication. Owners and managers can administer tables. Waiters may also start and close dining sessions. Cashiers may close only settled sessions with a paid bill. Closure publishes an operations update after the database confirms it.

| Method | Path | Behavior |
|---|---|---|
| GET | /tables | Paginated list for authenticated staff |
| GET | /tables/{id} | Table status and current session ID and deadline |
| POST | /tables | Create with name and capacity from 1 to 100 |
| PATCH | /tables/{id} | Change name, capacity or enabled |
| DELETE | /tables/{id} | Delete unused table, 409 if it has session history |
| GET | /tables/{id}/qr | Return url and image as PNG data URI |
| GET | /tables/{id}/qr.png | Download printable PNG |
| POST | /tables/{id}/qr/rotate | Replace code and revoke current session, then fetch new PNG. Blocked by unsettled orders |
| POST | /tables/{id}/sessions | Owner, manager or waiter opens an enabled free table for manual service. Returns sessionId, expiry and table context without a guest token. Concurrent claims return 409. |
| POST | /tables/sessions/{sessionId}/close | End one live session, returns 204 |
| GET | /dining/scan | Public confirmation page opened by QR |
| POST | /dining/preview | Public restaurant and table names, capacity and availability |
| POST | /dining/sessions | Create a dining session and return a bearer credential once |
| GET | /dining/session | Resolve current dining bearer credential |

Both public POST routes accept only `{"code":"<43-character QR fragment>"}`. The fragment follows the # in the generated URL. A malformed code returns 400. Unknown, disabled and replaced codes return 404. An occupied table returns 409 on session creation. The preview never reserves a table.

The session creation response contains token, tokenType, sessionId, restaurantId, tableId, tableName, restaurantName and expiresAt. For /dining/session send the dining token in the Authorization Bearer header instead of the staff JWT. Invalid, closed or expired credentials return 401. The lookup omits the token. Session IDs alone confer no access.

## Customer menu and cart

| Method | Path under /api/v1 | Request |
|---|---|---|
| POST | /dining/menu | Public JSON body containing the current QR code field, as for preview. Returns optional public restaurant address and logoUrl. |
| GET | /dining/cart | Dining bearer |
| PUT | /dining/cart/items/{id} | Dining bearer and JSON body such as `{"quantity":2}` |
| DELETE | /dining/cart/items/{id} | Dining bearer |
| DELETE | /dining/cart | Dining bearer |

Menu returns restaurantName, tableName, available (table availability) and nonempty categories with items. Sold-out dishes have available set to false. Browsing does not occupy the table.

Cart operations return 200 with items, count and subtotal. The path id is the menu item UUID. PUT replaces quantity with an integer from 1 through 99. DELETE removes a line or clears all lines. Count includes all selected units. Sold-out lines contribute zero and remain removable. The API returns decimal strings for unitPrice, lineTotal and subtotal. Totals exclude taxes and payments.

Invalid input returns 400. Missing or expired dining credentials return 401. Unknown or foreign dishes return 404 on PUT and unavailable items return 409. The client cannot supply tenant, session or price fields in the request body.

## Ordering and service
All endpoints below use /api/v1. Operational staff actions also allow owners and managers. Unknown and out-of-scope IDs return 404. Invalid transitions and stale quotes return 409.

| Method and route | Access | Behavior |
|---|---|---|
| POST /dining/orders | Dining | Submit requestId (new UUID) and quote from a nonempty cart. Optional notes are trimmed and must contain 1?300 characters when supplied. Repeat the same requestId, quote and normalized notes on retry. Changing or omitting a previously supplied note returns 409. |
| GET /dining/orders, /dining/orders/{id} | Dining | Current session orders only |
| POST /orders | Waiter | Create a manual order for an active session using the payload below |
| GET /orders, /orders/{id} | Waiter, cashier | Active orders or one tenant order |
| POST /orders/{id}/confirm or /reject | Waiter | Confirm a pending order into a ticket or decline it. Rejection accepts reason of 1–200 trimmed characters, required by React and optional for existing clients. |
| GET /kitchen/tickets | Kitchen staff | Confirmed, preparing and ready tickets |
| POST /kitchen/tickets/{id}/start or /ready | Kitchen staff | Begin cooking or mark ready |
| POST /orders/{id}/serve | Waiter | Mark a ready order served |
| GET, POST /dining/requests | Dining | List open requests or send kind WAITER, WATER or BILL |
| POST /requests/{id}/acknowledge | Waiter | Set acknowledgedAt once. Returns 409 on an already acknowledged or resolved request. |
| GET /requests, POST /requests/{id}/resolve | Waiter, cashier | Handle open service requests |
| GET /notifications | Authenticated staff | Latest 30 tenant activity records, newest first. Each includes id, kind, resourceId, createdAt and the current tableName from the session. |
| POST /bills | Cashier | Issue the session bill with sessionId |
| GET /bills, /bills/{id} | Waiter, cashier | Unpaid bills or one receipt |
| GET /bills/session/{sessionId} | Cashier, manager, owner | Array with the session bill and optional payment reference, empty if absent or outside tenant |
| GET or PATCH /restaurant/billing | Owner | Read or set taxBps and discountBps |
| GET /dining/bills | Dining | Current session bill and payment status |
| POST /payments | Cashier | Record billId, method CASH, CARD or UPI and amount as a two-place decimal string. Optional reference up to 64 characters. Exact full settlement closes the table session atomically. Subsequent payment attempts return 409 |
| GET /payments | Cashier | Paginated payment history |
| GET /reports/dishes | Owner, manager | Same date bounds and local flag as sales. Returns zone, orders by placement time newest first with status and item prices, and next. Pass next as after until null. Up to 250 orders per page. Default filters by placement date including rejected orders. With paid=1, filter by payment date and return only paid bill lines at their billed prices. Each paid line includes paidAt. The dashboard defaults to paid=1. |
| GET /reports/sales | Owner, manager | Inclusive from and to dates in YYYY-MM-DD, up to 366 days. UTC by default, local=1 uses the restaurant time zone. Top dishes group paid bill items by their recorded name (including selected size and extras) and exact unitPrice. Each row has priceVaries=false. |
| GET /reports/audit | Owner, manager | Latest 100 tenant activity records |
| POST /auth/forgot-password | Public, rate limited | Email. Returns 202 for known and unknown addresses, 503 if password email is disabled |
| POST /auth/reset-password | Public, rate limited | Single-use token and new password (12-256 characters). Returns 204 and revokes existing sessions |
| GET, POST /admin/restaurants | SUPER_ADMIN only | Paginated directory or atomic restaurant and owner creation with name, address, ownerName, mobile, email, optional slug and optional HTTPS logoUrl. The response includes invitationSent |
| GET /admin/restaurants/summary | SUPER_ADMIN only | Total, active, suspended, in-trial, subscribed and expired counts with Asia/Kolkata asOf date |
| GET /admin/restaurants/{id} | SUPER_ADMIN only | Management fields, owner name, mobile, email and activation, last 20 platform audit events for the acting platform |
| PATCH /admin/restaurants/{id} | SUPER_ADMIN only | version, enabled, plan, subscription and conditional trialEnd |

Platform management excludes workspaces containing a SUPER_ADMIN account. Slugs are unique lowercase letters or digits separated by single hyphens, up to 63 characters. Existing rows use their UUID. Omitting slug generates a UUID for older clients. Duplicate owner email or slug returns 409 without provisioning a partial tenant.

Send adminVersion as version on updates. Stale versions return 409. Plan is a name of up to 60 characters. Subscription values are NONE, TRIAL, ACTIVE, EXPIRED and CANCELLED. Only TRIAL requires and accepts trialEnd in YYYY-MM-DD. It remains in trial through that India calendar date. Past trial dates count as expired. Subscription counts include suspended restaurants. There is no automatic charge or access change. Suspending a restaurant revokes staff credentials, disconnects live updates and blocks QR, staff and guest access. Reactivation requires a new staff login. Unexpired guest sessions can resume. Orders and financial records remain intact.

Sales responses include timeZone, averageBill, daily totals for payment dates, method totals and the ten most popular dishes by paid quantity. The history array contains the latest 100 orders created within the requested period. Order counts include rejected orders. Item totals are before discounts and tax. Recorded sales and average paid bill use actual payments. Outstanding bills are current regardless of date range. The audit endpoint is independent of the selected dates.

Logo and dish images accept HTTPS URLs up to 2048 characters. Pass an empty string to clear a URL. Clients load these images directly. Use a trusted public image host without credentials or private data in the URL.

Billing rates are integers from 0 to 10000 basis points (500 means 5%). PATCH requires both fields. Both default to zero. Issuing a bill snapshots subtotal, discount, tax and total. Discount applies first, then tax on the remaining amount. The server rounds each adjustment half up to two decimal places. Rate changes do not alter issued bills. Each session has at most one bill and each bill at most one payment. A duplicate payment returns 409. Reconcile using the session lookup before retrying. Payment references start with a letter or digit and may include spaces, dots, underscores, slashes and hyphens. The guest and waiter bill endpoints omit references.

Manual order input requires sessionId and requestId UUIDs, an items array of 1–50 unique dishes and optional trimmed notes up to 300 characters. Each item contains menuItemId, integer quantity from 1 to 99 and expectedPrice as a two-place decimal string. The server locks the session and dishes, verifies availability and prices and calculates totals. It returns 409 for changed prices, expired or closed sessions and issued bills. Retrying the same requestId and payload within a session replays the order. Reusing the ID with different lines or notes returns 409. Manual orders enter PENDING without consuming the guest cart. Orders include manual, notes and rejectionReason. Kitchen tickets include notes, createdAt and nullable startedAt and readyAt timestamps in ISO 8601 UTC. Starting preparation sets startedAt. Marking ready preserves startedAt and sets readyAt. Served tickets leave the board. Open request lists include acknowledgedAt.

Connect Socket.IO to the /updates namespace using auth.staffToken or auth.diningToken. The server assigns the room. The changed event carries no private data. Refresh the authorized REST view on receipt. The React floor polls every six seconds when disconnected and reconciles every fifteen seconds while connected. The original clients poll every ten seconds.

## Restaurant demo readiness

- POST /api/v1/public/demo-requests is anonymous and limited to 10 requests per minute per client address. Send requestId (UUID), name, restaurantName, city (each 1-100 characters), contact (phone with 7-15 digits or email), optional message (up to 400 characters) and consent set to true. The response is HTTP 201 with id equal to requestId after persistence. Replay unchanged inputs to recover a lost response. Changing the same ID's details returns 409. There is no public enquiry read endpoint. Enquiries belong to the platform before a tenant exists.
- Demo notification uses the server settings SMTP_URL, SMTP_FROM and DEMO_NOTIFY_TO together. A database-backed worker polls every 30 seconds and also runs after commit. Failures retry with exponential backoff from two minutes up to one hour. A crash after SMTP acceptance and before recording notifiedAt can duplicate a notification. Deduplicate by reference. A receipt confirms storage only.
- Menu create, patch, owner list, and guest catalog support dietary values UNKNOWN, VEGETARIAN and NON_VEGETARIAN. Omission on create defaults to UNKNOWN. A partial edit preserves the previous value unless explicitly changed.
- Platform creation accepts a unique 1-63 character lowercase alphanumeric slug with single interior hyphens. Existing API clients omitting it receive a generated UUID slug. Invalid or reserved values return 400. Conflicts return 409. Reserved names include admin, api, app, assets, auth, billing, book-demo, dashboard, demo, dining, docs, guest, health, kitchen, login, logout, menu, notifications, orders, owner, platform, privacy, public, r, register, reports, root, settings, signup, socket, staff, support, tables, terms, www.
- POST dining/preview, dining/menu and dining/sessions accept optional slug alongside code. Mismatches return 404. Existing fragment-only links continue to work. Avoid logging link paths with tokens or request bodies.

## Guest dish sizes and extras

Apply 20261216120000_dish_options before deploying the updated API. Rebuild the Prisma client. The cart and order line keys now include the normalized selection. Pause writes during the upgrade because older API builds require the previous unique indexes. Existing rows use an empty variant.

Menu create and edit accept sizes (up to 5) and extras (up to 8). Each option has a unique trimmed name within its group, up to 30 characters, and a nonnegative decimal price string. Price is an addition per unit. The first size uses the base price with zero surcharge. An empty list clears the group. Omitting a group on PATCH preserves it.

~~~json
{
  "sizes": [{"name":"Small","price":"0"},{"name":"Medium","price":"50"},{"name":"Large","price":"100"}],
  "extras": [{"name":"Extra cheese","price":"30"},{"name":"Onion","price":"15"}]
}
~~~

PUT /api/v1/dining/cart/items/{menuItemId} replaces the quantity of one combination. Send only quantity, size and extras. Example body follows.

~~~json
{"quantity":2,"size":"Large","extras":["Onion","Extra cheese"]}
~~~

Omitted size selects the first size when present. Omitted extras select none. Extra order is irrelevant. The API calculates prices from the current tenant menu. The cart returns a lineId for DELETE /api/v1/dining/cart/lines/{lineId}. The original item deletion route removes all combinations for that dish. Cart quote changes require review. Removed options block checkout until the stale line is removed. Order lines retain the selected names and unit price for kitchen and billing. Staff manual entry uses the base selection.

## Dining updates (migration 20261217090000_water_india)

- Owner PATCH /restaurant/billing accepts optional waterPrice as a nonnegative INR string with up to two decimal places alongside taxBps and discountBps. The default is 0.00. GET /restaurant/billing and POST /dining/menu expose the configured price.
- POST /dining/requests with kind WATER should send expectedPrice from the menu. Missing price is accepted only for complimentary water. A stale price returns 409. The stored request keeps its original price after owner edits. Acknowledgement does not charge the guest.
- POST /requests/{id}/resolve confirms delivery. For paid water it atomically records one served order and marks the table unsettled. POST /requests/{id}/cancel-water resolves an undelivered request without charging. These operations use the same tenant and role checks. Concurrent duplicate resolution returns 409. Deliver or cancel paid water before issuing a bill. Previously placed requests remain complimentary.
- PUT /dining/cart/items/{id} accepts replaceLineId and the current cart quote to edit an existing variant. Pass its full quantity and all selected extras. The server checks the cart quote and recalculates prices. Matching variants merge up to 99 units. Already submitted orders retain their original prices and options.
- GET /dining/orders contains the visit history. The displayed running subtotal excludes rejected orders, discounts and tax. The issued bill covers all served orders for that session, including charged water.
- Restaurant settings migrate to Asia/Kolkata, including existing rows. The application displays local times and requests local=1 for sales summaries. Raw timestamps remain absolute instants and the unqualified legacy sales endpoint retains its UTC contract. The owner can edit address and time zone in Settings.

## Verified feedback and public catalog

Paths use the existing `/api/v1` prefix. No new service is required. The guest client keeps the separate feedback credential in session storage. Never log credentials or embed them in QR codes, query strings or downloadable receipts.

| Method and path | Access and contract |
| --- | --- |
| POST /dining/sessions | A valid table QR now also returns `feedbackToken`, a signed JWT for audience `paid-feedback` bound to the tenant and table session. New proofs have a seven-day hard expiry from check-in for late settlement. All receipt and rating calls also require a payment less than 24 hours old. |
| GET /public/menu/:slug | Public read-only catalog for an enabled restaurant. Returns branding and categories. No seat, token, payment, bill or order details. No POST handler. A slug cannot replace a table code or dining credential. |
| POST /feedback/receipt | JSON body `{token}`. Returns the matching itemized bill, payment method without reference, restaurant branding and address, optional Google URL, submitted overall stars or null and remaining eligible dishes. Does not reactivate the table. |
| POST /feedback/rating | `{token, stars, comment?}` with an integer from 1 through 5. Optional private comment up to 500 characters. Blank comments are stored as null. Unique per verified payment. |
| POST /feedback/dish | `{token, menuItemId, stars}` after the overall score. Unique per bill and menu item across sizes, order rounds and extras. Only served purchased items with a menu ID qualify. |
| GET /feedback/dashboard | Restaurant owner only. Returns score distribution, low and neutral reviews, positive ratings with comments, private comments, per-dish metrics, configuration and a public URL plus PNG data URI derived from APP_BASE_URL. |
| PATCH /feedback/complaints/:billId | Owner only. Send `{status}` for each transition from OPEN to ACKNOWLEDGED to INVESTIGATING to RESOLVED. A missing, stale or cross-tenant transition returns 409. |
| PATCH /feedback/settings | Owner only. Send `{minRatings, googleReviewUrl, verified:true}` with minimum 1–10000. Empty URL disables Google links. Supported HTTPS destinations are `g.page/r/<code>/review` and `search.google.com/local/writereview?placeid=<id>`. Verification combines server format checks and owner confirmation. Google account ownership is not checked externally. |

Feedback POSTs require a valid token and a payment within 24 hours for the same tenant and session. Invalid credentials return 401, unavailable or unpaid bills 404, invalid inputs and ineligible dishes 400, duplicate ratings 409. The payment foreign key and tenant-scoped primary keys enforce uniqueness. Writes and audit events commit together. Scores 1–2 open a complaint and publish a payload-free `complaint` event to revalidated owner sockets in `/updates` after commit. Score 3 flags REVIEW and 4–5 record POSITIVE. Owners can reload complaints after a disconnect.

Both catalogs expose `rating` (null if unrated), `ratingCount`, `topRated` and `bestSeller`. Averages include all verified dish scores. Top Rated requires a mean of 4 or higher and the configured count. Best sellers use the top three menu IDs by served quantity linked to payments in the last 30 × 24 hours, with menu ID breaking ties. Only the owner analytics response adds unit counts.

## Menu workbooks

All paths below use the `/api/v1` prefix, a bearer token and a verified restaurant owner. The authenticated tenant determines the scope. A workbook never supplies a tenant ID.

| Method | Path | Request and result |
| --- | --- | --- |
| GET | `/menu/excel/template` | XLSX attachment with Menu and Instructions sheets, sample dishes and validation lists. |
| POST | `/menu/excel/export` | JSON `{"categoryIds":[],"batch":0}`. Empty selects all categories. Optional zero-based batch selects up to 500 dishes. Returns XLSX. |
| POST | `/menu/excel/preview` | Multipart `file`. Returns `rows` with Excel line number, item fields, status (new, update, invalid or unchanged) and errors, plus `missing` category names and `token`. Invalid or unchanged-only previews have a null token. No database writes. |
| POST | `/menu/excel/confirm` | Multipart original `file`, signed `token`, `confirmed=true` and `createCategories=true` or `false`. Returns counts for `created`, `updated`, `unchanged` and `categories`. |

Use one Menu or Sample Menu sheet. Row 1 accepts the ten template headings in any order, ignoring case and extra spaces. Price (INR) and Preparation Time (min) are accepted aliases. Keep data in rows 2–501 and no additional worksheets beyond the optional Instructions sheet. The upload limit is 2 MiB, 64 archive entries and 12 MiB expanded. Use plain cell values. Macros, cell formulas, encrypted files and embedded files are unsupported. Workbook exports store strings as text even when they begin with a formula character.

| Column | Value |
| --- | --- |
| Item code | Required. 1–64 ASCII letters, digits, dots, underscores or hyphens. Start with a letter or digit. Codes normalize to uppercase and are unique within the restaurant. |
| Category / Dish name | Both required, 1–100 characters each. Matching ignores case and surrounding spaces. Duplicate dish names within a category and ambiguous categories fail validation. |
| Description | Optional, up to 500 characters. |
| Price | Required INR amount from 0.01 to 9999999999.99, at most two fractional digits. |
| Dietary | VEGETARIAN, NON_VEGETARIAN or UNKNOWN. |
| Available | YES or NO. |
| Image URL | Optional HTTPS URL, maximum 2048 characters. |
| Preparation minutes | Optional integer from 0 to 1440. |
| Display order | Optional integer from 0 to 999999. Blank means 0. |

The 15-minute token binds the owner, restaurant, workbook digest and menu revision. Confirmation repeats parsing and validation, locks the restaurant and existing menu records, and writes the full change set in one transaction. Omitted items are retained. The import records MENU_IMPORTED with the unique preview ID, MENU_CATEGORY_IMPORTED for new categories and MENU_ITEM_IMPORTED or MENU_ITEM_UPDATED with each affected dish ID. Replays and stale snapshots return 409. Invalid file or missing approval returns 400, access or token mismatch returns 403, and oversized uploads return 413. Re-export before retrying a stale change.

## AI menu tools

The POST routes under /api/v1 require a restaurant owner JWT. The owner scanner tries browser OCR on each page. Low-confidence, incomplete or failed pages are resized and submitted together to /menu/ai/scan. Successful local pages are excluded. The combined results go through the usual preview and confirmation.

| Route | Request and response |
| --- | --- |
| POST /menu/ai/scan | Multipart photos, 1–3 JPEG/PNG/WebP images, 2,500,000 bytes combined and 24 MP per decoded input. Returns dishes tagged with one-based sourcePage in upload order and incompletePages. The browser maps these numbers back to original selections and keeps unmatched local rows. |
| POST /menu/ai/workbook | Multipart rows containing JSON {"dishes":[{"category":"Drinks","name":"Tea","description":"","price":"25","dietary":"UNKNOWN"}]}. Returns XLSX with fresh codes. Send the same bytes to Excel preview and confirmation. Maximum 500 dishes. Optional sizes contain 2–5 unique name and absolute price pairs. The first price must equal the base and be lowest. Invalid prices are rejected before generating a file. |
| POST /menu/photos/cleanup | Owner only. Removes at most 50 unused generated photos older than seven days for this restaurant. Returns removed count. |
| POST /menu/ai/image | Disabled by default (503). Previously accepted JSON {"name":"Tea","description":"Masala chai"}. Returns imageUrl and data URI preview. Attach imageUrl using normal dish create or edit. |
| GET /menu/photos/:id | Public WebP only when linked to a menu item in the image’s enabled restaurant. |

20 scans and 20 generations per restaurant per rolling hour. Provider attempts including failures are audited. Throttling returns 429, missing key 503, provider access or credit restrictions 424 and other provider errors 502. No automatic paid retries.

The scan provider must return pages with sourcePage, complete and dishes. Unidentified responses fail closed. Repeated, absent or partial pages require review. If no page is usable the API returns 502 and local results remain editable. HTTP 429 also applies to either rolling spending budget. See README for reservation amounts.
