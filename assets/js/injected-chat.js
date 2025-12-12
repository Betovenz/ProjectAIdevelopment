const API_KEY = window.GEMINI_CONFIG?.apiKey || "";
const DEFAULT_MODEL = window.GEMINI_CONFIG?.defaultModel || "gemini-2.5-flash";

const messagesEl = document.getElementById("messages");
const form = document.getElementById("chat-form");
const input = document.getElementById("user-input");
const sendBtn = document.getElementById("send-btn");
const attachBtn = document.getElementById("attach-btn");
const imageInput = document.getElementById("image-input");
const modelSelect = document.getElementById("model-select");
const attachmentPreview = document.getElementById("attachment-preview");

// state
let CURRENT_MODEL = modelSelect?.value || DEFAULT_MODEL;
let history = [];               // Gemini contents history
let pendingImages = [];         // [{data, mimeType, name}]

// ---------- model change ----------
modelSelect?.addEventListener("change", () => {
  CURRENT_MODEL = modelSelect.value;
  history = [];
  messagesEl.innerHTML = "";
});

// ---------- attachments ----------
attachBtn?.addEventListener("click", () => imageInput?.click());

imageInput?.addEventListener("change", (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  Promise.all(files.map(readFileAsBase64))
    .then((items) => {
      pendingImages.push(...items);
      renderAttachmentPreview();
      imageInput.value = ""; // เลือกไฟล์เดิมซ้ำได้
    })
    .catch((err) => {
      console.error(err);
      alert("อ่านไฟล์รูปไม่สำเร็จ");
      imageInput.value = "";
    });
});

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("FileReader error"));
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.split(",")[1] || "";
      resolve({
        data: base64,
        mimeType: file.type || "image/png",
        name: file.name || "image",
      });
    };
    reader.readAsDataURL(file);
  });
}

function syncComposerSize() {
  form.classList.toggle("has-attachments", pendingImages.length > 0);
}

function renderAttachmentPreview() {
  attachmentPreview.innerHTML = "";

  pendingImages.forEach((img, idx) => {
    const thumb = document.createElement("div");
    thumb.className = "attachment-thumb";

    const image = document.createElement("img");
    image.src = `data:${img.mimeType};base64,${img.data}`;
    image.alt = img.name || `image-${idx+1}`;

    const remove = document.createElement("div");
    remove.className = "attachment-remove";
    remove.textContent = "×";
    remove.title = "ลบรูป";
    remove.addEventListener("click", () => {
      pendingImages.splice(idx, 1);
      renderAttachmentPreview();
    });

    thumb.appendChild(image);
    thumb.appendChild(remove);
    attachmentPreview.appendChild(thumb);
  });

  syncComposerSize();
}

syncComposerSize();

// ---------- submit ----------
form?.addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!API_KEY || API_KEY === "PUT_YOUR_API_KEY_HERE") {
    addBotMessage("กรุณาใส่ API key ในไฟล์ assets/js/config.js ก่อนครับ");
    return;
  }

  const text = (input.value || "").trim();
  const imagesForThisTurn = pendingImages.slice();

  if (!text && imagesForThisTurn.length === 0) return;

  // render user message (text + images)
  addUserMessage(text, imagesForThisTurn);

  // push to history
  const parts = [];
  if (text) parts.push({ text });
  for (const img of imagesForThisTurn) {
    parts.push({
      inlineData: { mimeType: img.mimeType, data: img.data }
    });
  }
  history.push({ role: "user", parts });

  // reset UI input
  input.value = "";
  pendingImages = [];
  renderAttachmentPreview();

  const thinkingId = addBotMessage("กำลังคิด...");
  sendBtn.disabled = true;

  try {
    const replyText = await callGeminiChat(CURRENT_MODEL, history, API_KEY);
    updateMessageText(thinkingId, replyText || "(no response)");
    history.push({ role: "model", parts: [{ text: replyText || "" }] });
  } catch (err) {
    console.error(err);
    updateMessageText(thinkingId, "Error: " + (err?.message || String(err)));
  } finally {
    sendBtn.disabled = false;
  }
});

// ---------- render helpers ----------
function addUserMessage(text, images) {
  const wrapper = document.createElement("div");
  wrapper.className = "message user";

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  if (text) {
    const p = document.createElement("div");
    p.className = "text";
    p.textContent = text;
    bubble.appendChild(p);
  }

  if (images && images.length) {
    const imgWrap = document.createElement("div");
    imgWrap.className = "images";
    for (const img of images) {
      const el = document.createElement("img");
      el.src = `data:${img.mimeType};base64,${img.data}`;
      el.alt = img.name || "attached image";
      imgWrap.appendChild(el);
    }
    bubble.appendChild(imgWrap);
  }

  wrapper.appendChild(bubble);
  messagesEl.appendChild(wrapper);
  scrollToBottom();
}

function addBotMessage(text) {
  const wrapper = document.createElement("div");
  wrapper.className = "message bot";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;

  wrapper.appendChild(bubble);
  messagesEl.appendChild(wrapper);

  const id = "m_" + Math.random().toString(36).slice(2);
  wrapper.dataset.id = id;
  scrollToBottom();
  return id;
}

function updateMessageText(id, text) {
  const el = document.querySelector(`[data-id="${id}"]`);
  if (!el) return;
  el.querySelector(".bubble").textContent = text;
  scrollToBottom();
}

function scrollToBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

// ---------- API call ----------
async function callGeminiChat(modelId, contents, apiKey) {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent` +
    `?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents }),
  });

  if (!res.ok) {
    let errData = {};
    try { errData = await res.json(); } catch {}
    throw new Error(errData?.error?.message || res.statusText || "Request failed");
  }

  const data = await res.json();
  const partsOut = data?.candidates?.[0]?.content?.parts || [];
  return partsOut.map((p) => p.text || "").join("").trim();
}

document.querySelectorAll('.sidebar-icon').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.sidebar-icon')
      .forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  });
});