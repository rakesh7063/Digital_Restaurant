# Customer menu
The NestJS application serves dining/index.html, menu.css and menu.js from the existing QR scan route. The files use browser APIs and require no separate build or web server. Restart Nest after editing assets because the server reads them at startup.

Follow docs/DEMO_GUIDE.md from the repository root to obtain a valid QR link. Opening index.html as a local file cannot supply a restaurant context. The demo displays INR. Only the API computes monetary values.
