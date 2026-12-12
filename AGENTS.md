<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Learned User Preferences

- Always respond in Indonesian.
- Favicon and app icons should be derived from the app's own lucide pen-line logo (accent #2dd4bf) rather than imported zip assets; do not keep one-off icon generator scripts such as scripts/generate-icons.mjs.
- Prefer a professional Windows desktop experience: installer via Inno Setup, and a system tray icon where left-click opens the web UI and right-click offers "Open A1 Plotter" and "Exit" (stops the server and removes the icon).

## Learned Workspace Facts

- CI runs `npx tsc --noEmit` and `npm run lint` before build, so code must not rely on Next-generated global types (e.g. `LayoutProps`); use explicit types.
- The GitHub Pages web build (.github/workflows/deploy-web.yml) uses NEXT_PUBLIC_BASE_PATH-prefixed asset URLs and deletes src/app/api before building.
- The desktop release is a Windows installer built with Inno Setup via .github/workflows/release.yml; installer/ holds a1-plotter.iss, launch.vbs, stop.vbs and tray.ps1.
- The local desktop server listens on http://127.0.0.1:3467.
