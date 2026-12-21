# Cashfree conference registration flow

The User Side creates conference orders through `POST /api/payments/cashfree/create-order` and launches Cashfree hosted Checkout. The backend owns the registration and final payment status. The User Side resolves the member's registration through `GET /api/conference-registrations/my` when needed, then reads authoritative status from `GET /api/payments/:registrationId`. Free and Restricted registrations use `POST /api/conference-registrations/:conferenceId/register`.

## Backend API contract

- `POST /api/payments/cashfree/create-order`
- `POST /api/payments/cashfree/verify`
- `GET /api/payments/:registrationId`
- `GET /api/conference-registrations/my`
- `POST /api/conference-registrations/:conferenceId/register`
- `POST /api/conference-registrations/:conferenceId/validate-coupon`

The User Side payment return handler is `/payment/return` and reads Cashfree's `registrationId` and `order_id` query parameters. Configure the backend Cashfree `return_url` as an absolute HTTPS URL on the deployed User Side origin, for example `https://<user-app-host>/payment/return?registrationId=<registrationId>&order_id={order_id}`. A path-only value such as `/payment/return?...` does not identify the User Side host to Cashfree. The frontend does not treat the redirect as confirmation and only shows success when the authenticated payment-status API returns both `registrationStatus: "Confirmed"` and `paymentStatus: "Success"`.

The frontend never receives or stores Cashfree secret keys. `NEXT_PUBLIC_CASHFREE_MODE` defaults to `sandbox`; set it to `production` only when the backend creates orders using production Cashfree credentials. The frontend and backend Cashfree environments must match. The frontend sends the `paymentSessionId` returned by the create-order API directly to the SDK; it does not persist or reuse that session ID. Configure Cashfree API keys and the webhook in the backend/dashboard.

Set `NEXT_PUBLIC_API_URL` to the backend origin without `/api`. The API client appends `/api` to requests exactly once. The frontend also accepts the older `NEXT_PUBLIC_API_BASE_URL` setting and normalizes it the same way. For example, `NEXT_PUBLIC_API_URL=https://backend.example.com` makes `GET /api/payments/:registrationId` resolve to `https://backend.example.com/api/payments/:registrationId`. The checkout writes redacted lifecycle diagnostics to the browser console; payment session IDs, access tokens, and API credentials are never logged.
