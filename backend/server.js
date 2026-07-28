// ============================================
// SERVER.JS — StudyMate AI Backend
// Ye chhota sa server 2 kaam karta hai:
// 1) Notes ka text le kar Gemini se "easy wording" banwana
// 2) Notes se Gemini k zariye Quiz banwana
// API key sirf yahan (server) pe hai, browser mein kabhi nahi jati — ye zaroori hai security k liye
// ============================================

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

// .env file se GEMINI_API_KEY load karna
dotenv.config();

const app = express();

// CORS: frontend (jo dusre port/live-server pe chal raha hai) ko is server se
// baat karne ki permission deta hai
// ⚠️ DEPLOY karte waqt neeche wali line ko is se replace karo taake sirf
// tumhari asal website is backend ko call kar sake:
// app.use(cors({ origin: "https://studymate-ai-55f9e.web.app" }));
app.use(cors());

// Incoming requests ka JSON body parse karna (bade notes k liye limit barha di hai)
app.use(express.json({ limit: "10mb" }));

// Gemini client banate hain, .env se key uthate hue
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// ============================================
// ROUTE 1: Notes ko easy wording mein convert karna
// ============================================
app.post("/api/simplify-notes", async (req, res) => {
  try {
    const { text } = req.body;

    if (!text || text.trim() === "") {
      return res.status(400).json({ error: "Notes ka text bhejna zaroori hai." });
    }

    // Prompt likh rahe hain — ye batata hai Gemini ko exactly kya karna hai
    const prompt = `You are a helpful study assistant for students.
Rewrite the following study notes using very simple, easy-to-understand language.
Keep every important fact and point — do NOT remove information, just simplify the wording.
Do not add any extra commentary, headings, or preamble. Just return the simplified notes directly.

Notes:
${text}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
    });

    res.json({ simplified: response.text });
  } catch (error) {
    console.error("Simplify error:", error);
    res.status(500).json({ error: "Notes simplify karte waqt masla aa gaya." });
  }
});

// ============================================
// ROUTE 2: Notes se Quiz generate karna
// ============================================
app.post("/api/generate-quiz", async (req, res) => {
  try {
    const { text, type = "mcq" } = req.body;

    if (!text || text.trim() === "") {
      return res.status(400).json({ error: "Notes ka text bhejna zaroori hai." });
    }

    let prompt;

    if (type === "short") {
      // Short-answer quiz: 5 questions, har ek k sath ek "model answer"
      // (ye model answer student ko nahi dikhta, sirf baad mein checking k liye use hota hai)
      prompt = `Based on the following study notes, create exactly 5 short-answer study questions to test a student's understanding.
For each question, also provide a clear, correct model answer (2-4 sentences).

Respond ONLY with valid JSON — no markdown, no explanation. Use exactly this format:
[
  {
    "question": "question text here",
    "modelAnswer": "the correct answer here"
  }
]

Notes:
${text}`;
    } else {
      // MCQ quiz: 10 questions
      prompt = `Based on the following study notes, create exactly 10 multiple-choice quiz questions to test a student's understanding.

Respond ONLY with valid JSON — no markdown formatting, no code fences, no explanation text before or after.
Use exactly this format:
[
  {
    "question": "question text here",
    "options": ["option A", "option B", "option C", "option D"],
    "correctAnswer": "option A"
  }
]

Notes:
${text}`;
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
    });

    let raw = response.text.trim();
    raw = raw.replace(/^```json\s*/i, "").replace(/^```\s*/, "").replace(/```$/, "").trim();

    const quiz = JSON.parse(raw);
    res.json({ quiz, type });
  } catch (error) {
    console.error("Quiz generation error:", error);
    res.status(500).json({ error: "Quiz banate waqt masla aa gaya." });
  }
});

// ============================================
// ROUTE 4: Short-answer quiz k jawabaat grade karna
// AI batayega: (a) jawab sahi hai ya nahi, (b) sahi/complete jawab kya hai
// ============================================
app.post("/api/grade-short-answers", async (req, res) => {
  try {
    const { items } = req.body; // [{ question, studentAnswer, modelAnswer }]

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Grade karne k liye answers bhejna zaroori hai." });
    }

    const itemsForPrompt = items.map((item, i) => ({
      index: i,
      question: item.question,
      studentAnswer: item.studentAnswer?.trim() || "(khali chhoda gaya)",
      modelAnswer: item.modelAnswer,
    }));

    const prompt = `You are grading a student's short-answer study quiz.
For each item below, compare the student's answer to the model (correct) answer.
Be reasonably lenient — accept answers that capture the correct key idea even if the wording is different.
If the student's answer is empty, missing, or clearly wrong, mark it incorrect.

Items:
${JSON.stringify(itemsForPrompt, null, 2)}

Respond ONLY with valid JSON (no markdown, no explanation) — an array in the SAME ORDER as the items, one object per item:
[
  {
    "isCorrect": true,
    "correctAnswer": "a clear, well-written correct answer for this question"
  }
]`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
    });

    let raw = response.text.trim();
    raw = raw.replace(/^```json\s*/i, "").replace(/^```\s*/, "").replace(/```$/, "").trim();

    const results = JSON.parse(raw);
    res.json({ results });
  } catch (error) {
    console.error("Grading error:", error);
    res.status(500).json({ error: "Answers grade karte waqt masla aa gaya." });
  }
});

// ============================================
// ROUTE 3: Group chat mein AI se general sawal poochna
// ============================================
app.post("/api/ask-ai", async (req, res) => {
  try {
    const { question, context } = req.body;

    if (!question || question.trim() === "") {
      return res.status(400).json({ error: "Sawal likhna zaroori hai." });
    }

    // "context" optional hai - agar group ne koi note share kiya ho to
    // us note k text ko bhi AI ko de sakte hain taake wo us se related jawab de sake
    const prompt = context
      ? `You are a helpful study assistant answering a student's question inside a group study chat.
Use the following shared notes as context if relevant:

${context}

Student's question: ${question}

Give a clear, helpful, and concise answer in simple language.`
      : `You are a helpful study assistant answering a student's question inside a group study chat.

Student's question: ${question}

Give a clear, helpful, and concise answer in simple language.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
    });

    res.json({ answer: response.text });
  } catch (error) {
    console.error("Ask AI error:", error);
    res.status(500).json({ error: "AI se jawab lete waqt masla aa gaya." });
  }
});

// ============================================
// ROUTE 5: General AI Chat (Dashboard k liye - seedha AI se baat karna)
// Ye multi-turn hai, matlab AI ko purani baatcheet bhi yaad rehti hai
// ============================================
app.post("/api/chat", async (req, res) => {
  try {
    const { messages } = req.body; // [{ role: "user" | "ai", text: "..." }]

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Messages bhejna zaroori hai." });
    }

    // Gemini ka format thora alag hai (role: "user" ya "model"), isliye convert karna
    const contents = messages.map((m) => ({
      role: m.role === "ai" ? "model" : "user",
      parts: [{ text: m.text }],
    }));

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: contents,
      config: {
        systemInstruction:
          "You are StudyMate AI, a friendly and helpful study assistant for students. Keep answers clear, concise, and easy to understand.",
      },
    });

    res.json({ answer: response.text });
  } catch (error) {
    console.error("Chat error:", error);
    res.status(500).json({ error: "AI se jawab lete waqt masla aa gaya." });
  }
});

// ============================================
// Server ko start karna
// ============================================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Backend server chal raha hai: http://localhost:${PORT}`);
});