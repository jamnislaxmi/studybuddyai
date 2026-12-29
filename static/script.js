const input = document.getElementById("user-input");
const chatBox = document.getElementById("chat-messages");
const welcome = document.getElementById("welcome-screen");
const historyList = document.getElementById("history-list");
const sendButton = document.getElementById("send-button");

const STORAGE_KEY = "studybuddyai_chats_v1";

let chats = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
let currentChatId = null;

if (window.mermaid) {
    mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "default"
    });
}

function saveChats() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
}

function makeId() {
    return Date.now().toString() + Math.random().toString(16).slice(2);
}

function createChat() {
    const chat = {
        id: makeId(),
        title: "New conversation",
        messages: []
    };

    chats.unshift(chat);
    currentChatId = chat.id;
    saveChats();
    renderHistory();
    renderChat();
    input.focus();
}

function currentChat() {
    return chats.find(chat => chat.id === currentChatId);
}

function renderHistory() {
    historyList.innerHTML = "";

    chats.forEach(chat => {
        const row = document.createElement("div");
        row.className = "history-item" +
            (chat.id === currentChatId ? " active" : "");

        const open = document.createElement("button");
        open.className = "history-item";
        open.style.flex = "1";
        open.textContent = "▢ ";

        const title = document.createElement("span");
        title.className = "history-title";
        title.textContent = chat.title;

        open.appendChild(title);

        open.onclick = () => {
            currentChatId = chat.id;
            renderHistory();
            renderChat();
            document.getElementById("sidebar").classList.remove("open");
        };

        const remove = document.createElement("button");
        remove.className = "delete-chat";
        remove.textContent = "×";
        remove.title = "Delete conversation";

        remove.onclick = () => {
            chats = chats.filter(item => item.id !== chat.id);

            if (currentChatId === chat.id) {
                currentChatId = null;
            }

            saveChats();
            renderHistory();
            renderChat();
        };

        row.appendChild(open);
        row.appendChild(remove);
        historyList.appendChild(row);
    });
}

