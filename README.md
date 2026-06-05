# Nexo Cloud

Nexo Cloud is a React and Firebase observability dashboard for servers, metrics,
logs, alerts, cost analysis, and team management.

## Local Development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and configure the server-side values.

3. Start the application:

   ```bash
   npm run dev
   ```

The app and API are served at `http://localhost:3000`.

## Firebase Setup

The web app is configured for the `nexo-cloud-sm` Firebase project in
`firebase-applet-config.json`.

Enable these Firebase services before using the corresponding features:

- Authentication: Email/Password and Google providers
- Firestore: create the default database
- Authorized domains: add every deployed app domain used for authentication

Deploy the included Firestore rules with:

```bash
firebase deploy --only firestore:rules
```

## Server Features

Invitations, account deletion, and metrics ingestion use Firebase Admin. Set
`FIREBASE_SERVICE_ACCOUNT_JSON` to a service-account JSON value created in the
`nexo-cloud-sm` project. Do not use a service account from another project.

Invitation email delivery also requires:

```text
RESEND_API_KEY
INVITE_FROM_EMAIL
APP_URL
```

## Verification

```bash
npm run lint
npm run build
```
