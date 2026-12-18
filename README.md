# API-Miniproject

A small Express and SQL Server API for managing users and authenticated orders.

## Features

- User CRUD API
- Auth0 JWT verification for order endpoints
- SQL Server database access with trusted or SQL authentication
- Static orders demo UI

## Prerequisites

- Node.js
- Microsoft SQL Server
- SQL Server ODBC Driver 17
- An Auth0 application/API with matching issuer and audience

## Setup

1. Install dependencies:

   ```powers
   npm install
   ```

2. Create a local environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Update `.env` with the SQL Server and Auth0 settings for your environment.

4. Start the order API:

   ```powershell
   npm start
   ```

   The order API is available at `http://localhost:4000`.

5. Start the user CRUD API in a separate terminal:

   ```powershell
   npm run start:users
   ```

   The user API is available at `http://localhost:4001`.

## Configuration

Copy `.env.example` for the available settings:

- `PORT` - Order API port
- `USERS_PORT` - User API port
- `AUTH0_ISSUER` - Auth0 tenant issuer URL
- `AUTH0_AUDIENCE` - Auth0 API audience
- `DB_TRUSTED` - Use Windows trusted authentication
- `DB_SERVER` - SQL Server instance
- `DB_DATABASE` - SQL Server database
- `DB_USER` / `DB_PASSWORD` - SQL authentication credentials
- `DB_ODBC_DRIVER` - SQL Server ODBC driver
- `DB_ENCRYPT` - Enable SQL Server encryption
- `DB_TRUST_CERT` - Trust the SQL Server certificate

Never commit `.env` or real database passwords.

## Tests

Run JavaScript syntax checks:

```powershell
npm test
```
