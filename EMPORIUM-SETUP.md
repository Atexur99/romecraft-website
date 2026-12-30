# Emporium — storefront preview

## Current scope
- Public, responsive Astro landing page at /emporium.
- No products, prices, stock, checkout links, order handling, payment credentials, migrations, or payment SDKs.
- Patronage remains a distinct Patreon membership offering. The existing /patronage#emporium anchor remains intact.
- The partner apparel offer is announced as planned; no partner name, discount amount, link or code is invented or exposed. Release actual redemption instructions through a verified patron-only channel once approved.
- Existing world screenshot is illustrative only, not a merchandise preview.

## Future activation (separate review)
1. Confirm rights for each original digital/physical product and applicable Minecraft Usage Guidelines; cosmetic or out-of-game only, no paid gameplay advantages or cape-like items.
2. Choose a hosted checkout provider appropriate for each product type. Lemon Squeezy's official migration guide announces its wind-down and recommends Stripe Managed Payments for eligible digital goods. Physical products need a separate suitable payment/fulfillment flow (e.g. standard Stripe Checkout); review tax, shipping, returns and support before launch.
3. Add only approved products and real hosted checkout URLs. Keep secrets server-side. Do not represent the apparel partner's sales as RomeCraft II orders.
4. If account entitlements become necessary, implement signature-verified, idempotent payment webhooks and private purchase records in a separate PR; never trust client redirects as proof of payment. Define access, refund, privacy and retention rules before logging order data to Tabularium or Mercurius.
5. Preview on Cloudflare and check mobile navigation, keyboard access, links, and the absence of active purchase controls before merging.

References:
- https://docs.lemonsqueezy.com/migration
- https://www.minecraft.net/en-us/usage-guidelines

No production deployment or commercial activation is authorized by this preview.
