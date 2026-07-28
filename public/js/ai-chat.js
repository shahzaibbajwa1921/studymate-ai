// ============================================
// AI-CHAT.JS
// General AI chat - dashboard se direct AI se baat karne k liye
// Ab har chat Firestore mein save hoti hai, taake baad mein wapas
// khol k continue ki ja sake
// ============================================

import { auth, db } from "./firebase-config.js";
import {
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const BACKEND_URL = "https://studymate-ai-production-9def.up.railway.app";

let currentUser = null;

// Poori conversation yahan store hoti hai (taake AI ko purani baatein yaad rahein)
let conversation = [];

// Agar ye null hai to iska matlab abhi tak koi naya message nahi bheja gaya
// (isliye Firestore mein koi document nahi bana). Pehla message bhejte hi
// naya document ban jayega aur uski id yahan store ho jayegi
let currentChatId = null;

// ============================================
// HTML elements
// ============================================
const userEmailEl = document.getElementById("user-email");
const logoutBtn = document.getElementById("logout-btn");
const messagesContainer = document.getElementById("messages-container");
const chatInput = document.getElementById("chat-input");
const sendBtn = document.getElementById("send-btn");
const aiTyping = document.getElementById("ai-typing");
const newChatBtn = document.getElementById("new-chat-btn");
const chatsListEl = document.getElementById("chats-list");
const chatTitleEl = document.getElementById("chat-title");

const WELCOME_HTML = `
  <div class="msg ai-msg">
    <div class="msg-sender">🤖 AI</div>
    <div>Assalam-o-Alaikum! I'm your study assistant. Ask me anything—whether you need an explanation of a topic or help understanding a concept.</div>
  </div>
`;

// ============================================
// Login check + apni chats ki list load karna
// ============================================
onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }
  if (!user.emailVerified) {
    window.location.href = "verify-email.html";
    return;
  }

  currentUser = user;
  userEmailEl.textContent = user.email;

  // Sirf isi user ki chats, sabse nayi wali upar
  const chatsQuery = query(
    collection(db, "aiChats"),
    where("uid", "==", user.uid),
    orderBy("updatedAt", "desc")
  );

  onSnapshot(
    chatsQuery,
    (snapshot) => renderChatsList(snapshot.docs),
    (error) => {
      chatsListEl.innerHTML = `<p class="empty-text" style="color:#C24545;">Error: ${error.message}</p>`;
    }
  );
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});

// ============================================
// Chats ki list sidebar mein dikhana
// ============================================
function renderChatsList(docs) {
  if (docs.length === 0) {
    chatsListEl.innerHTML = `<p class="empty-text">No chats have been saved yet.</p>`;
    return;
  }

  chatsListEl.innerHTML = "";

  docs.forEach((docSnap) => {
    const chat = docSnap.data();
    const chatId = docSnap.id;

    const item = document.createElement("div");
    item.className = "note-item";
    if (chatId === currentChatId) item.classList.add("active");

    const dateText = chat.updatedAt?.toDate
      ? chat.updatedAt.toDate().toLocaleDateString()
      : "";

    item.innerHTML = `
      <div class="note-item-info">
        <div class="note-item-title chat-item-title">${escapeHtml(chat.title)}</div>
        <div class="note-item-date">${dateText}</div>
      </div>
      <button class="note-delete-btn" title="Delete chat">🗑️</button>
    `;

    item.addEventListener("click", () => loadChat(chatId, chat));

    const deleteBtn = item.querySelector(".note-delete-btn");
    deleteBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const confirmDelete = confirm(`Kya tum "${chat.title}" Are you sure you want to delete it?`);
      if (!confirmDelete) return;

      try {
        await deleteDoc(doc(db, "aiChats", chatId));
        // Agar yehi chat abhi khuli hui thi, to naya/khali chat pe wapas aana
        if (currentChatId === chatId) startNewChat();
      } catch (error) {
        alert("Error: " + error.message);
      }
    });

    chatsListEl.appendChild(item);
  });
}

// ============================================
// Kisi purani chat ko khol k continue karna
// ============================================
function loadChat(chatId, chatData) {
  currentChatId = chatId;
  conversation = chatData.messages || [];
  chatTitleEl.textContent = "🤖 " + chatData.title;

  messagesContainer.innerHTML = "";
  conversation.forEach((msg) => appendMessage(msg.role, msg.text));

  document.querySelectorAll(".note-item").forEach((el) => el.classList.remove("active"));
}

// ============================================
// Naya Chat shuru karna
// ============================================
newChatBtn.addEventListener("click", startNewChat);

function startNewChat() {
  currentChatId = null;
  conversation = [];
  chatTitleEl.textContent = "🤖 Chat with AI";
  messagesContainer.innerHTML = WELCOME_HTML;
  document.querySelectorAll(".note-item").forEach((el) => el.classList.remove("active"));
}

// ============================================
// Message send karna
// ============================================
sendBtn.addEventListener("click", sendMessage);
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendMessage();
});

async function sendMessage() {
  const text = chatInput.value.trim();
  if (!text) return;

  chatInput.value = "";

  appendMessage("user", text);
  conversation.push({ role: "user", text: text });

  aiTyping.classList.remove("hidden");

  try {
    const res = await fetch(`${BACKEND_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: conversation }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Something went wrong.");

    appendMessage("ai", data.answer);
    conversation.push({ role: "ai", text: data.answer });

    // Chat ko Firestore mein save/update karna
    await saveChatToFirestore();
  } catch (error) {
    appendMessage("ai", "❌ Error: " + error.message + " (Is the backend server running?)");
  } finally {
    aiTyping.classList.add("hidden");
  }
}

// ============================================
// Firestore mein chat save/update karna
// ============================================
async function saveChatToFirestore() {
  if (!currentChatId) {
    // Ye pehla message hai is chat mein - naya document banana hai
    // Title pehle user message se banate hain (40 characters tak)
    const firstUserMsg = conversation.find((m) => m.role === "user");
    const title = firstUserMsg
      ? firstUserMsg.text.slice(0, 40) + (firstUserMsg.text.length > 40 ? "..." : "")
      : "New Chat";

    const docRef = await addDoc(collection(db, "aiChats"), {
      uid: currentUser.uid,
      title: title,
      messages: conversation,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    currentChatId = docRef.id;
    chatTitleEl.textContent = "🤖 " + title;
  } else {
    // Pehle se maujood chat hai - bas update karna hai
    await updateDoc(doc(db, "aiChats", currentChatId), {
      messages: conversation,
      updatedAt: serverTimestamp(),
    });
  }
}

// ============================================
// Message ko screen pe dikhana
// ============================================
function appendMessage(role, text) {
  const div = document.createElement("div");

  if (role === "ai") {
    div.className = "msg ai-msg";
    div.innerHTML = `<div class="msg-sender">🤖 AI</div><div>${escapeHtml(text)}</div>`;
  } else {
    div.className = "msg user-msg own-msg";
    div.innerHTML = `<div>${escapeHtml(text)}</div>`;
  }

  messagesContainer.appendChild(div);
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}