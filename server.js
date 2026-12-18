const express = require('express');
const path = require('path');
const { createRemoteJWKSet, jwtVerify } = require('jose');
const config = require('./config');

const app = express();
const PORT = config.port;

const AUTH0_ISSUER = config.auth0Issuer;
const AUTH0_AUDIENCE = config.auth0Audience;
if (!AUTH0_ISSUER || !AUTH0_AUDIENCE) {
  throw new Error('AUTH0_ISSUER and AUTH0_AUDIENCE must be set in .env');
}
const JWKS = createRemoteJWKSet(new URL('.well-known/jwks.json', AUTH0_ISSUER));

const useTrustedAuth = config.db.trusted;
const sql = useTrustedAuth ? require('mssql/msnodesqlv8') : require('mssql');

const dbServer = config.db.server;
const dbName = config.db.database;
const odbcDriver = config.db.odbcDriver;

const dbConfig = useTrustedAuth
  ? {
      connectionString: `Driver={${odbcDriver}};Server=${dbServer};Database=${dbName};Trusted_Connection=Yes;TrustServerCertificate=Yes;`,
      driver: 'msnodesqlv8',
    }
  : {
      user: config.db.user,
      password: config.db.password,
      server: dbServer,
      database: dbName,
      options: {
        encrypt: config.db.encrypt,
        trustServerCertificate: config.db.trustServerCertificate,
      },
    };

let poolPromise;
function getPool() {
  if (!poolPromise) {
    poolPromise = sql.connect(dbConfig).catch((err) => {
      poolPromise = null;
      throw err;
    });
  }
  return poolPromise;
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function hasPermission(payload, requiredPermission) {
  if (!requiredPermission) return true;
  const scopes = typeof payload.scope === 'string' ? payload.scope.split(' ').filter(Boolean) : [];
  const permissions = Array.isArray(payload.permissions) ? payload.permissions : [];
  return scopes.includes(requiredPermission) || permissions.includes(requiredPermission);
}

function requireAuth(requiredScope) {
  return async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization || '';
      const [scheme, token] = authHeader.split(' ');
      if (scheme !== 'Bearer' || !token) {
        return res.status(401).json({ error: 'Missing or invalid Bearer token' });
      }

      const { payload } = await jwtVerify(token, JWKS, {
        issuer: AUTH0_ISSUER,
        audience: AUTH0_AUDIENCE,
      });

      if (!hasPermission(payload, requiredScope)) {
        return res.status(403).json({ error: `Missing scope: ${requiredScope}` });
      }

      req.user = payload;
      next();
    } catch (err) {
      return res.status(401).json({
        error: 'Token verification failed',
        details: err.message,
      });
    }
  };
}

async function resolveUserId(pool, auth0Sub) {
  const result = await pool
    .request()
    .input('Auth0Sub', sql.NVarChar(150), auth0Sub)
    .query('SELECT TOP 1 Id FROM dbo.Users_ordersmini WHERE Auth0Sub = @Auth0Sub');
  return result.recordset[0]?.Id ?? null;
}

// List orders belonging to the authenticated user
app.get('/orders', requireAuth('read:orders'), async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .input('OwnerSub', sql.NVarChar(150), req.user.sub)
      .query(`
        SELECT
          Id AS id,
          UserId AS user_id,
          OwnerSub AS owner_sub,
          ItemName AS item_name,
          Qty AS quantity,
          CreatedAt AS created_at,
          UpdatedAt AS updated_at
        FROM dbo.Orders_ordersmini
        WHERE OwnerSub = @OwnerSub
        ORDER BY Id DESC
      `);

    res.json({
      user: req.user.sub,
      orders: result.recordset,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load orders', details: err.message });
  }
});

// Get a single order by ID (enforcing ownership)
app.get('/orders/:id', requireAuth('read:orders'), async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: 'Invalid order ID' });
  }

  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .input('Id', sql.Int, orderId)
      .query(`
        SELECT
          Id AS id,
          UserId AS user_id,
          OwnerSub AS owner_sub,
          ItemName AS item_name,
          Qty AS quantity,
          CreatedAt AS created_at,
          UpdatedAt AS updated_at
        FROM dbo.Orders_ordersmini
        WHERE Id = @Id
      `);

    const order = result.recordset[0];
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.owner_sub !== req.user.sub) {
      return res.status(403).json({ error: 'Forbidden: order belongs to another user' });
    }

    res.json(order);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch order', details: err.message });
  }
});

