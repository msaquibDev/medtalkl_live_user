declare module "@cashfreepayments/cashfree-js" {
  export type CashfreeCheckoutOptions = {
    paymentSessionId: string;
    redirectTarget?: "_modal" | "_self" | "_blank";
  };
  export type CashfreeCheckoutResult = { error?: unknown; paymentDetails?: unknown; redirect?: boolean };
  export type CashfreeInstance = { checkout(options: CashfreeCheckoutOptions): Promise<CashfreeCheckoutResult> };
  export function load(options: { mode: "sandbox" | "production" }): Promise<CashfreeInstance | null>;
}
