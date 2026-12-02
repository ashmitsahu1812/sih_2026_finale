const { firebaseAuth } = require('./firebase-admin');

const DEMO_MODE = process.env.DEMO_MODE === 'true';
const ROLES = [
  'Principal Investigator',
  'Study Coordinator',
  'Monitor',
  'Ethics Committee',
  'Pharmacovigilance Staff',
  'Admin',
  'Regulator (read-only)'
];

const authenticate = async (req, res, next) => {
  if (DEMO_MODE) {
    const role = req.get('x-demo-role') || 'Principal Investigator';
    if (!ROLES.includes(role)) return res.status(403).json({ error: 'Unknown demo role.' });
    req.actor = {
      uid: 'synthetic-demo-session',
      role,
      organizationId: process.env.DEMO_ORGANIZATION_ID || 'aiia-demo',
      demo: true
    };
    return next();
  }

  if (!firebaseAuth) {
    return res.status(503).json({ error: 'Firebase Admin is not configured. Set FIREBASE_PROJECT_ID and application credentials.' });
  }

  const match = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '');
  if (!match) return res.status(401).json({ error: 'Sign-in required.' });

  try {
    const decoded = await firebaseAuth.verifyIdToken(match[1], true);
    if (!ROLES.includes(decoded.role)) return res.status(403).json({ error: 'Your account has no assigned PRAMANA role.' });
    if (typeof decoded.organizationId !== 'string' || !decoded.organizationId.trim()) {
      return res.status(403).json({ error: 'Your account has no assigned PRAMANA organization.' });
    }
    req.actor = { uid: decoded.uid, role: decoded.role, organizationId: decoded.organizationId };
    return next();
  } catch (error) {
    if (error.code === 'auth/id-token-revoked' || error.code === 'auth/id-token-expired' || error.code === 'auth/argument-error') {
      return res.status(401).json({ error: 'Your sign-in has expired. Sign in again.' });
    }
    return res.status(401).json({ error: 'Sign-in could not be verified.' });
  }
};

const requireRoles = (...roles) => (req, res, next) => {
  if (!req.actor || !roles.includes(req.actor.role)) {
    return res.status(403).json({ error: 'Your account does not have access to this action.' });
  }
  return next();
};

module.exports = { authenticate, requireRoles, ROLES };