function addMessageElement(message) {
    const element = document.createElement("div");
    element.className = "message " + message.role;
    element.textContent = message.text || "";
    chatBox.appendChild(element);

    if (message.role !== "bot") return;

    // Display images
    if (Array.isArray(message.images)) {
        message.images.forEach(item => {
            if (!item.url) return;

            const image = document.createElement("img");
            image.src = item.url;
            image.alt = item.title || "Related image";
            image.loading = "lazy";
            image.onerror = () => image.remove();
            element.appendChild(image);

            if (item.title) {
                const caption = document.createElement("span");
                caption.className = "image-caption";
                caption.textContent = item.title;
                element.appendChild(caption);
            }
        });
    }

    // Display Mermaid diagrams
    if (message.diagram && window.mermaid) {
        const diagramBox = document.createElement("div");
        diagramBox.className = "diagram-container";
        diagramBox.style.marginTop = "15px";
        diagramBox.style.overflowX = "auto";
        element.appendChild(diagramBox);

        const diagramId = "diagram-" + makeId();

        mermaid.render(diagramId, message.diagram)
            .then(result => {
                diagramBox.innerHTML = result.svg;
            })
            .catch(() => {
                diagramBox.textContent =
                    "Diagram could not be displayed.";
            });
    }

    // Display charts
    if (
        message.chart &&
        Array.isArray(message.chart.labels) &&
        Array.isArray(message.chart.values) &&
        message.chart.labels.length > 0 &&
        message.chart.labels.length === message.chart.values.length &&
        window.Chart
    ) {
        const chartBox = document.createElement("div");
        chartBox.style.width = "100%";
        chartBox.style.maxWidth = "650px";
        chartBox.style.height = "320px";
        chartBox.style.marginTop = "15px";

        const canvas = document.createElement("canvas");
        chartBox.appendChild(canvas);
        element.appendChild(chartBox);

        new Chart(canvas, {
            type: "bar",
            data: {
                labels: message.chart.labels,
                datasets: [{
                    label: message.chart.title || "StudyBuddyAI Chart",
                    data: message.chart.values,
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: {
                        beginAtZero: true
                    }
                }
            }
        });
    }
}

function renderChat() {
    chatBox.innerHTML = "";

    const chat = currentChat();

    if (!chat || chat.messages.length === 0) {
        welcome.style.display = "block";
        return;
    }

    welcome.style.display = "none";

    chat.messages.forEach(addMessageElement);
    chatBox.scrollTop = chatBox.scrollHeight;
}

async function sendMessage() {
    const message = input.value.trim();

    if (!message || sendButton.disabled) return;

    if (!currentChat()) {
        createChat();
    }

    const chat = currentChat();

    chat.messages.push({
        role: "user",
        text: message
    });

    if (chat.messages.length === 1) {
        chat.title = message.length > 38
            ? message.slice(0, 38) + "..."
            : message;
    }

    input.value = "";
    saveChats();
    renderHistory();
    renderChat();

    const waiting = {
        role: "bot",
        text: "Thinking..."
    };

    chat.messages.push(waiting);
    renderChat();

    sendButton.disabled = true;
    sendButton.textContent = "Wait...";

    try {
        const response = await fetch("/api/chat", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({message})
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Request failed.");
        }

        waiting.text = data.reply || "No answer received.";
        waiting.images = data.images || [];
        waiting.diagram = data.diagram || null;
        waiting.chart = data.chart || null;

        if (data.image_message && waiting.images.length === 0) {
            waiting.text += "\n\n" + data.image_message;
        }

    } catch (error) {
        waiting.text = "⚠️ " + error.message;
    } finally {
        saveChats();
        renderChat();
        sendButton.disabled = false;
        sendButton.textContent = "Send ➤";
        input.focus();
    }
}

document.getElementById("new-chat").onclick = () => {
    createChat();
    document.getElementById("sidebar").classList.remove("open");
};

document.getElementById("menu-button").onclick = () => {
    document.getElementById("sidebar").classList.toggle("open");
};

sendButton.onclick = sendMessage;

input.addEventListener("keydown", event => {
    if (event.key === "Enter") sendMessage();
});

document.querySelectorAll(".suggestion").forEach(button => {
    button.addEventListener("click", () => {
        input.value = button.dataset.prompt;
        sendMessage();
    });
});

// Microphone
const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

const micButton = document.getElementById("mic-button");

if (SpeechRecognition) {
    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;

    micButton.onclick = () => {
        micButton.textContent = "🔴";
        recognition.start();
    };

    recognition.onresult = event => {
        input.value = event.results[0][0].transcript;
    };

    recognition.onend = () => {
        micButton.textContent = "🎤";
        if (input.value.trim()) sendMessage();
    };

    recognition.onerror = () => {
        micButton.textContent = "🎤";
    };
} else {
    micButton.disabled = true;
    micButton.title = "Voice input is not supported in this browser";
}

if (chats.length > 0) {
    currentChatId = chats[0].id;
}

renderHistory();
renderChat();

// Return to the StudyBuddyAI welcome screen
document.getElementById("home-button").onclick = () => {
    currentChatId = null;
    renderHistory();
    renderChat();
    document.getElementById("sidebar").classList.remove("open");
};

// ===================================
// STUDYBUDDYAI - AI QUIZ GENERATOR
// ===================================

const quizButton = document.getElementById("quiz-button");
const quizPanel = document.getElementById("quiz-panel");
const closeQuiz = document.getElementById("close-quiz");
const generateQuiz = document.getElementById("generate-quiz");
const quizResults = document.getElementById("quiz-results");

let generatedQuestions = [];

quizButton.addEventListener("click", () => {
    document.querySelector(".app-layout").style.display = "none";
    quizPanel.style.display = "block";
    quizResults.replaceChildren();
});

closeQuiz.addEventListener("click", () => {
    quizPanel.style.display = "none";
    document.querySelector(".app-layout").style.display = "flex";
});

generateQuiz.addEventListener("click", async () => {
    const subject = document.getElementById("quiz-subject").value;
    const topic = document.getElementById("quiz-topic").value.trim();
    const count = Number(document.getElementById("quiz-count").value);

    if (!topic) {
        alert("Please enter a topic or chapter first.");
        return;
    }

    generateQuiz.disabled = true;
    generateQuiz.textContent = "Generating questions...";
    quizResults.textContent = "✨ StudyBuddyAI is preparing your quiz...";

    try {
        const response = await fetch("/api/quiz", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({subject, topic, count})
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Quiz generation failed.");
        }

        if (!Array.isArray(data.questions) || data.questions.length === 0) {
            throw new Error("No quiz questions were returned.");
        }

        generatedQuestions = data.questions;
        displayQuiz(data.questions);

    } catch (error) {
        quizResults.textContent = "⚠️ " + error.message;
    } finally {
        generateQuiz.disabled = false;
        generateQuiz.textContent = "Generate My Quiz ✨";
    }
});

function displayQuiz(questions) {
    quizResults.replaceChildren();

    const heading = document.createElement("h2");
    heading.textContent = "Your " + questions.length + " Questions";
    quizResults.appendChild(heading);

    questions.forEach((question, index) => {
        const card = document.createElement("div");
        card.className = "quiz-question";

        const title = document.createElement("h3");
        title.textContent = (index + 1) + ". " + question.question;
        card.appendChild(title);

        question.options.forEach((option, optionIndex) => {
            const label = document.createElement("label");
            label.style.display = "block";
            label.style.margin = "12px 0";

            const radio = document.createElement("input");
            radio.type = "radio";
            radio.name = "quiz-question-" + index;
            radio.value = optionIndex;
            radio.style.width = "auto";
            radio.style.display = "inline";
            radio.style.marginRight = "10px";

            label.appendChild(radio);
            label.appendChild(document.createTextNode(option));
            card.appendChild(label);
        });

        quizResults.appendChild(card);
    });

    const submit = document.createElement("button");
    submit.textContent = "Submit My Answers";
    submit.onclick = gradeQuiz;
    quizResults.appendChild(submit);
}

function gradeQuiz() {
    let score = 0;
    const unanswered = [];

    generatedQuestions.forEach((question, index) => {
        const selected = document.querySelector(
            'input[name="quiz-question-' + index + '"]:checked'
        );

        if (!selected) {
            unanswered.push(index + 1);
        } else if (Number(selected.value) === question.answer) {
            score++;
        }
    });

    if (unanswered.length > 0) {
        alert("Please answer all questions first. Missing: " + unanswered.join(", "));
        return;
    }

    quizResults.replaceChildren();

    const scoreHeading = document.createElement("h2");
    scoreHeading.textContent =
        "Your Score: " + score + " / " + generatedQuestions.length;

    quizResults.appendChild(scoreHeading);

    generatedQuestions.forEach((question, index) => {
        const card = document.createElement("div");
        card.className = "quiz-question";

        const selected = document.querySelector(
            'input[name="quiz-question-' + index + '"]:checked'
        );

        const correct = Number(selected.value) === question.answer;

        const result = document.createElement("h3");
        result.textContent = (correct ? "✅ Correct" : "❌ Incorrect") +
            " — Question " + (index + 1);

        const answer = document.createElement("p");
        answer.textContent = "Correct answer: " +
            question.options[question.answer];

        const explanation = document.createElement("p");
        explanation.textContent = "Explanation: " + question.explanation;

        card.appendChild(result);
        card.appendChild(answer);
        card.appendChild(explanation);
        quizResults.appendChild(card);
    });

    const retry = document.createElement("button");
    retry.textContent = "Try Another Quiz";
    retry.onclick = () => {
        quizResults.replaceChildren();
        generateQuiz.click();
    };

    quizResults.appendChild(retry);
}

// AI NOTES GENERATOR
const notesButton = document.getElementById("notes-button");
const notesPanel = document.getElementById("notes-panel");
const closeNotes = document.getElementById("close-notes");
const generateNotes = document.getElementById("generate-notes");
const notesResults = document.getElementById("notes-results");

if (notesButton && notesPanel && closeNotes && generateNotes) {

    notesButton.onclick = () => {
        document.querySelector(".app-layout").style.display = "none";
        notesPanel.style.display = "block";
    };

    closeNotes.onclick = () => {
        notesPanel.style.display = "none";
        document.querySelector(".app-layout").style.display = "";
    };

    generateNotes.onclick = async () => {
        const subject = document.getElementById("notes-subject").value;
        const topic = document.getElementById("notes-topic").value.trim();

        if (!topic) {
            alert("Please enter a chapter or topic.");
            return;
        }

        generateNotes.disabled = true;
        generateNotes.textContent = "Generating Notes...";
        notesResults.textContent = "Please wait. Gemini AI is preparing your notes...";

        try {
            const response = await fetch("/api/notes", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    subject: subject,
                    topic: topic
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Unable to generate notes.");
            }

            notesResults.textContent = data.notes;

        } catch (error) {
            notesResults.textContent = "Error: " + error.message;
        } finally {
            generateNotes.disabled = false;
            generateNotes.textContent = "Generate My Notes ✨";
        }
    };
}
