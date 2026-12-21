# Cashfree conference registration flow

The User Side creates conference orders through `POST /payments/cashfree/create-order`, launches Cashfree hosted Checkout, and verifies the order through `POST /payments/cashfree/verify`. The backend owns the registration and final payment status. Free and Restricted registrations use `/conference-registrations/:conferenceId/register`.

## Backend API contract

- `POST /payments/cashfree/create-order`
- `POST /payments/cashfree/verify`
- `GET /payments/:registrationId`
- `GET /conference-registrations/my`
- `POST /conference-registrations/:conferenceId/register`
- `POST /conference-registrations/:conferenceId/validate-coupon`

The User Side payment return handler is `/payment/return` and reads Cashfree's `registrationId` and `order_id` query parameters. Configure the backend Cashfree `return_url` to target `/payment/return?registrationId=<registrationId>&order_id={order_id}`; the frontend verifies the order with the backend before showing a result. Public Swagger does not document the configured value, so confirm it in the backend order utility/environment.

The frontend never receives or stores Cashfree secret keys. Set `NEXT_PUBLIC_CASHFREE_MODE=sandbox` or `NEXT_PUBLIC_CASHFREE_MODE=production` for the public SDK mode. Configure Cashfree API keys and the webhook in the backend/dashboard.
