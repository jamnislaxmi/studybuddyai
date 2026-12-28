import os
import time
from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv
from google import genai

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

app = Flask(__name__)

api_key = os.getenv("GEMINI_API_KEY")
client = genai.Client(api_key=api_key) if api_key else None

MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite"
]

@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/chat", methods=["POST"])
def chat():
    if not client:
        return jsonify({
            "error": "Gemini API key is missing. Check your .env file."
        }), 500

    data = request.get_json(silent=True) or {}
    message = data.get("message", "").strip()

    if not message:
        return jsonify({"error": "Please type a question first."}), 400

    prompt = (
        "You are StudyBuddyAI, a friendly and patient study assistant. "
        "Help students understand HTML, CSS, JavaScript, Python, Java, C, "
        "mathematics, science, and other subjects. "
        "Explain answers in simple language with examples when useful. "
        "Be clear, encouraging, and accurate.\n\n"
        f"Student's question: {message}"
    )

    errors = []

    for model in MODELS:
        for attempt in range(2):
            try:
                response = client.models.generate_content(
                    model=model,
                    contents=prompt
                )

                if response and response.text:
                    return jsonify({"reply": response.text})

                errors.append(f"{model}: Empty response")
                break

            except Exception as error:
                error_text = str(error)
                app.logger.exception(
                    "Gemini request failed: model=%s attempt=%s",
                    model, attempt + 1
                )

                # Retry briefly only for temporary service overload.
                if "503" in error_text or "UNAVAILABLE" in error_text:
                    if attempt == 0:
                        time.sleep(1)
                        continue

                errors.append(f"{model}: {error_text}")
                break

    app.logger.error("All Gemini model attempts failed: %s", errors)

    return jsonify({
        "error": (
            "Gemini is temporarily unavailable or your API request "
            "could not be completed. Please try again later."
        )
    }), 503


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080, debug=False)
