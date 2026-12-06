# Elemental Pay

Elemental Pay's public website introduces a web till for independent merchants. The landing page uses Zkool Till’s charcoal and mint palette, layered brand mark and monospace typography. The interactive landing preview uses the demo catalog and keeps its sample ticket separate from the cashier’s draft. The working POS prototype lives under `/demo` in the same [web package](packages/web).

## Product direction

The landing page is the current design milestone. After its review, the merchant app will get its own account flow. The proposed Mullvad-style model uses a randomly generated account number for sign-in without email. The public demo is available without an account.

## Run locally

Use Node.js 22.13 or later and pnpm 11.25.0. From the repository root run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the landing page](http://127.0.0.1:4320/) or [the demo register](http://127.0.0.1:4320/demo). Use `pnpm start` for the server without file watching and `pnpm test` for the integration suite. The application ships its browser assets and uses Node's built-in SQLite driver. Basemap tiles load over the network.

[API documentation](http://127.0.0.1:4320/docs) covers places, menus, payment capabilities and receipts. The Nextra site in `packages/web/docs` incorporates Open Merchant System’s Markdown guides, Atlas gallery, printable artwork, and API contracts. Its GraphQL gateway runs separately. The first start builds the static docs and Pagefind index. Run `pnpm docs:build` after changing the guides, or `pnpm --filter @elemental-pay/web docs:dev` for live documentation editing.

## Deploy behind nginx-proxy

Point the public hostname at the proxy. The existing nginx-proxy and its ACME companion must have access to the external Docker network `generated_default`. Set the hostname and certificate contact when starting the service from the repository root.

```sh
SITE_HOST=pay.example.org LETSENCRYPT_EMAIL=ops@example.org docker compose -f packages/web/docker-compose.yml up -d --build
```

Compose builds from `packages/web`. It supplies the repository root as the named `workspace` context so the Dockerfile can copy the shared pnpm lockfile, workspace configuration and root package manifest before installing dependencies.

Compose defaults to `zecpublish.com` when `SITE_HOST` is unset. The proxy routes to the app on port 3000 over the shared network. The image includes the checkout, docs and search index, and the `orders` volume persists the SQLite ledger across container replacements.

## Try a sale

1. Choose **Try the register**. At Daybreak Café, add one espresso and two flat whites. The ticket totals $11.25. Select **Request payment** to show the testnet unified-address QR for 0.1125 ZEC at the fixed demo rate of 100 USD/ZEC. Tap the QR to switch between gradient and standard. **Simulate payment** opens the Till receipt. **Cash or card** on the ticket opens the other tenders.
2. Open **Guest menu** to build a waiter copy or print a table-specific QR sign. Use a guest-reachable HTTPS address when printing signs for other devices.
3. Use **Branch map** to find another counter or menu. Opening a place shows up to three published items on **About**. **View full menu** or **View full catalog** opens all sections in the drawer. Both views share one request to `/demo/v1/places/{id}/storefront`. **Menu search** finds items across branches by name, diet, availability, service period and language.

The sample branches issue demo receipts. Preview crypto checkout does not move funds. Draft quantities and pending payment attempts survive refresh in the current tab. The server validates current catalog versions, prices and availability, and uses an idempotency key for each sale. Closed tabs lose their local checkout keys. Durable sale records live in `packages/web/.local/orders.sqlite`.

## Demo scope

The public process uses the sample directory and preview payments. Atlas and BTCPay credentials in the environment cannot turn the public demo into a live merchant terminal. The previous Atlas, OpenMenu and BTCPay adapters and merchant service tests are retained in the web package for the app phase.

The demo pages, catalog API, checkout API and browser assets are mounted at `/demo`. Previous register, map and guest-menu links redirect to their new addresses and retain table query parameters. `HOST` and `PORT` select the listener and `MAP_STYLE_URL` selects an optional basemap style.

To preview your own imported OpenMenu catalog, set `OPENMENU_PLACE_FILE` to the absolute path of a reviewed `merchant-system/openmenu-place-v1` bundle and restart the server. In this mode the directory serves that place, and the drawer reads its prices and availability through the same storefront API. The default directory uses the sample branches.

## Project layout and sources

- [Web application](packages/web) contains the landing page in `public/`, the register and guest client in `public/demo/`, the HTTP service in `server/`, and the embedded Till pricing and payment adapters in `till/`.
- [Open Merchant API](packages/web/spec/openapi.yaml) describes discovery, quotes, checkout recovery and counter sales. The web service and guest flows adapt Open Merchant System under its [MIT license](packages/web/licenses/Open-Merchant-System.txt).
- The [Till adapters](packages/web/till/LICENSE) retain their original license. MapLibre and QRCode licenses accompany the [browser distributions](packages/web/public/demo/vendor).
- [Original Elemental Pay project](archive/original) preserves the seven former packages, manifests, Compose files and notes together for reference. Workspace commands target only the new web package.

## Shared Loom components

The demo renders Zkool Till’s `RegisterItemLabel` and `StatusPill` in the register and Atlas’s `PlaceFacts` and `MenuRow` in the branch drawer. [Component contracts and DOM host](packages/web/public/demo/loom) ship with the web package. A clean checkout runs independently of the design worktrees.

To refresh the contracts after regenerating the upstream Loom IR, run `node packages/web/scripts/sync-loom.mjs` from the repository root with `code/zcash/zkool-till` and `code/design/atlas` available. Interaction, focus, layout and menu fetching belong to the web host. Choose a map pin or directory result to open the drawer. Catalog prices and availability come from the same storefront endpoint as the register.

The [checkout screens](packages/web/checkout/screens/Payment.tsx) use Zkool Till’s PaymentRequest and PaymentReceipt TSX, Loom components and typography tokens. The browser host supplies the live ticket, address controls and local receipt simulation. The [QR renderer](packages/web/checkout/qr-matrix.mjs) follows TillQRCode.swift, including its Swift encoder’s mask scoring. Run `pnpm --filter @elemental-pay/web checkout:build` after editing these sources.
