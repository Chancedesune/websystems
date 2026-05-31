require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2/promise');

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkey';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@siphappens.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin123!';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || '',
  database: process.env.DB_NAME || 'sip_happens',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

function signToken(user) {
  return jwt.sign({ id: user.id, email: user.email, role: user.role, name: user.name }, JWT_SECRET, {
    expiresIn: '7d'
  });
}

async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const token = authHeader.slice(7);
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

function adminMiddleware(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

app.post('/api/signup', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const normalizedEmail = email.toLowerCase().trim();
  try {
    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name.trim(), normalizedEmail, hash, 'customer']
    );

    const [rows] = await pool.query('SELECT id, name, email, role FROM users WHERE id = ?', [result.insertId]);
    const user = rows[0];
    const token = signToken(user);
    res.json({ user, token });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Email already exists.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Unable to create account.' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const normalizedEmail = email.toLowerCase().trim();
  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = ?',
      [normalizedEmail]
    );
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const payload = { id: user.id, name: user.name, email: user.email, role: user.role };
    const token = signToken(payload);
    res.json({ user: payload, token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to login.' });
  }
});

app.get('/api/products', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, slug, name, category, price, cost, image_url FROM products ORDER BY name'
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to fetch products.' });
  }
});

app.post('/api/orders', authMiddleware, async (req, res) => {
  const { items, paymentMethod, shippingAddress } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Cart items are required.' });
  }

  const orderItems = [];
  const slugs = items.map(item => item.slug);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [products] = await conn.query(
      'SELECT id, slug, price, cost FROM products WHERE slug IN (?)',
      [slugs]
    );
    const productsBySlug = {};
    products.forEach(p => { productsBySlug[p.slug] = p; });

    let totalAmount = 0;
    items.forEach(item => {
      const product = productsBySlug[item.slug];
      if (!product) throw new Error(`Product not found: ${item.slug}`);
      const quantity = Number(item.quantity || 1);
      const unitPrice = Number(product.price);
      const subtotal = unitPrice * quantity;
      const profit = (unitPrice - Number(product.cost || 0)) * quantity;
      totalAmount += subtotal;

      orderItems.push({
        productId: product.id,
        quantity,
        unitPrice,
        subtotal,
        profit
      });
    });

    const [orderResult] = await conn.query(
      'INSERT INTO orders (user_id, total_amount, status, payment_method, shipping_address) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, totalAmount, 'paid', paymentMethod || 'cash', shippingAddress || null]
    );

    const orderId = orderResult.insertId;
    const orderInsertValues = orderItems.map(i => [
      orderId,
      i.productId,
      i.quantity,
      i.unitPrice,
      i.subtotal,
      i.profit
    ]);

    await conn.query(
      'INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal, profit) VALUES ?',
      [orderInsertValues]
    );

    await conn.commit();
    res.json({ orderId, totalAmount });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ error: err.message || 'Unable to create order.' });
  } finally {
    conn.release();
  }
});

app.get('/api/admin/reports', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const [users] = await pool.query('SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC');
    const [orders] = await pool.query('SELECT id, user_id, order_date, status, total_amount, payment_method, shipping_address FROM orders ORDER BY order_date DESC');
    const [items] = await pool.query(`
      SELECT oi.id, oi.order_id, oi.product_id, oi.quantity, oi.unit_price, oi.subtotal, oi.profit,
             p.slug, p.name AS product_name
      FROM order_items oi
      JOIN products p ON oi.product_id = p.id
      ORDER BY oi.id DESC
    `);
    const [productProfits] = await pool.query(`
      SELECT p.id, p.slug, p.name, p.price, p.cost,
             COALESCE(SUM(oi.quantity), 0) AS units_sold,
             COALESCE(SUM(oi.subtotal), 0) AS revenue,
             COALESCE(SUM(oi.profit), 0) AS profit
      FROM products p
      LEFT JOIN order_items oi ON oi.product_id = p.id
      GROUP BY p.id
      ORDER BY p.name
    `);

    res.json({ users, orders, items, productProfits });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to load admin reports.' });
  }
});

async function ensureAdminUser() {
  try {
    const [rows] = await pool.query('SELECT id FROM users WHERE email = ?', [ADMIN_EMAIL.toLowerCase()]);
    if (rows.length === 0) {
      const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
      await pool.query(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        ['Admin', ADMIN_EMAIL.toLowerCase(), passwordHash, 'admin']
      );
      console.log(`Created default admin user: ${ADMIN_EMAIL}`);
    }
  } catch (err) {
    console.error('Unable to ensure admin user:', err);
  }
}

app.listen(PORT, async () => {
  await ensureAdminUser();
  console.log(`Server running on http://localhost:${PORT}`);
});
