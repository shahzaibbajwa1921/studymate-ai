// ============================================
// NOTES.JS
// Is file ka kaam:
// 1) Login check karna (agar login nahi to wapas bhej dena)
// 2) Note save karna Firestore mein (sirf isi student k account se linked)
// 3) Sirf isi student k notes list mein dikhana
// 4) Backend (Node.js server) ko call kar k Simplify / Quiz karwana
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
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Backend server ka address
// ⚠️ DEPLOY karte waqt is line ko apne Render URL se replace karna:
// const BACKEND_URL = "https://tumhara-app-name.onrender.com";
const BACKEND_URL = "https://studymate-ai-production-9def.up.railway.app";

// Is variable mein hum currently logged-in user ki id (uid) store karenge
let currentUser = null;

// Is variable mein hum currently select ki hui note ka text rakhenge
// (taake Simplify/Quiz button pata laga sake kis note pe kaam karna hai)
let activeNoteText = "";
let activeNoteId = null;
let activeNoteTitle = "";

// Quiz k answers check karne k liye is mein quiz data rakhenge
let currentQuizData = null;
let currentQuizType = "mcq"; // "mcq" ya "short"

// ============================================
// STEP 1: HTML elements pakadna
// ============================================
const userEmailEl = document.getElementById("user-email");
const logoutBtn = document.getElementById("logout-btn");

const noteTitleInput = document.getElementById("note-title");
const noteTextInput = document.getElementById("note-text");
const saveNoteBtn = document.getElementById("save-note-btn");
const saveStatus = document.getElementById("save-status");
const fileUploadInput = document.getElementById("file-upload");
const uploadStatus = document.getElementById("upload-status");

const notesListEl = document.getElementById("notes-list");
const activeNoteTitleEl = document.getElementById("active-note-title");
const noteContentBox = document.getElementById("note-content-box");
const noteContentText = document.getElementById("note-content-text");

const simplifyBtn = document.getElementById("simplify-btn");
const quizBtn = document.getElementById("quiz-btn");
const aiLoading = document.getElementById("ai-loading");

const simplifiedResult = document.getElementById("simplified-result");
const simplifiedText = document.getElementById("simplified-text");
const saveSimplifiedBtn = document.getElementById("save-simplified-btn");
const saveSimplifiedStatus = document.getElementById("save-simplified-status");

const quizResult = document.getElementById("quiz-result");
const quizContainer = document.getElementById("quiz-container");
const checkQuizBtn = document.getElementById("check-quiz-btn");
const quizScore = document.getElementById("quiz-score");

// ============================================
// STEP 2: Login check + user ki apni notes list load karna
// ============================================
onAuthStateChanged(auth, (user) => {
  if (!user) {
    // Agar koi login nahi hai to wapas login page pe bhej do
    window.location.href = "index.html";
    return;
  }

  if (!user.emailVerified) {
    window.location.href = "verify-email.html";
    return;
  }

  currentUser = user;
  userEmailEl.textContent = user.email;

  // Sirf isi user k notes fetch karne k liye query:
  // "students_notes" collection mein sirf wo documents jinka uid == current user ka uid ho
  const notesQuery = query(
    collection(db, "notes"),
    where("uid", "==", user.uid),
    orderBy("createdAt", "desc")
  );

  // onSnapshot = real-time listener. Jab bhi Firestore mein data change ho
  // (naya note add ho), ye function automatically dobara chalta hai
  onSnapshot(
    notesQuery,
    (snapshot) => {
      renderNotesList(snapshot.docs);
    },
    (error) => {
      // Agar Firestore se koi error aaye (e.g. missing index), ab ye chup nahi rahega
      console.error("Notes list error:", error);
      notesListEl.innerHTML = `<p class="empty-text" style="color:#C24545;">Error: ${error.message}</p>`;
    }
  );
});

// ============================================
// STEP 3: Logout
// ============================================
logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});

// ============================================
// STEP 3.5: PDF / Image se text extract karna
// ============================================

// pdf.js ko batana ki worker file kahan se load karni hai (zaroori hai)
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

fileUploadInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  // Agar title khali hai to file k naam se auto-fill kar dete hain
  if (!noteTitleInput.value.trim()) {
    noteTitleInput.value = file.name.replace(/\.[^/.]+$/, ""); // extension hata dena
  }

  try {
    let extractedText = "";
    const fileName = file.name.toLowerCase();

    if (file.type === "application/pdf" || fileName.endsWith(".pdf")) {
      uploadStatus.textContent = "📄 Extracting text from PDF...";
      extractedText = await extractTextFromPDF(file);
    } else if (fileName.endsWith(".docx")) {
      uploadStatus.textContent = "📃 Extracting text from Word document...";
      extractedText = await extractTextFromDocx(file);
    } else if (fileName.endsWith(".pptx")) {
      uploadStatus.textContent = "📊 Extracting text from PowerPoint slides...";
      extractedText = await extractTextFromPPTX(file);
    } else if (file.type.startsWith("image/")) {
      uploadStatus.textContent = "🔍 Recognizing text from the image (this may take a little time)...";
      extractedText = await extractTextFromImage(file);
    } else {
      uploadStatus.textContent = "❌ Only PDF, Word (.docx), PowerPoint (.pptx), or Image (JPG/PNG) files are supported.";
      return;
    }

    if (!extractedText.trim()) {
      uploadStatus.textContent = "⚠️ No text was found in this file. Please type it manually.";
      return;
    }

    // Extracted text ko textarea mein daal dena (agar pehle se kuch likha hai to uske baad add karna)
    noteTextInput.value = noteTextInput.value
      ? noteTextInput.value + "\n\n" + extractedText
      : extractedText;

    uploadStatus.textContent = "✅ Text extracted successfully! Check it below and edit if needed.";
  } catch (error) {
    console.error(error);
    uploadStatus.textContent = "❌ Error: " + error.message;
  }
});

// PDF file se text nikalne wala function
async function extractTextFromPDF(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  let fullText = "";
  // Har page se text nikal k jama karte hain
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const pageText = content.items.map((item) => item.str).join(" ");
    fullText += pageText + "\n\n";
  }

  return fullText.trim();
}

// Word (.docx) file se text nikalne wala function
async function extractTextFromDocx(file) {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value.trim();
}

// PowerPoint (.pptx) file se text nikalne wala function
// PPTX asal mein ek ZIP file hoti hai jisme har slide ek alag XML file hoti hai
// (ppt/slides/slide1.xml, slide2.xml, ...) — hum wahan se text nikal lete hain
async function extractTextFromPPTX(file) {
  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  // Slide files dhoondo aur unhe sahi order (1,2,3...) mein sort karo
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/)[1]);
      const numB = parseInt(b.match(/slide(\d+)\.xml/)[1]);
      return numA - numB;
    });

  let fullText = "";

  for (const slideFile of slideFiles) {
    const xmlContent = await zip.files[slideFile].async("text");

    // XML ko parse kar k sirf text wale hisse (<a:t> tags) nikalna
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlContent, "application/xml");
    const textNodes = xmlDoc.getElementsByTagName("a:t");

    let slideText = "";
    for (let i = 0; i < textNodes.length; i++) {
      slideText += textNodes[i].textContent + " ";
    }

    fullText += slideText.trim() + "\n\n";
  }

  return fullText.trim();
}

// Image se OCR k zariye text nikalne wala function
async function extractTextFromImage(file) {
  // Tesseract.recognize(file, language, options)
  const result = await Tesseract.recognize(file, "eng", {
    logger: (info) => {
      // Progress dikhana (0 se 1 tak) - taake student ko pata chale kaam ho raha hai
      if (info.status === "recognizing text") {
        const percent = Math.round(info.progress * 100);
        uploadStatus.textContent = `🔍 Recognizing text... ${percent}%`;
      }
    },
  });

  return result.data.text.trim();
}

