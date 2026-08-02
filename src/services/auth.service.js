import { pool } from '../config/db.js';
import { hashPassword, comparePassword, generateToken } from '../utils/auth.js';

export async function registerUser({ username, email, password }) {
  if (!username || !email || !password) {
    throw { status: 400, message: 'Username, email, and password are required' };
  }

  // Check if username or email exists
  const existingUser = await pool.query(
    'SELECT id, username, email FROM users WHERE username = $1 OR email = $2',
    [username, email]
  );

  if (existingUser.rows.length > 0) {
    throw { status: 400, message: 'Username or email already in use' };
  }

  const passwordHash = await hashPassword(password);

  const result = await pool.query(
    `INSERT INTO users (username, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, username, email, created_at`,
    [username, email, passwordHash]
  );

  return result.rows[0];
}

export async function loginUser({ email, password }) {
  if (!email || !password) {
    throw { status: 400, message: 'Email and password are required' };
  }

  const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  if (result.rows.length === 0) {
    throw { status: 401, message: 'Invalid credentials' };
  }

  const user = result.rows[0];
  const isValid = await comparePassword(password, user.password_hash);
  if (!isValid) {
    throw { status: 401, message: 'Invalid credentials' };
  }

  const token = generateToken({
    id: user.id,
    userId: user.id,
    username: user.username,
    email: user.email,
  });

  return { token, user: { id: user.id, username: user.username, email: user.email } };
}
