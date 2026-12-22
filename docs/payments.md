# Conference registration and Cashfree flow

The User Side uses the authenticated API for conference registrations and Cashfree order verification. Conference detail and registered learning pages use the conference slug. Registration and payment detail requests use the registration slug. Coupon validation, registration submission, and Cashfree order creation still require the conference MongoDB ID.

## Endpoints used

- `GET /api/conferences/public/slug/:slug` for public conference details.
- `GET /api/conferences/slug/:slug/registered-details` for the registered conference, the current user's confirmed registration, and its halls.
- `GET /api/conference-registrations/my` for the member's registration list.
- `GET /api/conference-registrations/my/slug/:slug` for one registration by its registration slug.
- `GET /api/payments/slug/:slug` for payment details by registration slug.
- `POST /api/conference-registrations/:conferenceId/register` for Free and Restricted registrations.
- `POST /api/conference-registrations/:conferenceId/validate-coupon` before Restricted registration.
- `POST /api/payments/cashfree/create-order` for Paid conferences.
- `POST /api/payments/cashfree/verify` with `{ "orderId": "..." }` after Cashfree Checkout returns.

Free registration omits the request body. Restricted registration first validates `{ "couponCode": "..." }`, then submits the same coupon code to the registration endpoint. A successful coupon validation does not complete the registration.

Paid registration never calls the normal registration endpoint. The frontend sends the `paymentSessionId` returned by create-order to the Cashfree SDK and treats payment as confirmed only when the verify endpoint returns a registration with `registrationStatus: "Confirmed"` and `paymentStatus: "Success"`. A pending or otherwise incomplete verification response is not treated as payment success. The webhook is handled by the backend.

The frontend does not rely on a `slug` in the Cashfree create-order response. Registration and payment detail lookups use a registration slug when one is available from the member's registration data.

`NEXT_PUBLIC_CASHFREE_MODE` defaults to `sandbox`; set it to `production` only when the backend creates orders with production Cashfree credentials. The frontend and backend Cashfree environments must match. Cashfree API keys and webhook configuration stay on the backend.

Set `NEXT_PUBLIC_API_URL` to the backend origin without `/api`. The API client appends `/api` to requests exactly once. It also accepts the older `NEXT_PUBLIC_API_BASE_URL` setting and normalizes it the same way.
