// ============================================
// AUTH.JS
// Ye file signup aur login ka logic sambhalti hai
// ============================================

// firebase-config.js se auth aur db import kar rahe hain
import { auth, db } from "./firebase-config.js";

// Firebase Authentication k functions import kar rahe hain
import {
  createUserWithEmailAndPassword, // naya account banane k liye
  signInWithEmailAndPassword,      // existing account se login k liye
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// Firestore database k functions import kar rahe hain
import {
  doc,
  setDoc,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ============================================
// STEP 1: HTML se elements pakadna (jese C++ mein variable declare karte ho)
// document.getElementById(...) HTML ka wo element dhoondta hai jis ki id ye hai
// ============================================
const signupForm = document.getElementById("signup-form");
const loginForm = document.getElementById("login-form");
const errorBox = document.getElementById("error-box");

// Tabs (Login <-> Signup switch karne k liye buttons)
const showSignupBtn = document.getElementById("show-signup");
const showLoginBtn = document.getElementById("show-login");

// ============================================
// STEP 2: Tabs switch karna (Login form <-> Signup form)
// addEventListener(...) matlab: "jab is button pe click ho, ye function chalao"
// ============================================
showSignupBtn.addEventListener("click", () => {
  loginForm.classList.add("hidden");   // login form chupa do
  signupForm.classList.remove("hidden"); // signup form dikhao
});

showLoginBtn.addEventListener("click", () => {
  signupForm.classList.add("hidden");
  loginForm.classList.remove("hidden");
});

// ============================================
// STEP 3: SIGNUP LOGIC
// "async function" - matlab ye function AI/Firebase se baat karne k liye
// thora time le sakta hai, isliye "await" use karte hain jab tak result na aaye
// ============================================
signupForm.addEventListener("submit", async (e) => {
  e.preventDefault(); // form ko automatically page reload karne se roakna
  errorBox.textContent = "";

  // Form ki values nikalna
  const name = document.getElementById("signup-name").value;
  const email = document.getElementById("signup-email").value;
  const password = document.getElementById("signup-password").value;

  try {
    // Firebase mein naya account banao (email + password se)
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user; // naya bana hua user object

    // Firestore database mein is student ka profile document bhi bana do
    // "students" collection ke andar, uski unique ID (user.uid) k naam se document
    await setDoc(doc(db, "students", user.uid), {
      name: name,
      email: email,
      createdAt: new Date().toISOString(),
    });

    // Signup successful -> dashboard page pe le jao
    window.location.href = "dashboard.html";
  } catch (error) {
    // Agar koi error aaye (e.g. email already in use, weak password)
    errorBox.textContent = "Signup Error: " + error.message;
  }
});

// ============================================
// STEP 4: LOGIN LOGIC
// ============================================
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorBox.textContent = "";

  const email = document.getElementById("login-email").value;
  const password = document.getElementById("login-password").value;

  try {
    await signInWithEmailAndPassword(auth, email, password);
    // Login successful -> dashboard pe bhej do
    window.location.href = "dashboard.html";
  } catch (error) {
    errorBox.textContent = "Login Error: " + error.message;
  }
});