// ============================================
// STEP 4: Note save karna
// ============================================
saveNoteBtn.addEventListener("click", async () => {
  const title = noteTitleInput.value.trim();
  const text = noteTextInput.value.trim();

  if (!title || !text) {
    saveStatus.textContent = "Both title and note are required.";
    return;
  }

  saveStatus.textContent = "Saving...";

  try {
    // "notes" collection mein naya document add kar rahe hain
    await addDoc(collection(db, "notes"), {
      uid: currentUser.uid,        // ye batata hai ye note kis student ka hai
      title: title,
      text: text,
      createdAt: serverTimestamp(),
    });

    saveStatus.textContent = "✅ Note saved successfully!";
    noteTitleInput.value = "";
    noteTextInput.value = "";

    setTimeout(() => (saveStatus.textContent = ""), 2500);
  } catch (error) {
    saveStatus.textContent = "Error: " + error.message;
  }
});

// ============================================
// STEP 5: Saved notes ki list screen pe dikhana
// ============================================
function renderNotesList(docs) {
  if (docs.length === 0) {
    notesListEl.innerHTML = `<p class="empty-text">No notes have been saved yet.</p>`;
    return;
  }

  // HTML string bana rahe hain har note k liye
  notesListEl.innerHTML = "";

  docs.forEach((docSnap) => {
    const note = docSnap.data();
    const noteId = docSnap.id;

    const item = document.createElement("div");
    item.className = "note-item";
    item.dataset.id = noteId;

    const dateText = note.createdAt?.toDate
      ? note.createdAt.toDate().toLocaleDateString()
      : "";

    item.innerHTML = `
      <div class="note-item-info">
        <div class="note-item-title">${escapeHtml(note.title)}</div>
        <div class="note-item-date">${dateText}</div>
      </div>
      <button class="note-delete-btn" title="Delete Note">🗑️</button>
    `;

    // Click karne pe is note ko "active" bana dena (AI actions k liye select karna)
    item.addEventListener("click", () => {
      selectNote(noteId, note.title, note.text, item);
    });

    // Delete button pe click ho to note delete karna
    // stopPropagation zaroori hai taake delete click, "select note" click ko trigger na kare
    const deleteBtn = item.querySelector(".note-delete-btn");
    deleteBtn.addEventListener("click", async (e) => {
      e.stopPropagation();

      const confirmDelete = confirm(`Kya tum "${note.title}" Are you sure you want to delete it? This action cannot be undone.`);
      if (!confirmDelete) return;

      try {
        await deleteDoc(doc(db, "notes", noteId));

        // Agar yehi note abhi "active" tha (select kiya hua), to panel reset kar do
        if (activeNoteId === noteId) {
          activeNoteId = null;
          activeNoteText = "";
          activeNoteTitleEl.textContent = "Select a note or save a new one.";
          noteContentBox.classList.add("hidden");
          simplifyBtn.disabled = true;
          quizBtn.disabled = true;
          simplifiedResult.classList.add("hidden");
          quizResult.classList.add("hidden");
        }
      } catch (error) {
        alert("An error occurred while deleting: " + error.message);
      }
    });

    notesListEl.appendChild(item);
  });
}

// XSS se bachne k liye simple escape function (user ka text HTML mein safely dikhane k liye)
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ============================================
// STEP 6: Note ko "select" karna (AI actions enable karna)
// ============================================
function selectNote(noteId, title, text, clickedItem) {
  activeNoteId = noteId;
  activeNoteText = text;
  activeNoteTitle = title;

  activeNoteTitleEl.textContent = "📖 " + title;

  // Note ka poora text read karne wale box mein dikhana
  noteContentText.textContent = text;
  noteContentBox.classList.remove("hidden");

  // AI buttons enable karna
  simplifyBtn.disabled = false;
  quizBtn.disabled = false;

  // Purane results chhupa dena (nayi note select hui hai)
  simplifiedResult.classList.add("hidden");
  quizResult.classList.add("hidden");

  // Visual highlight: sirf clicked wali note "active" dikhe
  document.querySelectorAll(".note-item").forEach((el) => el.classList.remove("active"));
  clickedItem.classList.add("active");
}

