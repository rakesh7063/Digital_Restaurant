# Browser clients
Nest serves both interfaces from the same origin. No separate frontend server, npm install or build step is required. Restart the app after local asset changes.

- Open /staff or / for the staff workspace. The navigation follows the authenticated user's roles. ui.js handles session rotation, API calls and shared controls. operations.js implements service, kitchen, billing and reports. manage.js handles menus, people, settings, QR codes and platform administration.
- Use the QR link from Tables to open the diner interface. It reads the QR fragment, renders the catalog and enables ordering after check-in. Both interfaces use Socket.IO with REST polling as a fallback.
- UI money values are INR decimal strings from the server. Manual payment confirmation does not charge a card. Use separate browser profiles or independent tabs when demonstrating different staff accounts.

See [demo instructions](../docs/DEMO_GUIDE.md).
