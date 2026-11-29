import jwt from 'jsonwebtoken';

const cookieName = 'wazifati_session';
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'strict',
  path: '/',
  maxAge: 1000 * 60 * 60 * 8,
});

export function issueSession(res, user) {
  const token = jwt.sign({ sub: String(user.id), role: user.role }, process.env.JWT_SECRET, { expiresIn: '8h', issuer: 'wazifati-api', audience: 'wazifati-web' });
  res.cookie(cookieName, token, cookieOptions());
}

export function clearSession(res) {
  res.clearCookie(cookieName, { ...cookieOptions(), maxAge: undefined });
}

export function authenticate(req, res, next) {
  const token = req.cookies[cookieName];
  if (!token) return res.status(401).json({ error: 'authentication_required' });
  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET, { issuer: 'wazifati-api', audience: 'wazifati-web' });
    req.auth = { userId: Number(claims.sub), role: claims.role };
    next();
  } catch {
    return res.status(401).json({ error: 'invalid_session' });
  }
}

export function allowRoles(...roles) {
  return (req, res, next) => roles.includes(req.auth?.role)
    ? next()
    : res.status(403).json({ error: 'forbidden' });
}

export function requireSameOrigin(req, res, next) {
  const origin = req.get('origin');
  const expected = process.env.FRONTEND_ORIGIN;
  if (origin && origin !== expected) return res.status(403).json({ error: 'origin_rejected' });
  next();
}
