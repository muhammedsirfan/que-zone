import { randomBytes } from 'node:crypto';

/** A way to take money for a wallet top-up (spec §6.8). Only simulated providers are built. */
export interface PaymentProvider {
  key: string;
  createTopUp(input: { businessId: string; amountMinor: number }): Promise<{
    status: 'paid' | 'pending' | 'failed';
    ref: string;
  }>;
}

const ref = (prefix: string) => `${prefix}_${randomBytes(8).toString('hex')}`;

/** The platform owner records money received another way (bank transfer, cash). */
export const ManualPaymentProvider: PaymentProvider = {
  key: 'manual',
  createTopUp: async () => ({ status: 'paid', ref: ref('man') }),
};

/** Stands in for a card gateway in the demo: always succeeds at once. */
export const SimulatedGatewayProvider: PaymentProvider = {
  key: 'simulated',
  createTopUp: async ({ amountMinor }) =>
    amountMinor > 0 ? { status: 'paid', ref: ref('sim') } : { status: 'failed', ref: ref('sim') },
};
