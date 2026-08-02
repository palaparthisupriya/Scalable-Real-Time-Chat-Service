import * as authService from '../services/auth.service.js';

export async function register(req, res) {
  try {
    const { username, email, password } = req.body;
    const user = await authService.registerUser({ username, email, password });
    return res.status(201).json(user);
  } catch (err) {
    console.error('Registration Error:', err);
    return res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
  }
}

export async function login(req, res) {
  try {
    const { email, password } = req.body;
    const data = await authService.loginUser({ email, password });
    return res.status(200).json(data);
  } catch (err) {
    console.error('Login Error:', err);
    return res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
  }
}
