const { applicationDefault, getApps, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { ROLES } = require('../auth');

const [uid, role, organizationId] = process.argv.slice(2);

if (!uid || !ROLES.includes(role) || !organizationId) {
  console.error(`Usage: node scripts/set-user-role.js <firebase-uid> "<role>" <organization-id>`);
  console.error(`Roles: ${ROLES.join(' | ')}`);
  process.exitCode = 1;
} else if (!process.env.FIREBASE_PROJECT_ID) {
  console.error('Set FIREBASE_PROJECT_ID and configure Application Default Credentials first.');
  process.exitCode = 1;
} else {
  const app = getApps()[0] || initializeApp({
    credential: applicationDefault(),
    projectId: process.env.FIREBASE_PROJECT_ID
  });

  getAuth(app).getUser(uid)
    .then((user) => getAuth(app).setCustomUserClaims(uid, { ...user.customClaims, role, organizationId }))
    .then(() => console.log(`Assigned ${role} in organization ${organizationId} to Firebase user ${uid}. The user must refresh their ID token.`))
    .catch((error) => {
      console.error(`Could not assign role: ${error.message}`);
      process.exitCode = 1;
    });
}
