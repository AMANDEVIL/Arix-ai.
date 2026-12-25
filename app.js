
(() => {
  const $ = (id) => document.getElementById(id);
  const promptBox = $("prompt"), chat = $("chat"), welcome = $("welcome");
  const API_DEFAULT = "";
  let apiUrl = localStorage.getItem("arix_api_url") || API_DEFAULT;
  let voiceOn = localStorage.getItem("arix_voice") !== "false";
  let voiceRate = Number(localStorage.getItem("arix_voice_rate") || "0.96");
  let history = [];

  try {
    history = JSON.parse(localStorage.getItem("arix_history") || "[]");
  } catch {
    history = [];
  }

  let recognition = null, listening = false, voices = [];
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  function setVoiceButton() {
    $("voiceToggle").setAttribute("aria-pressed", String(voiceOn));
    $("voiceToggle").textContent = voiceOn ? "◖ Voice on" : "◖ Voice off";
    $("settingVoice").checked = voiceOn;
  }

  function showChat() {
    welcome.style.display = "none";
    chat.classList.add("active");
  }

  function saveHistory() {
    try {
      localStorage.setItem("arix_history", JSON.stringify(history.slice(-60)));
    } catch {}
  }

  function addMessage(role, text, error = false) {
    showChat();

    const item = document.createElement("div");
    item.className = `message ${role}${error ? " error" : ""}`;

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = role === "user" ? "S" : "A";

    const body = document.createElement("div");
    body.className = "bubble";
    body.textContent = text;

    item.append(avatar, body);

    if (role === "assistant" && !error) {
      const actions = document.createElement("div");
      actions.className = "message-actions";

      const speak = document.createElement("button");
      speak.textContent = "▶ Speak";
      speak.onclick = () => speakText(text);

      const copy = document.createElement("button");
      copy.textContent = "Copy";
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(text);
          copy.textContent = "Copied";
        } catch {
          copy.textContent = "Copy unavailable";
        }
      };

      actions.append(speak, copy);
      body.append(actions);
    }

    chat.append(item);
    chat.scrollTop = chat.scrollHeight;
    return item;
  }

  function showTyping() {
    const item = document.createElement("div");
    item.className = "message assistant";

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = "A";

    const dots = document.createElement("div");
    dots.className = "typing";
    dots.innerHTML = "<i></i><i></i><i></i>";

    item.append(avatar, dots);
    chat.append(item);
    chat.scrollTop = chat.scrollHeight;
    return item;
  }

  function renderHistory() {
    if (!history.length) return;
    showChat();
    history.slice(-30).forEach(m =>
      addMessage(m.role === "user" ? "user" : "assistant", m.text)
    );
  }

  function selectedLanguage() {
    return $("languageSelect").value;
  }

  function makeSystemInstruction() {
    const lang = selectedLanguage();

    const languageRule =
      lang === "hi"
        ? "Reply in Hindi (Devanagari script)."
        : lang === "en"
        ? "Reply in English."
        : "Reply in the same language as the user's latest message. Support both English and Hindi naturally.";

    return `You are ARIX AI, a friendly, natural and helpful personal AI assistant with a polished JARVIS-inspired style. Address the user politely as "Sir" naturally, but do not overuse it. Your name is pronounced "Arix". ${languageRule} Speak conversationally, like a friendly assistant. Be clear, useful and concise. You are an AI, not a human. Do not claim to control the user's device or perform actions you cannot actually perform.`;
  }

  async function sendMessage(text) {
    text = text.trim();
    if (!text) return;

    if (!apiUrl) {
      addMessage("assistant", "Sir, the AI connection is not configured yet. Open Settings and add your Cloudflare Worker URL. Follow the README included with this website.", true);
      return;
    }

    history.push({ role: "user", text });
    saveHistory();
    addMessage("user", text);

    promptBox.value = "";
    resizeInput();

    const typing = showTyping();
    $("sendBtn").disabled = true;

    try {
      const response = await fetch(
        apiUrl.replace(/\/+$/, "") + "/api/chat",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: history.slice(-12),
            systemInstruction: makeSystemInstruction(),
            language: selectedLanguage()
          })
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || `Server error (${response.status})`);
      }

      if (!data.reply) {
        throw new Error("The AI returned an empty response.");
      }

      typing.remove();

      history.push({ role: "assistant", text: data.reply });
      saveHistory();
      addMessage("assistant", data.reply);

      if (voiceOn) speakText(data.reply);

    } catch (err) {
      typing.remove();
      addMessage(
        "assistant",
        `I couldn't reach the AI service, Sir. ${err.message}. Please check the backend URL and try again.`,
        true
      );
    } finally {
      $("sendBtn").disabled = false;
      promptBox.focus();
    }
  }

  // Load available voices from Chrome/Windows.
  function loadVoices() {
    if ("speechSynthesis" in window) {
      voices = speechSynthesis.getVoices();
    }
  }

  if ("speechSynthesis" in window) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }

  // Select the best available voice for the language.
  function chooseVoice(text) {
    const lang = /[\u0900-\u097F]/.test(text) ? "hi" : "en";

    const candidates = voices.filter(v =>
      v.lang && v.lang.toLowerCase().startsWith(lang)
    );

    const indian = candidates.filter(v =>
      /(^|[-_])in([-_]|$)|india/i.test(v.lang + " " + v.name)
    );

    const natural = list =>
      list.find(v => /natural|neural|online|premium/i.test(v.name));

    return natural(indian) ||
      natural(candidates) ||
      indian[0] ||
      candidates[0] ||
      null;
  }

  // Prepare text so the voice reads it naturally.
  function prepareSpeechText(text) {
    return String(text)
      .replace(/\bA\s*\.?\s*R\s*\.?\s*I\s*\.?\s*X\b/gi, "Arix")
      .replace(/\bARIX\b/gi, "Arix")
      .replace(/```[\s\S]*?```/g, " code omitted ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/^\s{0,3}#{1,6}\s*/gm, "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/\*(.*?)\*/g, "$1")
      .replace(/\[(.*?)\]\([^)]*\)/g, "$1")
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function speakText(text) {
    if (!("speechSynthesis" in window)) {
      addMessage("assistant", "Speech playback is not supported. Try the latest Chrome or Edge browser.", true);
      return;
    }

    const spokenText = prepareSpeechText(text);
    if (!spokenText) return;

    speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(spokenText);
    const voice = chooseVoice(spokenText);

    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang =
        /[\u0900-\u097F]/.test(spokenText) ? "hi-IN" : "en-IN";
    }

    // Normal conversational speed and pitch.
    utterance.rate = Math.min(1.08, Math.max(0.85, voiceRate || 0.96));
    utterance.pitch = 1.0;
    utterance.volume = 1;

    speechSynthesis.speak(utterance);
  }

  function startListening() {
    if (!SpeechRecognition) {
      addMessage("assistant", "Voice recognition is not available in this browser, Sir. Please use a recent Chrome or Edge browser, or type your message.", true);
      return;
    }

    if (listening) {
      recognition.stop();
      return;
    }

    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;

    const lang = selectedLanguage();
    recognition.lang = lang === "hi" ? "hi-IN" : "en-IN";

    recognition.onstart = () => {
      listening = true;
      $("micBtn").classList.add("recording");
      $("listeningBanner").hidden = false;
      $("heroOrb").classList.add("listening");
    };

    recognition.onresult = (event) => {
      let finalText = "", interim = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalText += event.results[i][0].transcript;
        } else {
          interim += event.results[i][0].transcript;
        }
      }

      promptBox.value = finalText || interim;
      resizeInput();

      if (finalText) {
        const command = finalText.trim().toLowerCase();

        if (/^(stop speaking|quiet|stop voice)$/.test(command)) {
          speechSynthesis.cancel();
          promptBox.value = "";
        } else if (/^(clear chat|new chat)$/.test(command)) {
          clearChat();
        } else {
          sendMessage(finalText);
        }
      }
    };

    recognition.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") {
        addMessage("assistant", `Voice input issue: ${e.error}. You can type instead, Sir.`, true);
      }
    };

    recognition.onend = () => {
      listening = false;
      $("micBtn").classList.remove("recording");
      $("listeningBanner").hidden = true;
      $("heroOrb").classList.remove("listening");
    };

    recognition.start();
  }

  function resizeInput() {
    promptBox.style.height = "auto";
    promptBox.style.height = Math.min(promptBox.scrollHeight, 140) + "px";
  }

  function clearChat() {
    if ("speechSynthesis" in window) speechSynthesis.cancel();

    history = [];
    saveHistory();
    chat.innerHTML = "";
    chat.classList.remove("active");
    welcome.style.display = "";
  }

  $("sendBtn").onclick = () => sendMessage(promptBox.value);

  promptBox.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(promptBox.value);
    }
  });

  promptBox.addEventListener("input", resizeInput);

  $("micBtn").onclick = startListening;
  $("cancelListen").onclick = () => recognition?.stop();

  $("voiceToggle").onclick = () => {
    voiceOn = !voiceOn;

    if (!voiceOn && "speechSynthesis" in window) {
      speechSynthesis.cancel();
    }

    localStorage.setItem("arix_voice", String(voiceOn));
    setVoiceButton();
  };

  $("newChatBtn").onclick = clearChat;

  document.querySelectorAll("[data-command]").forEach(b =>
    b.addEventListener("click", () => sendMessage(b.dataset.command))
  );

  $("settingsBtn").onclick = () => {
    $("apiUrl").value = apiUrl;
    $("voiceRate").value = voiceRate;
    $("settingsDialog").showModal();
  };

  $("saveSettings").onclick = () => {
    apiUrl = $("apiUrl").value.trim();
    voiceOn = $("settingVoice").checked;
    voiceRate = Number($("voiceRate").value);

    localStorage.setItem("arix_api_url", apiUrl);
    localStorage.setItem("arix_voice", String(voiceOn));
    localStorage.setItem("arix_voice_rate", String(voiceRate));

    setVoiceButton();
    $("settingsDialog").close();
  };

  $("clearHistory").onclick = () => {
    clearChat();
    $("settingsDialog").close();
  };

  setVoiceButton();
  renderHistory();

  if (!SpeechRecognition) {
    $("micBtn").title = "Voice recognition may not be supported in this browser";
  }
})();
