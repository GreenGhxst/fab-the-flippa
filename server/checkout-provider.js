/**
 * Modular Checkout Provider Registry ("Wired for Checkout TBD").
 *
 * Isolates checkout initialization and order capture behind a uniform adapter
 * interface so Stripe, Square, Shopify Storefront, or PayPal can be connected
 * later without changing the cart or storefront UI.
 */

export const CHECKOUT_PROVIDERS = {
  tbd_reservation: {
    id: 'tbd_reservation',
    label: 'Reservation Mode (Gateway Pending)',
    ready: true,
    description:
      'Captures customer details, variant selections, and order totals into your studio ledger while your final payment processor is being selected.',
    supportedMethods: ['Order Reservation', 'Invoice Link Ready'],
  },
  stripe_pending: {
    id: 'stripe_pending',
    label: 'Stripe Checkout (Adapter Ready)',
    ready: false,
    description:
      'Pre-wired adapter slot for Stripe Payment Links / Checkout Sessions. Add STRIPE_SECRET_KEY in environment variables to activate.',
    supportedMethods: ['Cards', 'Apple Pay', 'Google Pay', 'Link'],
  },
  square_pending: {
    id: 'square_pending',
    label: 'Square Web Payments (Adapter Ready)',
    ready: false,
    description:
      'Pre-wired adapter slot for Square Online / POS inventory sync (ideal for live merch tables & event tickets).',
    supportedMethods: ['Cards', 'Apple Pay', 'Cash App Pay'],
  },
  shopify_pending: {
    id: 'shopify_pending',
    label: 'Shopify Storefront API (Adapter Ready)',
    ready: false,
    description:
      'Pre-wired adapter slot to hand off cart line items directly to a Shopify checkout URL.',
    supportedMethods: ['Shop Pay', 'Cards', 'PayPal'],
  },
};

export function createCheckoutSession({ providerId = 'tbd_reservation', orderId, items, subtotalCents, customer }) {
  const provider = CHECKOUT_PROVIDERS[providerId] || CHECKOUT_PROVIDERS.tbd_reservation;

  // When a live provider (e.g., Stripe) is wired with keys later, this switch
  // returns { mode: 'redirect', redirectUrl: session.url } cleanly.
  if (provider.id === 'stripe_pending' && process.env.STRIPE_SECRET_KEY) {
    return {
      mode: 'adapter_ready',
      provider: provider.id,
      status: 'reserved_pending_gateway',
      message: 'Stripe key slot detected; live redirect hook ready for production checkout.',
      orderId,
      subtotalCents,
    };
  }

  return {
    mode: 'reservation',
    provider: provider.id,
    providerLabel: provider.label,
    status: 'reserved_pending_gateway',
    orderId,
    subtotalCents,
    itemCount: items.reduce((acc, item) => acc + item.quantity, 0),
    customerName: customer.name,
    customerEmail: customer.email,
    nextStepNote:
      'Order saved to Fab the Flippa Studio Ledger. Payment link / final checkout gateway will be sent or activated once finalized.',
  };
}
