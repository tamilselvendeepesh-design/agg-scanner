// Which Firebase project the app uses. This is not a secret: the login and
// firestore.rules protect the jobs. Set it to null for preview mode (no login,
// jobs kept only on this device).
export const firebaseConfig = {
  apiKey: "AIzaSyAJVop-V4crvx93nINSxlPycpGTf_4zhbI",
  authDomain: "agg-scanner.firebaseapp.com",
  projectId: "agg-scanner",
  storageBucket: "agg-scanner.firebasestorage.app",
  messagingSenderId: "770630822457",
  appId: "1:770630822457:web:3687f853ae5dd8cb6dfbe8",
};
// The web app address of sheet.gs, which keeps the Google Sheet up to date. null = no Google Sheet.
export const sheetUrl = "https://script.google.com/macros/s/AKfycbxDeMqJl6ER0pQCZxF6NP2VDaeYDnQrmRW6NwY_2Iya5MesgitBw6ktGoMJLdaHgDfwtA/exec";
