// ============================================
// GROUPS.JS
// Ye file group banane, join karne, real-time chat, aur ab
// admin/member management ka poora logic sambhalti hai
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
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  query,
  where,
  orderBy,
  onSnapshot,
  getDocs,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const BACKEND_URL = "https://studymate-ai-production-fc84.up.railway.app";

let currentUser = null;
let currentUserName = ""; // ab ye asal "Full Name" hogi (signup wali), email nahi
let activeGroupId = null;
let activeGroupName = "";
let activeGroupData = null; // group ka poora document (members, admins, code) - live update hota rehta hai
let unsubscribeMessages = null;
let unsubscribeActiveGroup = null;
let myNotes = [];

// ============================================
// HTML elements
// ============================================
const userEmailEl = document.getElementById("user-email");
const logoutBtn = document.getElementById("logout-btn");

const newGroupNameInput = document.getElementById("new-group-name");
const createGroupBtn = document.getElementById("create-group-btn");
const joinGroupNameInput = document.getElementById("join-group-name");
const joinGroupCodeInput = document.getElementById("join-group-code");
const joinGroupBtn = document.getElementById("join-group-btn");
const groupStatus = document.getElementById("group-status");
const groupsListEl = document.getElementById("groups-list");

const chatEmpty = document.getElementById("chat-empty");
const chatWindow = document.getElementById("chat-window");
const chatGroupName = document.getElementById("chat-group-name");
const messagesContainer = document.getElementById("messages-container");

const chatInput = document.getElementById("chat-input");
const askAiToggle = document.getElementById("ask-ai-toggle");
const sendBtn = document.getElementById("send-btn");

const shareNoteBtn = document.getElementById("share-note-btn");
const shareNoteModal = document.getElementById("share-note-modal");
const shareNoteList = document.getElementById("share-note-list");
const closeModalBtn = document.getElementById("close-modal-btn");

const membersBtn = document.getElementById("members-btn");
const membersModal = document.getElementById("members-modal");
const closeMembersModalBtn = document.getElementById("close-members-modal-btn");
const groupCodeSection = document.getElementById("group-code-section");
const modalGroupCode = document.getElementById("modal-group-code");
const regenerateCodeBtn = document.getElementById("regenerate-code-btn");
const membersListEl = document.getElementById("members-list");
const leaveGroupBtn = document.getElementById("leave-group-btn");
const deleteGroupBtn = document.getElementById("delete-group-btn");

// Members k naam cache karne k liye (uid -> name), taake baar baar fetch na karna pade
const nameCache = {};

// ============================================
// Login check + apna Full Name load karna + groups/notes load karna
// ============================================
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }

  currentUser = user;
  userEmailEl.textContent = user.email;

  // Signup k waqt jo "Full Name" save ki thi, wo Firestore se nikalna
  // (email ki bajaye chat mein yehi naam dikhega)
  try {
    const studentDoc = await getDoc(doc(db, "students", user.uid));
    currentUserName = studentDoc.exists() && studentDoc.data().name
      ? studentDoc.data().name
      : user.email.split("@")[0]; // fallback agar naam na mile
  } catch (error) {
    currentUserName = user.email.split("@")[0];
  }
  nameCache[user.uid] = currentUserName;

  // "members" array field mein current user ka uid maujood ho, aise saare groups dhoondo
  const groupsQuery = query(
    collection(db, "groups"),
    where("members", "array-contains", user.uid)
  );

  onSnapshot(
    groupsQuery,
    (snapshot) => renderGroupsList(snapshot.docs),
    (error) => {
      groupsListEl.innerHTML = `<p class="empty-text" style="color:#C24545;">Error: ${error.message}</p>`;
    }
  );

  const notesQuery = query(collection(db, "notes"), where("uid", "==", user.uid));
  onSnapshot(notesQuery, (snapshot) => {
    myNotes = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});

// ============================================
// Group create karna (banane wala pehla admin hota hai)
// ============================================
createGroupBtn.addEventListener("click", async () => {
  const name = newGroupNameInput.value.trim();
  if (!name) {
    groupStatus.textContent = "Group ka naam likho.";
    return;
  }

  const code = generateGroupCode();

  try {
    await addDoc(collection(db, "groups"), {
      name: name,
      code: code,
      createdBy: currentUser.uid,
      members: [currentUser.uid],
      admins: [currentUser.uid], // banane wala automatically admin hai
      createdAt: serverTimestamp(),
    });

    groupStatus.textContent = `✅ Group ban gaya! Code: ${code}`;
    newGroupNameInput.value = "";
  } catch (error) {
    groupStatus.textContent = "Error: " + error.message;
  }
});

function generateGroupCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// ============================================
// Group join karna (ab naam AUR code dono chahiye)
// ============================================
joinGroupBtn.addEventListener("click", async () => {
  const name = joinGroupNameInput.value.trim();
  const code = joinGroupCodeInput.value.trim().toUpperCase();

  if (!name || !code) {
    groupStatus.textContent = "Group ka naam aur code dono likhna zaroori hai.";
    return;
  }

  try {
    const q = query(
      collection(db, "groups"),
      where("name", "==", name),
      where("code", "==", code)
    );
    const snapshot = await getDocs(q);

    if (snapshot.empty) {
      groupStatus.textContent = "❌ Naam ya code galat hai — dono match nahi hue.";
      return;
    }

    const groupDoc = snapshot.docs[0];

    await updateDoc(doc(db, "groups", groupDoc.id), {
      members: arrayUnion(currentUser.uid),
    });

    groupStatus.textContent = `✅ "${groupDoc.data().name}" join kar liya!`;
    joinGroupNameInput.value = "";
    joinGroupCodeInput.value = "";
  } catch (error) {
    groupStatus.textContent = "Error: " + error.message;
  }
});

// ============================================
// Groups ki list screen pe dikhana
// ============================================
function renderGroupsList(docs) {
  if (docs.length === 0) {
    groupsListEl.innerHTML = `<p class="empty-text">Abhi tak koi group nahi.</p>`;
    return;
  }

  groupsListEl.innerHTML = "";
  docs.forEach((docSnap) => {
    const group = docSnap.data();
    const isAdmin = group.admins && group.admins.includes(currentUser.uid);

    const item = document.createElement("div");
    item.className = "note-item";
    if (docSnap.id === activeGroupId) item.classList.add("active");

    item.innerHTML = `
      <div class="note-item-info">
        <div class="note-item-title">${escapeHtml(group.name)} ${isAdmin ? '<span class="admin-badge">Admin</span>' : ""}</div>
        <div class="note-item-date">${group.members.length} member(s)</div>
      </div>
    `;

    item.addEventListener("click", () => openGroup(docSnap.id, group.name));
    groupsListEl.appendChild(item);
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function isCurrentUserAdmin() {
  return !!(activeGroupData && activeGroupData.admins && activeGroupData.admins.includes(currentUser.uid));
}

// ============================================
// Kisi group ko open karna
// ============================================
function openGroup(groupId, groupName) {
  if (localStream) {
    leaveVoiceCall();
  }

  activeGroupId = groupId;
  activeGroupName = groupName;

  chatEmpty.classList.add("hidden");
  chatWindow.classList.remove("hidden");
  chatGroupName.textContent = groupName;

  if (unsubscribeMessages) unsubscribeMessages();
  if (unsubscribeActiveGroup) unsubscribeActiveGroup();

  // Is group k document ko real-time track karna
  // (members/admins/code change hote hi humein pata chal jaye)
  unsubscribeActiveGroup = onSnapshot(doc(db, "groups", groupId), (docSnap) => {
    if (!docSnap.exists()) {
      // Group delete ho chuka hai
      alert("Ye group delete ho chuka hai.");
      resetChatToEmpty();
      return;
    }

    const data = docSnap.data();

    if (!data.members.includes(currentUser.uid)) {
      // Humein kisi ne group se remove kar diya hai
      alert("Tumhe is group se remove kar diya gaya hai.");
      resetChatToEmpty();
      return;
    }

    activeGroupData = data;
  });

  const messagesQuery = query(
    collection(db, "groups", groupId, "messages"),
    orderBy("createdAt", "asc")
  );

  unsubscribeMessages = onSnapshot(messagesQuery, (snapshot) => {
    renderMessages(snapshot.docs);
  });

  document.querySelectorAll(".note-item").forEach((el) => el.classList.remove("active"));
}

// Chat window ko band kar k "koi group select nahi" wali state pe wapas laana
function resetChatToEmpty() {
  if (unsubscribeMessages) unsubscribeMessages();
  if (unsubscribeActiveGroup) unsubscribeActiveGroup();
  activeGroupId = null;
  activeGroupData = null;
  chatWindow.classList.add("hidden");
  chatEmpty.classList.remove("hidden");
  membersModal.classList.add("hidden");
}

// ============================================
// Messages screen pe render karna
// ============================================
function renderMessages(docs) {
  messagesContainer.innerHTML = "";

  docs.forEach((docSnap) => {
    const msg = docSnap.data();
    const div = document.createElement("div");

    if (msg.type === "ai") {
      div.className = "msg ai-msg";
      div.innerHTML = `<div class="msg-sender">🤖 AI</div><div>${escapeHtml(msg.text)}</div>`;
    } else if (msg.type === "note") {
      div.className = "msg note-msg";
      div.innerHTML = `
        <div class="msg-sender">${escapeHtml(msg.senderName)} shared a note</div>
        <div class="note-title">📎 ${escapeHtml(msg.noteTitle)}</div>
        <div class="note-text">${escapeHtml(msg.text)}</div>
      `;
    } else {
      // Normal user message - senderName ab hamesha "Full Name" hoti hai (email nahi)
      const isOwn = msg.senderUid === currentUser.uid;
      div.className = "msg user-msg" + (isOwn ? " own-msg" : "");
      div.innerHTML = `<div class="msg-sender">${escapeHtml(msg.senderName)}</div><div>${escapeHtml(msg.text)}</div>`;
    }

    messagesContainer.appendChild(div);
  });

  messagesContainer.scrollTop = messagesContainer.scrollHeight;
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
  if (!text || !activeGroupId) return;

  chatInput.value = "";

  const messagesRef = collection(db, "groups", activeGroupId, "messages");

  await addDoc(messagesRef, {
    type: "user",
    senderUid: currentUser.uid,
    senderName: currentUserName, // Full Name, email nahi
    text: text,
    createdAt: serverTimestamp(),
  });

  if (askAiToggle.checked) {
    try {
      const res = await fetch(`${BACKEND_URL}/api/ask-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      await addDoc(messagesRef, {
        type: "ai",
        text: data.answer,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      alert("AI Error: " + error.message + "\n\nKya backend (npm start) chal raha hai?");
    }
  }
}

// ============================================
// "Share a Note" popup
// ============================================
shareNoteBtn.addEventListener("click", () => {
  if (myNotes.length === 0) {
    shareNoteList.innerHTML = `<p class="empty-text">Tumhare paas koi saved note nahi hai. Pehle "My Notes" mein note save karo.</p>`;
  } else {
    shareNoteList.innerHTML = "";
    myNotes.forEach((note) => {
      const item = document.createElement("div");
      item.className = "share-note-item";
      item.textContent = note.title;
      item.addEventListener("click", () => shareNoteToGroup(note));
      shareNoteList.appendChild(item);
    });
  }
  shareNoteModal.classList.remove("hidden");
});

closeModalBtn.addEventListener("click", () => {
  shareNoteModal.classList.add("hidden");
});

async function shareNoteToGroup(note) {
  if (!activeGroupId) return;

  const messagesRef = collection(db, "groups", activeGroupId, "messages");
  await addDoc(messagesRef, {
    type: "note",
    senderUid: currentUser.uid,
    senderName: currentUserName,
    noteTitle: note.title,
    text: note.text,
    createdAt: serverTimestamp(),
  });

  shareNoteModal.classList.add("hidden");
}

// ============================================
// MEMBERS MODAL: list, roles, admin controls, leave/delete group
// ============================================
membersBtn.addEventListener("click", async () => {
  if (!activeGroupId || !activeGroupData) return;
  await renderMembersModal();
  membersModal.classList.remove("hidden");
});

closeMembersModalBtn.addEventListener("click", () => {
  membersModal.classList.add("hidden");
});

async function renderMembersModal() {
  const isAdmin = isCurrentUserAdmin();

  // Group code sirf admin ko dikhana
  if (isAdmin) {
    groupCodeSection.classList.remove("hidden");
    modalGroupCode.textContent = activeGroupData.code;
  } else {
    groupCodeSection.classList.add("hidden");
  }

  // "Delete Group" button sirf admin ko dikhana
  deleteGroupBtn.classList.toggle("hidden", !isAdmin);

  // Har member ka naam nikalna (agar cache mein nahi hai to Firestore se fetch karna)
  membersListEl.innerHTML = `<p class="empty-text">Load ho raha hai...</p>`;

  const members = activeGroupData.members;
  const admins = activeGroupData.admins || [];

  await Promise.all(
    members.map(async (uid) => {
      if (!nameCache[uid]) {
        try {
          const snap = await getDoc(doc(db, "students", uid));
          nameCache[uid] = snap.exists() && snap.data().name ? snap.data().name : "Unknown Student";
        } catch (error) {
          nameCache[uid] = "Unknown Student";
        }
      }
    })
  );

  membersListEl.innerHTML = "";

  members.forEach((uid) => {
    const isThisAdmin = admins.includes(uid);
    const isSelf = uid === currentUser.uid;

    const row = document.createElement("div");
    row.className = "member-row";

    let actionsHtml = "";
    // Sirf admin ko doosron pe actions dikhna (khud pe nahi)
    if (isAdmin && !isSelf) {
      if (!isThisAdmin) {
        actionsHtml += `<button class="member-action-btn" data-action="make-admin" data-uid="${uid}">👑 Make Admin</button>`;
      }
      actionsHtml += `<button class="member-action-btn danger" data-action="remove" data-uid="${uid}">❌ Remove</button>`;
    }

    row.innerHTML = `
      <div class="member-name-wrap">
        <span class="member-name">${escapeHtml(nameCache[uid])}${isSelf ? " (Tum)" : ""}</span>
        ${isThisAdmin ? '<span class="admin-badge">Admin</span>' : ""}
      </div>
      <div class="member-actions">${actionsHtml}</div>
    `;

    membersListEl.appendChild(row);
  });

  // Action buttons (Make Admin / Remove) k click handlers
  membersListEl.querySelectorAll(".member-action-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.action;
      const uid = btn.dataset.uid;
      if (action === "make-admin") makeAdmin(uid);
      else if (action === "remove") removeMember(uid);
    });
  });
}

// ============================================
// Kisi member ko admin banana
// ============================================
async function makeAdmin(uid) {
  if (!isCurrentUserAdmin()) return;

  try {
    await updateDoc(doc(db, "groups", activeGroupId), {
      admins: arrayUnion(uid),
    });
    await renderMembersModal(); // list turant refresh karna
  } catch (error) {
    alert("Error: " + error.message);
  }
}

// ============================================
// Kisi member ko group se remove karna (admin-only)
// ============================================
async function removeMember(uid) {
  if (!isCurrentUserAdmin()) return;

  const name = nameCache[uid] || "is member";
  const confirmRemove = confirm(`Kya tum ${name} ko group se remove karna chahte ho?`);
  if (!confirmRemove) return;

  try {
    await updateDoc(doc(db, "groups", activeGroupId), {
      members: arrayRemove(uid),
      admins: arrayRemove(uid), // agar admin tha to wo bhi hata dena
    });
    await renderMembersModal();
  } catch (error) {
    alert("Error: " + error.message);
  }
}

// ============================================
// Group join code regenerate karna (admin-only)
// ============================================
regenerateCodeBtn.addEventListener("click", async () => {
  if (!isCurrentUserAdmin()) return;

  const confirmRegenerate = confirm("Naya code banane se purana code kaam karna band kar dega. Continue karein?");
  if (!confirmRegenerate) return;

  const newCode = generateGroupCode();

  try {
    await updateDoc(doc(db, "groups", activeGroupId), { code: newCode });
    modalGroupCode.textContent = newCode;
  } catch (error) {
    alert("Error: " + error.message);
  }
});

// ============================================
// Group leave karna
// ============================================
leaveGroupBtn.addEventListener("click", async () => {
  if (!activeGroupData) return;

  const isAdmin = isCurrentUserAdmin();
  const totalMembers = activeGroupData.members.length;
  const totalAdmins = (activeGroupData.admins || []).length;

  // Agar akela member hai (aur admin bhi), to "leave" ka koi matlab nahi -
  // usay "Delete Group" use karna chahiye
  if (totalMembers === 1) {
    alert("Tum group k akele member ho. Group chhodne k liye 'Delete Group' use karo.");
    return;
  }

  // Agar sirf ek admin hai aur wahi leave karna chahta hai, to pehle kisi
  // aur ko admin banana zaroori hai
  if (isAdmin && totalAdmins === 1) {
    alert("Tum group k akele admin ho. Leave karne se pehle kisi aur member ko admin banao.");
    return;
  }

  const confirmLeave = confirm("Kya tum is group ko chhodna chahte ho?");
  if (!confirmLeave) return;

  try {
    await updateDoc(doc(db, "groups", activeGroupId), {
      members: arrayRemove(currentUser.uid),
      admins: arrayRemove(currentUser.uid),
    });

    membersModal.classList.add("hidden");
    resetChatToEmpty();
  } catch (error) {
    alert("Error: " + error.message);
  }
});

// ============================================
// Poora group delete karna (admin-only)
// ============================================
deleteGroupBtn.addEventListener("click", async () => {
  if (!isCurrentUserAdmin()) return;

  const confirmDelete = confirm(
    `Kya tum "${activeGroupName}" poori tarah delete karna chahte ho? Saare messages aur data permanently mit jayega — ye wapas nahi ho sakta.`
  );
  if (!confirmDelete) return;

  try {
    // Firestore mein sub-collections khud-ba-khud delete nahi hoti,
    // isliye messages, callParticipants, callSignals ko manually delete karna hoga
    await deleteAllDocsInSubcollection("messages");
    await deleteAllDocsInSubcollection("callParticipants");
    await deleteAllDocsInSubcollection("callSignals");

    // Ab group ka main document delete karna
    await deleteDoc(doc(db, "groups", activeGroupId));

    membersModal.classList.add("hidden");
    resetChatToEmpty();
  } catch (error) {
    alert("Error: " + error.message);
  }
});

async function deleteAllDocsInSubcollection(subcollectionName) {
  const snap = await getDocs(collection(db, "groups", activeGroupId, subcollectionName));
  const deletions = snap.docs.map((d) => deleteDoc(d.ref));
  await Promise.all(deletions);
}

// ============================================
// LIVE VOICE CALL (WebRTC)
// ============================================
// Basic idea: har do students k beech ek "direct" audio connection banta hai
// (isay "mesh network" kehte hain - chhote groups k liye theek hai).
// Firestore ka istemal sirf "signaling" k liye hota hai — matlab dono taraf
// ek doosre ka connection-info exchange karne k liye (offer/answer/candidates).
// Asal audio Firestore se nahi jati, seedha browser-to-browser jati hai.
// Ye feature Firebase Storage/Blaze use NAHI karta, free plan pe chalta hai.

const joinCallBtn = document.getElementById("join-call-btn");
const leaveCallBtn = document.getElementById("leave-call-btn");
const callParticipantsEl = document.getElementById("call-participants");

const ICE_SERVERS = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

let localStream = null;
let peerConnections = {};
let audioElements = {};
let pendingCandidates = {};
let unsubscribeCallParticipants = null;
let unsubscribeCallSignals = null;

joinCallBtn.addEventListener("click", async () => {
  if (!activeGroupId) {
    alert("Pehle koi group select karo.");
    return;
  }
  await joinVoiceCall();
});

leaveCallBtn.addEventListener("click", async () => {
  await leaveVoiceCall();
});

async function joinVoiceCall() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    alert("Microphone permission nahi mili: " + error.message);
    return;
  }

  joinCallBtn.classList.add("hidden");
  leaveCallBtn.classList.remove("hidden");

  const participantsRef = collection(db, "groups", activeGroupId, "callParticipants");
  const signalsRef = collection(db, "groups", activeGroupId, "callSignals");

  const existingSnap = await getDocs(participantsRef);
  const existingUids = existingSnap.docs.map((d) => d.id).filter((uid) => uid !== currentUser.uid);

  await setDoc(doc(db, "groups", activeGroupId, "callParticipants", currentUser.uid), {
    name: currentUserName,
    joinedAt: serverTimestamp(),
  });

  for (const uid of existingUids) {
    await createPeerConnection(uid, true);
  }

  unsubscribeCallParticipants = onSnapshot(participantsRef, (snapshot) => {
    renderCallParticipants(snapshot.docs);
  });

  const mySignalsQuery = query(signalsRef, where("to", "==", currentUser.uid));
  unsubscribeCallSignals = onSnapshot(mySignalsQuery, (snapshot) => {
    snapshot.docChanges().forEach((change) => {
      if (change.type === "added") {
        handleSignal(change.doc.data());
      }
    });
  });
}

async function createPeerConnection(remoteUid, isCaller) {
  if (peerConnections[remoteUid]) return peerConnections[remoteUid];

  const pc = new RTCPeerConnection(ICE_SERVERS);
  peerConnections[remoteUid] = pc;

  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  pc.ontrack = (event) => {
    let audioEl = audioElements[remoteUid];
    if (!audioEl) {
      audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      audioElements[remoteUid] = audioEl;
      document.body.appendChild(audioEl);
    }
    audioEl.srcObject = event.streams[0];
  };

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      addDoc(collection(db, "groups", activeGroupId, "callSignals"), {
        from: currentUser.uid,
        to: remoteUid,
        type: "candidate",
        data: JSON.stringify(event.candidate),
        createdAt: serverTimestamp(),
      });
    }
  };

  if (isCaller) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await addDoc(collection(db, "groups", activeGroupId, "callSignals"), {
      from: currentUser.uid,
      to: remoteUid,
      type: "offer",
      data: JSON.stringify(offer),
      createdAt: serverTimestamp(),
    });
  }

  return pc;
}

async function handleSignal(signal) {
  const remoteUid = signal.from;

  if (signal.type === "offer") {
    const pc = await createPeerConnection(remoteUid, false);
    const offer = JSON.parse(signal.data);
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    await flushPendingCandidates(remoteUid);

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    await addDoc(collection(db, "groups", activeGroupId, "callSignals"), {
      from: currentUser.uid,
      to: remoteUid,
      type: "answer",
      data: JSON.stringify(answer),
      createdAt: serverTimestamp(),
    });
  } else if (signal.type === "answer") {
    const pc = peerConnections[remoteUid];
    if (pc) {
      const answer = JSON.parse(signal.data);
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      await flushPendingCandidates(remoteUid);
    }
  } else if (signal.type === "candidate") {
    const pc = peerConnections[remoteUid];
    const candidate = JSON.parse(signal.data);

    if (pc && pc.remoteDescription) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error("ICE candidate error:", err);
      }
    } else {
      if (!pendingCandidates[remoteUid]) pendingCandidates[remoteUid] = [];
      pendingCandidates[remoteUid].push(candidate);
    }
  }
}

async function flushPendingCandidates(remoteUid) {
  const pc = peerConnections[remoteUid];
  if (pc && pendingCandidates[remoteUid]) {
    for (const candidate of pendingCandidates[remoteUid]) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error("ICE candidate error:", err);
      }
    }
    pendingCandidates[remoteUid] = [];
  }
}

function renderCallParticipants(docs) {
  callParticipantsEl.innerHTML = "";
  docs.forEach((docSnap) => {
    const data = docSnap.data();
    const chip = document.createElement("span");
    chip.className = "call-participant-chip";
    chip.textContent = "🎙️ " + data.name;
    callParticipantsEl.appendChild(chip);
  });
}

async function leaveVoiceCall() {
  Object.values(peerConnections).forEach((pc) => pc.close());
  peerConnections = {};
  pendingCandidates = {};

  if (localStream) {
    localStream.getTracks().forEach((track) => track.stop());
    localStream = null;
  }

  Object.values(audioElements).forEach((el) => el.remove());
  audioElements = {};

  if (unsubscribeCallParticipants) unsubscribeCallParticipants();
  if (unsubscribeCallSignals) unsubscribeCallSignals();

  if (activeGroupId && currentUser) {
    try {
      await deleteDoc(doc(db, "groups", activeGroupId, "callParticipants", currentUser.uid));
    } catch (err) {
      console.error("Leave call cleanup error:", err);
    }
  }

  joinCallBtn.classList.remove("hidden");
  leaveCallBtn.classList.add("hidden");
  callParticipantsEl.innerHTML = "";
}

window.addEventListener("beforeunload", () => {
  if (localStream) leaveVoiceCall();
});