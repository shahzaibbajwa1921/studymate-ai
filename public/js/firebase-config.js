// ============================================
// FIREBASE CONFIG FILE
// Ye file Firebase ko "initialize" (shuru) karti hai
// Baaki tamam files (auth.js, dashboard.js, etc) yahan se
// auth, db, storage import karengi
// ============================================

// Firebase ki SDK (library) ko CDN se import kar rahe hain
// "ES Modules" style import hai - isliye HTML mein <script type="module"> use karna zaroori hai
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// Tumhara Firebase project ka config (ye tumne diya tha)
const firebaseConfig = {
  apiKey: "AIzaSyDu1JNhlect1O6ty57xXJp-kGx50PVZUgA",
  authDomain: "studymate-ai-55f9e.firebaseapp.com",
  projectId: "studymate-ai-55f9e",
  storageBucket: "studymate-ai-55f9e.firebasestorage.app",
  messagingSenderId: "489648971022",
  appId: "1:489648971022:web:2b528cc7baef4bf3e74b5f",
};

// Firebase app ko is config k sath initialize (shuru) kar rahe hain
const app = initializeApp(firebaseConfig);

// Ab hum 3 cheezein "export" kar rahe hain
// Matlab: koi bhi doosri .js file in cheezon ko "import" kar k use kar sakti hai
// auth    -> login/signup handle karne k liye
// db      -> Firestore database (student profiles, chat messages waghera store karne k liye)
// storage -> files/notes upload karne k liye
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
