const input = document.getElementById("user-input");
const chatBox = document.getElementById("chat-box");
const sendButton = document.getElementById("send-button");

function addMessage(text, className) {
    const div = document.createElement("div");
    div.className = "message " + className;
    div.textContent = text;
    chatBox.appendChild(div);
    return div;
}

function addImages(images) {
    if (!images || images.length === 0) {
        addMessage("I couldn't find a suitable picture right now.", "bot");
        return;
    }

    const container = document.createElement("div");
    container.className = "message bot";

    const heading = document.createElement("p");
    heading.textContent = "🖼️ Related pictures:";
    container.appendChild(heading);

    images.forEach(item => {
        const link = document.createElement("a");
        link.href = item.source || item.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";

        const image = document.createElement("img");
        image.src = item.url;
        image.alt = item.title;
        image.loading = "lazy";
        image.style.cssText =
            "display:block;width:100%;max-width:420px;border-radius:12px;margin:10px 0;";

        link.appendChild(image);
        container.appendChild(link);

        const caption = document.createElement("p");
        caption.textContent = item.title;
        container.appendChild(caption);
    });

    chatBox.appendChild(container);
}

function addDiagram(source) {
    const container = document.createElement("div");
    container.className = "message bot";

    const heading = document.createElement("p");
    heading.textContent = "📚 Educational diagram:";
    container.appendChild(heading);

    const diagram = document.createElement("pre");
    diagram.className = "mermaid";
    diagram.textContent = source;
    container.appendChild(diagram);

    chatBox.appendChild(container);

    mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict"
    });

    mermaid.run({ nodes: [diagram] }).catch(() => {
        diagram.textContent = "Diagram could not be displayed.";
    });
}

function addChart(chartData) {
    const container = document.createElement("div");
    container.className = "message bot";

    const heading = document.createElement("p");
    heading.textContent = "📊 " + (chartData.title || "Chart");
    container.appendChild(heading);

    const canvas = document.createElement("canvas");
    canvas.style.maxWidth = "100%";
    container.appendChild(canvas);

    chatBox.appendChild(container);

    new Chart(canvas, {
        type: "bar",
        data: {
            labels: chartData.labels,
            datasets: [{
                label: chartData.title || "Values",
                data: chartData.values,
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true
        }
    });
}

async function sendMessage() {
    const message = input.value.trim();

    if (!message || sendButton.disabled) return;

    addMessage("😊 " + message, "user");
    input.value = "";

    const botMessage = addMessage("🤖 Thinking...", "bot");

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

        botMessage.textContent = "🤖 " + (data.reply || "No answer received.");

        if (data.visual_type === "image") {
            addImages(data.images);
        }

        if (data.visual_type === "diagram" && data.diagram) {
            addDiagram(data.diagram);
        }

        if (data.visual_type === "chart" && data.chart) {
            addChart(data.chart);
        }

    } catch (error) {
        botMessage.className = "message bot error";
        botMessage.textContent = "⚠️ " + error.message;
    } finally {
        sendButton.disabled = false;
        sendButton.textContent = "Send ➤";
        chatBox.scrollTop = chatBox.scrollHeight;
        input.focus();
    }
}

input.addEventListener("keydown", function(event) {
    if (event.key === "Enter") sendMessage();
});

// MICROPHONE FEATURE
const micButton = document.createElement("button");
micButton.type = "button";
micButton.textContent = "🎤";
micButton.title = "Speak your question";
micButton.style.cssText =
    "font-size:22px;border:none;border-radius:50%;width:48px;height:48px;background:#7656D6;color:white;cursor:pointer;margin:5px;";

sendButton.parentElement.insertBefore(micButton, sendButton);

const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
    const recognition = new SpeechRecognition();

    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;

    let spokenQuestion = "";

    micButton.addEventListener("click", () => {
        spokenQuestion = "";
        micButton.textContent = "🔴";

        try {
            recognition.start();
        } catch (error) {
            micButton.textContent = "🎤";
        }
    });

    recognition.onresult = event => {
        spokenQuestion = event.results[0][0].transcript;
        input.value = spokenQuestion;
    };

    recognition.onend = () => {
        micButton.textContent = "🎤";
        if (spokenQuestion.trim()) sendMessage();
    };

    recognition.onerror = () => {
        micButton.textContent = "🎤";
        alert("Microphone error. Please check microphone permission.");
    };
} else {
    micButton.disabled = true;
    micButton.textContent = "Mic unavailable";
}
