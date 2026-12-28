async function sendMessage() {
    const input = document.getElementById("user-input");
    const chatBox = document.getElementById("chat-box");
    const sendButton = document.getElementById("send-button");

    const message = input.value.trim();

    if (!message || sendButton.disabled) return;

    const userMessage = document.createElement("div");
    userMessage.className = "message user";
    userMessage.textContent = "😊 " + message;
    chatBox.appendChild(userMessage);

    input.value = "";

    const botMessage = document.createElement("div");
    botMessage.className = "message bot";
    botMessage.textContent = "🤖 Thinking...";
    chatBox.appendChild(botMessage);

    sendButton.disabled = true;
    sendButton.textContent = "Wait...";

    chatBox.scrollTop = chatBox.scrollHeight;

    try {
        const response = await fetch("/api/chat", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ message })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "The request could not be completed.");
        }

        botMessage.textContent = "🤖 " + (data.reply || "No answer received.");

    } catch (error) {
        botMessage.className = "message bot error";
        botMessage.textContent = "⚠️ " + error.message;
        console.error("StudyBuddyAI error:", error);

    } finally {
        sendButton.disabled = false;
        sendButton.textContent = "Send ➤";
        chatBox.scrollTop = chatBox.scrollHeight;
        input.focus();
    }
}

document.getElementById("user-input").addEventListener("keydown", function(event) {
    if (event.key === "Enter") {
        sendMessage();
    }
});
