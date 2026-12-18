const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const toBoolean = (value, defaultValue = false) => {
  if (value === undefined) return defaultValue;
  return String(value).toLowerCase() === 'true';
};

module.exports = {
  port: Number(process.env.PORT || 4000),
  usersPort: Number(process.env.USERS_PORT || 4001),
  auth0Issuer: process.env.AUTH0_ISSUER || '',
  auth0Audience: process.env.AUTH0_AUDIENCE || '',
  db: {
    trusted: toBoolean(process.env.DB_TRUSTED, true),
    server: process.env.DB_SERVER || 'DESKTOP-RE07MH7\\SQLEXPRESS',
    database: process.env.DB_DATABASE || 'OrdersLabDB',
    user: process.env.DB_USER || '',
    password: process.env.DB_PASSWORD || '',
    odbcDriver: process.env.DB_ODBC_DRIVER || 'ODBC Driver 17 for SQL Server',
    encrypt: toBoolean(process.env.DB_ENCRYPT, false),
    trustServerCertificate: toBoolean(process.env.DB_TRUST_CERT, true),
  },
};
