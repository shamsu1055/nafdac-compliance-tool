import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const APP_NAME = 'cloudsql-auth';

const existingApp = getApps().find((app) => app.name === APP_NAME);

const adminApp = existingApp
  ? getApp(APP_NAME)
  : initializeApp(
      {
        // Read projectId directly from firebase-applet-config.json via static ESM import.
        // verifyIdToken() validates signatures against Google's public certs over HTTPS with zero IAM.
        projectId: firebaseConfig.projectId,
      },
      APP_NAME
    );

export const adminAuth = getAuth(adminApp);
