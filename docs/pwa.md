# Installable app (PWA)

- **Manifest:** `public/manifest.webmanifest`: name, standalone display, navy theme, 192/512 PNG icons, a maskable icon and an SVG icon (`public/icons/`), and shortcuts (Boards, My Assignments, Weekly Report). Linked from `src/app/layout.tsx` along with the Apple touch icon and `appleWebApp` metadata.
- **Service worker:** `public/sw.js`, registered in production by `src/components/RegisterSW.tsx`.
  - **Privacy first:** pages and API responses contain personal data, so they are **never cached**. Only immutable build assets (`/_next/static/`), icons and the `/offline` page are cached.
  - Navigations are network-only; with no connection the user sees `/offline`.
  - `netlify.toml` sends `Cache-Control: no-cache` for `/sw.js` so updates reach phones. Bump `VERSION` in `sw.js` when its logic changes.
- **Install:** Android/Chrome shows "Install app" (or menu → Add to Home screen). iPhone: Safari → Share → Add to Home Screen.
- **Not included (by design):** offline editing and background sync. Data must reach the server for approvals and RLS. Web push notifications are a possible later phase (email + in-app cover reminders now).
