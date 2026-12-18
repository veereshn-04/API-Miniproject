const express = require('express');
const { sql, pool, poolConnect } = require('./db');
const config = require('./config');

const app = express();
const PORT = config.usersPort;

app.use(express.json());

// CREATE user
app.post('/users', async (req, res) => {
  const { name, email, role } = req.body || {};
  if (!name || !email) {
    return res.status(400).json({ error: 'name and email are required' });
  }
  try {
    await poolConnect;
    const result = await pool
      .request()
      .input('name', sql.NVarChar(100), String(name).trim())
      .input('email', sql.NVarChar(150), String(email).trim())
      .input('role', sql.NVarChar(50), role ? String(role).trim() : 'user')
      .query(`
        INSERT INTO Users_ordersmini (Name, Email, Role)
        OUTPUT INSERTED.*
        VALUES (@name, @email, @role)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    if (err.number === 2627 || err.number === 2601) {
      return res.status(409).json({ error: 'Email already exists' });
    }
    res.status(500).json({ error: err.message });
  }
});

// READ all users
app.get('/users', async (req, res) => {
  try {
    await poolConnect;
    const result = await pool.request().query('SELECT * FROM Users_ordersmini ORDER BY Id DESC');
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// READ single user by ID
app.get('/users/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  try {
    await poolConnect;
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .query('SELECT * FROM Users_ordersmini WHERE Id = @id');
    if (!result.recordset.length) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// UPDATE user by ID
app.put('/users/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { name, email, role } = req.body || {};
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  if (!name || !email) {
    return res.status(400).json({ error: 'name and email are required' });
  }
  try {
    await poolConnect;
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .input('name', sql.NVarChar(100), String(name).trim())
      .input('email', sql.NVarChar(150), String(email).trim())
      .input('role', sql.NVarChar(50), role ? String(role).trim() : 'user')
      .query(`
        UPDATE Users_ordersmini
        SET Name = @name, Email = @email, Role = @role
        OUTPUT INSERTED.*
        WHERE Id = @id
      `);
    if (!result.recordset.length) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    if (err.number === 2627 || err.number === 2601) {
      return res.status(409).json({ error: 'Email already exists' });
    }
    res.status(500).json({ error: err.message });
  }
});

// DELETE user by ID
app.delete('/users/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  try {
    await poolConnect;
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .query('DELETE FROM Users_ordersmini OUTPUT DELETED.* WHERE Id = @id');
    if (!result.recordset.length) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ deleted: true, user: result.recordset[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Users CRUD API running at http://localhost:${PORT}`);
});