// ============================================
// STEP 7: Simplify Notes button
// ============================================
simplifyBtn.addEventListener("click", async () => {
  aiLoading.classList.remove("hidden");
  simplifiedResult.classList.add("hidden");
  quizResult.classList.add("hidden");

  try {
    const res = await fetch(`${BACKEND_URL}/api/simplify-notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: activeNoteText }),
    });

    const data = await res.json();

    if (!res.ok) throw new Error(data.error || "Something went wrong");

    simplifiedText.textContent = data.simplified;
    simplifiedResult.classList.remove("hidden");
    saveSimplifiedStatus.textContent = ""; // purana status message clear karna
  } catch (error) {
    alert("Error: " + error.message + "\n\nIs the backend server (npm start) running?");
  } finally {
    aiLoading.classList.add("hidden");
  }
});

// Simplified version ko ek naye, alag note k tor pe save karna
// (taake asal note bhi mehfooz rahe, aur easy-wording wala version bhi alag se mil jaye)
saveSimplifiedBtn.addEventListener("click", async () => {
  saveSimplifiedStatus.textContent = "Saving...";

  try {
    await addDoc(collection(db, "notes"), {
      uid: currentUser.uid,
      title: activeNoteTitle + " (Easy Wording)",
      text: simplifiedText.textContent,
      createdAt: serverTimestamp(),
    });

    saveSimplifiedStatus.textContent = "✅ New note saved! Check it in 'My Saved Notes'.";
    setTimeout(() => (saveSimplifiedStatus.textContent = ""), 3000);
  } catch (error) {
    saveSimplifiedStatus.textContent = "❌ Error: " + error.message;
  }
});

// ============================================
// STEP 8: Generate Quiz button
// ============================================
quizBtn.addEventListener("click", async () => {
  aiLoading.classList.remove("hidden");
  simplifiedResult.classList.add("hidden");
  quizResult.classList.add("hidden");

  // Kaunsa quiz type select kiya hai, wo radio buttons se pata karna
  const selectedType = document.querySelector('input[name="quiz-type"]:checked').value;
  currentQuizType = selectedType;

  try {
    const res = await fetch(`${BACKEND_URL}/api/generate-quiz`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: activeNoteText, type: selectedType }),
    });

    const data = await res.json();

    if (!res.ok) throw new Error(data.error || "Something went wrong");

    currentQuizData = data.quiz;
    renderQuiz(currentQuizData, currentQuizType);
    quizResult.classList.remove("hidden");
  } catch (error) {
    alert("Error: " + error.message + "\n\nIs the backend server (npm start) running?");
  } finally {
    aiLoading.classList.add("hidden");
  }
});

// ============================================
// STEP 9: Quiz ko screen pe render karna (MCQ ya Short Questions)
// ============================================
function renderQuiz(quiz, type) {
  quizContainer.innerHTML = "";
  quizScore.textContent = "";

  quiz.forEach((q, index) => {
    const qDiv = document.createElement("div");
    qDiv.className = "quiz-question";
    qDiv.dataset.index = index;

    const questionP = document.createElement("p");
    questionP.textContent = `${index + 1}. ${q.question}`;
    qDiv.appendChild(questionP);

    if (type === "short") {
      // Short-answer: ek textarea jahan student apna jawab likhega
      const textarea = document.createElement("textarea");
      textarea.className = "short-answer-input";
      textarea.rows = 2;
      textarea.placeholder = "Write your answer here...";
      textarea.dataset.index = index;
      qDiv.appendChild(textarea);

      // Feedback (correct/incorrect) baad mein yahan aayega
      const feedbackDiv = document.createElement("div");
      feedbackDiv.className = "answer-feedback-container";
      qDiv.appendChild(feedbackDiv);
    } else {
      // MCQ: options radio buttons
      q.options.forEach((option) => {
        const label = document.createElement("label");
        label.className = "quiz-option";
        label.innerHTML = `
          <input type="radio" name="question-${index}" value="${escapeHtml(option)}" />
          <span>${escapeHtml(option)}</span>
        `;
        qDiv.appendChild(label);
      });
    }

    quizContainer.appendChild(qDiv);
  });

  checkQuizBtn.classList.remove("hidden");
}

// ============================================
// STEP 10: "Check My Answers"
// ============================================
checkQuizBtn.addEventListener("click", async () => {
  if (currentQuizType === "short") {
    await checkShortAnswers();
  } else {
    checkMcqAnswers();
  }
});

// MCQ answers check karna (instant, AI ki zarurat nahi - options pehle se pata hain)
function checkMcqAnswers() {
  let correctCount = 0;

  // Chhoti mismatches (extra space, capital/small letters, punctuation) ignore karne k liye
  const normalize = (str) => (str || "").trim().toLowerCase().replace(/[.,!?]+$/, "");

  currentQuizData.forEach((q, index) => {
    const selected = document.querySelector(`input[name="question-${index}"]:checked`);
    const options = document.querySelectorAll(
      `.quiz-question[data-index="${index}"] .quiz-option`
    );

    let matchedCorrectOption = false;

    options.forEach((optionLabel) => {
      const input = optionLabel.querySelector("input");

      if (normalize(input.value) === normalize(q.correctAnswer)) {
        optionLabel.classList.add("correct"); // sahi jawab hamesha green
        matchedCorrectOption = true;
      } else if (selected && input.value === selected.value) {
        optionLabel.classList.add("incorrect"); // student ne galat select kiya
      }
    });

    // Fallback: agar options mein se koi bhi correctAnswer se match na hua
    // (AI ki wording thori alag thi), tab bhi sahi jawab neeche likh dete hain
    if (!matchedCorrectOption) {
      const qDiv = document.querySelector(`.quiz-question[data-index="${index}"]`);
      const note = document.createElement("p");
      note.style.cssText = "margin-top:8px; font-size:13px; color:var(--marker-teal); font-weight:600;";
      note.textContent = "✅ Correct Answer: " + q.correctAnswer;
      qDiv.appendChild(note);
    }

    if (selected && normalize(selected.value) === normalize(q.correctAnswer)) {
      correctCount++;
    }
  });

  quizScore.textContent = `Score: ${correctCount} / ${currentQuizData.length}`;
}

// Short-answer quiz ko AI se grade karwana
async function checkShortAnswers() {
  checkQuizBtn.disabled = true;
  checkQuizBtn.textContent = "Checking...";

  // Har question k liye student ka jawab uthana
  const items = currentQuizData.map((q, index) => {
    const textarea = document.querySelector(`.short-answer-input[data-index="${index}"]`);
    return {
      question: q.question,
      studentAnswer: textarea.value,
      modelAnswer: q.modelAnswer,
    };
  });

  try {
    const res = await fetch(`${BACKEND_URL}/api/grade-short-answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Grading failed.");

    let correctCount = 0;

    data.results.forEach((result, index) => {
      const qDiv = document.querySelector(`.quiz-question[data-index="${index}"]`);
      const feedbackContainer = qDiv.querySelector(".answer-feedback-container");
      const textarea = qDiv.querySelector(".short-answer-input");
      textarea.disabled = true; // check hone k baad edit na ho

      const feedbackDiv = document.createElement("div");
      feedbackDiv.className = "answer-feedback " + (result.isCorrect ? "correct" : "incorrect");

      if (result.isCorrect) {
        correctCount++;
        feedbackDiv.innerHTML = `
          <span class="feedback-label">✅ Correct Answer!</span>
          ${escapeHtml(result.correctAnswer)}
        `;
      } else {
        feedbackDiv.innerHTML = `
          <span class="feedback-label">❌ Incorrect / Incomplete — Correct Answer:</span>
          ${escapeHtml(result.correctAnswer)}
        `;
      }

      feedbackContainer.appendChild(feedbackDiv);
    });

    quizScore.textContent = `Score: ${correctCount} / ${currentQuizData.length}`;
  } catch (error) {
    alert("Error: " + error.message + "\n\nIs the backend server (npm start) running?");
  } finally {
    checkQuizBtn.disabled = false;
    checkQuizBtn.textContent = "Check My Answers";
  }
}