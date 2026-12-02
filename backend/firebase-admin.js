const { applicationDefault, getApps, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

const projectId = process.env.FIREBASE_PROJECT_ID;
let firebaseAuth = null;

if (projectId) {
  const app = getApps()[0] || initializeApp({
    credential: applicationDefault(),
    projectId
  });
  firebaseAuth = getAuth(app);
}

module.exports = { firebaseAuth };
