# Conference registration and Cashfree flow

The User Side uses the authenticated API for conference registrations and Cashfree order verification. Conference detail and registered learning pages use the conference slug. Registration and payment detail requests use the registration slug. Coupon validation, registration submission, and Cashfree order creation still require the conference MongoDB ID.

## Endpoints used

- `GET /api/conferences/public/slug/:slug` for public conference details.
- `GET /api/conferences/slug/:slug/registered-details` for the registered conference, the current user's confirmed registration, and its halls.
- `GET /api/conference-registrations/my` for the member's registration list.
- `GET /api/conference-registrations/my/slug/:slug` for one registration by its registration slug.
- `GET /api/payments/slug/:slug` for payment details by registration slug.
- `POST /api/conference-registrations/:conferenceId/register` for Free registrations and Restricted or Paid registrations completed with an assigned coupon.
- `POST /api/conference-registrations/:conferenceId/validate-coupon` before Restricted or Paid coupon registration.
- `POST /api/payments/cashfree/create-order` for Paid conferences.
- `POST /api/payments/cashfree/verify` with `{ "orderId": "..." }` after Cashfree Checkout returns.

Free registration omits the request body. Restricted and Paid coupon registration first validate `{ "couponCode": "..." }`, then submit the same coupon code to the registration endpoint. A successful coupon validation does not complete the registration. The User Side reports coupon registration only after the registration endpoint returns a confirmed registration with `paymentStatus: "NotRequired"` and `amount: 0`.

Paid registration without a coupon calls the Cashfree create-order endpoint, then sends its `paymentSessionId` to the Cashfree SDK. Payment is confirmed only when the verify/details APIs return a registration with `registrationStatus: "Confirmed"` and `paymentStatus: "Success"`. A pending or otherwise incomplete verification response is not treated as payment success. Paid registration with a valid assigned coupon calls coupon validation and the registration endpoint; it does not open Cashfree checkout. The webhook is handled by the backend.

When a Paid registration is revisited, the User Side reloads its registration and payment details and performs one verification request for a known Cashfree order. Pending results remain pending and can be checked again manually or continued through the existing create-order API. Browser close, Back, or a checkout error is not treated as a failed payment. The API service shares concurrent create-order/verification requests for the same key within the current tab. Cross-tab/device order coordination and authoritative payment transitions remain responsibilities of the existing backend APIs.

The frontend does not rely on a `slug` in the Cashfree create-order response. Registration and payment detail lookups use a registration slug when one is available from the member's registration data.

`NEXT_PUBLIC_CASHFREE_MODE` defaults to `sandbox`; set it to `production` only when the backend creates orders with production Cashfree credentials. The frontend and backend Cashfree environments must match. Cashfree API keys and webhook configuration stay on the backend.

Set `NEXT_PUBLIC_API_URL` to the backend origin without `/api`. The API client appends `/api` to requests exactly once. It also accepts the older `NEXT_PUBLIC_API_BASE_URL` setting and normalizes it the same way.
