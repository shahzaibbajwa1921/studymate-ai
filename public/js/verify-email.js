// ============================================
// VERIFY-EMAIL.JS
// ============================================

import { auth } from "./firebase-config.js";
import {
  onAuthStateChanged,
  sendEmailVerification,
  signOut,
  reload,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const userEmailDisplay = document.getElementById("user-email-display");
const refreshBtn = document.getElementById("refresh-btn");
const resendBtn = document.getElementById("resend-btn");
const logoutBtn = document.getElementById("logout-btn");
const statusMsg = document.getElementById("status-msg");

let currentUser = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    // Login hi nahi hai
    window.location.href = "index.html";
    return;
  }

  currentUser = user;
  userEmailDisplay.textContent = user.email;

  // Agar pehle se hi verified hai (e.g. link pe click kar k wapas aaya),
  // seedha dashboard bhej do
  if (user.emailVerified) {
    window.location.href = "dashboard.html";
  }
});

// "Maine verify kar liya" - Firebase se latest status dobara mangwana
refreshBtn.addEventListener("click", async () => {
  statusMsg.textContent = "Checking...";

  try {
    // reload() Firebase se is user ki latest info wapas mangwata hai
    await reload(currentUser);

    if (currentUser.emailVerified) {
      statusMsg.textContent = "✅ Verified! Redirecting to dashboard...";
      setTimeout(() => (window.location.href = "dashboard.html"), 1000);
    } else {
      statusMsg.textContent = "❌ Not verified yet. Check your email and click the link.";
    }
  } catch (error) {
    statusMsg.textContent = "Error: " + error.message;
  }
});

// Verification email dobara bhejna
resendBtn.addEventListener("click", async () => {
  statusMsg.textContent = "Sending...";

  try {
    await sendEmailVerification(currentUser);
    statusMsg.textContent = "✅ Email sent again!";
  } catch (error) {
    statusMsg.textContent = "Error: " + error.message;
  }
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});