// Create a new order in SQL Server
app.post('/orders', requireAuth('write:orders'), async (req, res) => {
  const { item_name, quantity } = req.body || {};
  const normalizedItemName = typeof item_name === 'string' ? item_name.trim() : '';
  const numericQty = Number(quantity);

  if (!normalizedItemName || !Number.isFinite(numericQty) || numericQty <= 0) {
    return res.status(400).json({
      error: 'item_name (non-empty string) and quantity (positive number) are required',
    });
  }

  try {
    const pool = await getPool();
    const userId = await resolveUserId(pool, req.user.sub);

    const result = await pool
      .request()
      .input('UserId', sql.Int, userId)
      .input('OwnerSub', sql.NVarChar(150), req.user.sub)
      .input('ItemName', sql.NVarChar(200), normalizedItemName)
      .input('Qty', sql.Int, Math.trunc(numericQty))
      .query(`
        INSERT INTO dbo.Orders_ordersmini (UserId, OwnerSub, ItemName, Qty)
        OUTPUT
          INSERTED.Id AS id,
          INSERTED.UserId AS user_id,
          INSERTED.OwnerSub AS owner_sub,
          INSERTED.ItemName AS item_name,
          INSERTED.Qty AS quantity,
          INSERTED.CreatedAt AS created_at,
          INSERTED.UpdatedAt AS updated_at
        VALUES (@UserId, @OwnerSub, @ItemName, @Qty)
      `);

    res.status(201).json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create order', details: err.message });
  }
});

// Update an existing order (enforcing ownership)
app.put('/orders/:id', requireAuth('write:orders'), async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: 'Invalid order ID' });
  }

  const { item_name, quantity } = req.body || {};
  if (item_name === undefined && quantity === undefined) {
    return res.status(400).json({ error: 'Provide item_name and/or quantity to update' });
  }

  let validatedItemName;
  if (item_name !== undefined) {
    const trimmed = typeof item_name === 'string' ? item_name.trim() : '';
    if (!trimmed) {
      return res.status(400).json({ error: 'item_name cannot be empty' });
    }
    validatedItemName = trimmed;
  }

  let validatedQty;
  if (quantity !== undefined) {
    const numQty = Number(quantity);
    if (!Number.isFinite(numQty) || numQty <= 0) {
      return res.status(400).json({ error: 'quantity must be a positive number' });
    }
    validatedQty = Math.trunc(numQty);
  }

  try {
    const pool = await getPool();
    const existingRes = await pool
      .request()
      .input('Id', sql.Int, orderId)
      .query(`
        SELECT
          Id AS id,
          OwnerSub AS owner_sub,
          ItemName AS item_name,
          Qty AS quantity
        FROM dbo.Orders_ordersmini
        WHERE Id = @Id
      `);

    const existing = existingRes.recordset[0];
    if (!existing) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (existing.owner_sub !== req.user.sub) {
      return res.status(403).json({ error: 'Forbidden: order belongs to another user' });
    }

    const nextItemName = validatedItemName ?? existing.item_name;
    const nextQty = validatedQty ?? existing.quantity;

    const updatedRes = await pool
      .request()
      .input('Id', sql.Int, orderId)
      .input('ItemName', sql.NVarChar(200), nextItemName)
      .input('Qty', sql.Int, nextQty)
      .query(`
        UPDATE dbo.Orders_ordersmini
        SET
          ItemName = @ItemName,
          Qty = @Qty,
          UpdatedAt = SYSUTCDATETIME()
        OUTPUT
          INSERTED.Id AS id,
          INSERTED.UserId AS user_id,
          INSERTED.OwnerSub AS owner_sub,
          INSERTED.ItemName AS item_name,
          INSERTED.Qty AS quantity,
          INSERTED.CreatedAt AS created_at,
          INSERTED.UpdatedAt AS updated_at
        WHERE Id = @Id
      `);

    res.json(updatedRes.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update order', details: err.message });
  }
});

// Delete an order (enforcing ownership)
app.delete('/orders/:id', requireAuth('write:orders'), async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: 'Invalid order ID' });
  }

  try {
    const pool = await getPool();
    const existingRes = await pool
      .request()
      .input('Id', sql.Int, orderId)
      .query(`
        SELECT
          Id AS id,
          UserId AS user_id,
          OwnerSub AS owner_sub,
          ItemName AS item_name,
          Qty AS quantity,
          CreatedAt AS created_at,
          UpdatedAt AS updated_at
        FROM dbo.Orders_ordersmini
        WHERE Id = @Id
      `);

    const existing = existingRes.recordset[0];
    if (!existing) {
      return res.status(404).json({ error: 'Order not found' });
    }
    console.log('DELETE ownership check:', {
      orderId,
      jwtSub: req.user?.sub,
      dbOwnerSub: existing.owner_sub,
      equal: existing.owner_sub === req.user?.sub,
    });
    if (existing.owner_sub !== req.user.sub) {
      return res.status(403).json({ error: 'Forbidden: order belongs to another user' });
    }

    await pool
      .request()
      .input('Id', sql.Int, orderId)
      .query('DELETE FROM dbo.Orders_ordersmini WHERE Id = @Id');

    res.json({ deleted: true, order: existing });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete order', details: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});