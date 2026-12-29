import os
import json
import re
import requests

from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv
from google import genai
from google.genai import types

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


def extract_image_query(message):
    """Extract the actual subject requested by the user."""
    query = message.strip()

    query = re.sub(
        r"^(please\s+)?(show|find|get|display|give|send)\s+(me\s+)?",
        "",
        query,
        flags=re.IGNORECASE
    )

    query = re.sub(
        r"^search\s+(for\s+)?",
        "",
        query,
        flags=re.IGNORECASE
    )

    query = re.sub(
        r"^(a|an|the)\s+",
        "",
        query,
        flags=re.IGNORECASE
    )

    query = re.sub(
        r"^(pictures?|images?|photos?|photographs?)\s+(of\s+)?",
        "",
        query,
        flags=re.IGNORECASE
    )

    query = re.sub(
        r"^(a|an|the)\s+",
        "",
        query,
        flags=re.IGNORECASE
    )

    return query.strip(" ?.!,")


def search_images(query):
    """Search Wikipedia for images of any requested subject."""
    try:
        response = requests.get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "generator": "search",
                "gsrsearch": query,
                "gsrlimit": 10,
                "prop": "pageimages|info",
                "piprop": "thumbnail",
                "pithumbsize": 800,
                "inprop": "url",
                "format": "json"
            },
            headers={
                "User-Agent": "StudyBuddyAI/1.0 (educational project)"
            },
            timeout=20
        )

        response.raise_for_status()

        pages = response.json().get("query", {}).get("pages", {})
        images = []

        for page in pages.values():
            thumbnail = page.get("thumbnail", {})
            image_url = thumbnail.get("source")

            if image_url:
                images.append({
                    "url": image_url,
                    "title": page.get("title", "Related picture"),
                    "source": page.get("fullurl", "")
                })

        return images

    except Exception:
        app.logger.exception("Wikipedia image search failed")
        return []


def clean_json(text):
    text = text.strip()
    text = re.sub(r"^```json\s*", "", text)
    text = re.sub(r"^```\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    return json.loads(text)


def explicitly_requests_picture(message):
    patterns = [
        r"\b(show|find|search|get|display|give|send)\b.{0,60}\b(image|images|picture|pictures|photo|photos|photograph|photographs)\b",
        r"\b(image|images|picture|pictures|photo|photos|photograph|photographs)\b",
        r"\bwhat does .{2,100} look like\b"
    ]

    return any(
        re.search(pattern, message, re.IGNORECASE)
        for pattern in patterns
    )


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

    picture_requested = explicitly_requests_picture(message)

    prompt = f"""
You are StudyBuddyAI, a helpful general-purpose AI assistant.

Answer questions about any ordinary topic, including education,
science, technology, programming, history, geography, animals,
nature, people, art, travel, culture and everyday knowledge.

Explain clearly and accurately.

Return ONLY valid JSON in this structure:

{{
  "reply": "Your helpful answer",
  "visual_type": "none",
  "image_query": "",
  "diagram": "",
  "chart": {{
    "labels": [],
    "values": [],
    "title": ""
  }}
}}

Rules:
- If a picture is explicitly requested, use visual_type image.
- image_query should describe the requested subject.
- Do not restrict image searches to particular subjects.
- Use diagram for useful educational flowcharts.
- Diagram must contain valid Mermaid syntax.
- Use chart when numerical data is provided.
- Never invent statistics.
- Otherwise use visual_type none.

Student's question:
{message}
"""

    for model in MODELS:
        try:
            response = client.models.generate_content(
                model=model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json"
                )
            )

            if not response or not response.text:
                continue

            result = clean_json(response.text)

            output = {
                "reply": str(result.get("reply", "No answer received.")),
                "visual_type": result.get("visual_type", "none")
            }

            visual_type = output["visual_type"]

            if picture_requested:
                visual_type = "image"

            if visual_type == "image":
                if picture_requested:
                    query = extract_image_query(message)
                else:
                    query = str(
                        result.get("image_query", "")
                    ).strip() or message

                output["visual_type"] = "image"
                output["images"] = search_images(query)

                if not output["images"]:
                    output["image_message"] = (
                        "No matching Wikipedia image was found. "
                        "Try a more specific subject."
                    )

            elif visual_type == "diagram":
                diagram = str(result.get("diagram", "")).strip()

                if diagram.startswith(("flowchart ", "graph ")):
                    output["diagram"] = diagram
                else:
                    output["visual_type"] = "none"

            elif visual_type == "chart":
                chart = result.get("chart", {})
                labels = chart.get("labels", [])
                values = chart.get("values", [])

                if (
                    isinstance(labels, list)
                    and isinstance(values, list)
                    and len(labels) == len(values)
                    and len(labels) > 0
                    and all(
                        isinstance(v, (int, float))
                        for v in values
                    )
                ):
                    output["chart"] = {
                        "labels": labels,
                        "values": values,
                        "title": chart.get("title", "Chart")
                    }
                else:
                    output["visual_type"] = "none"

            return jsonify(output)

        except Exception:
            app.logger.exception("Gemini request failed")

    return jsonify({
        "error": "The AI service could not complete your request. Please try again."
    }), 503



@app.route("/api/quiz", methods=["POST"])
def generate_quiz():
    if not client:
        return jsonify({"error": "Gemini API key is missing."}), 500

    data = request.get_json(silent=True) or {}

    subject = str(data.get("subject", "")).strip()
    topic = str(data.get("topic", "")).strip()

    try:
        count = int(data.get("count", 5))
    except (ValueError, TypeError):
        count = 5

    count = max(3, min(count, 10))

    if not subject or not topic:
        return jsonify({
            "error": "Please enter a subject and topic."
        }), 400

    prompt = f"""
Create {count} educational multiple-choice quiz questions.

Subject: {subject}
Topic: {topic}

Return only valid JSON in this exact structure:
{{
  "questions": [
    {{
      "question": "Question text",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answer": 0,
      "explanation": "Short explanation"
    }}
  ]
}}

Rules:
- Create exactly {count} questions.
- Each question must have exactly four options.
- The answer must be an integer from 0 to 3.
- Explanations must be clear and educational.
- Keep questions appropriate for school students.
- Do not include markdown.
"""

    for model in MODELS:
        try:
            response = client.models.generate_content(
                model=model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json"
                )
            )

            if not response or not response.text:
                continue

            result = clean_json(response.text)
            questions = result.get("questions", [])

            valid_questions = []

            for item in questions:
                if not isinstance(item, dict):
                    continue

                options = item.get("options")
                answer = item.get("answer")

                if (
                    isinstance(item.get("question"), str)
                    and isinstance(options, list)
                    and len(options) == 4
                    and all(isinstance(option, str) for option in options)
                    and isinstance(answer, int)
                    and not isinstance(answer, bool)
                    and 0 <= answer <= 3
                    and isinstance(item.get("explanation"), str)
                ):
                    valid_questions.append({
                        "question": item["question"],
                        "options": options,
                        "answer": answer,
                        "explanation": item["explanation"]
                    })

            if len(valid_questions) >= 3:
                return jsonify({
                    "subject": subject,
                    "topic": topic,
                    "questions": valid_questions[:count]
                })

        except Exception:
            app.logger.exception("Quiz generation failed")

    return jsonify({
        "error": "Could not generate the quiz. Please try again."
    }), 503


# AI NOTES GENERATOR
@app.route("/api/notes", methods=["POST"])
def generate_notes():
    if not client:
        return jsonify({"error": "Gemini API key is missing."}), 500

    data = request.get_json(silent=True) or {}
    subject = data.get("subject", "").strip()
    topic = data.get("topic", "").strip()

    if not subject or not topic:
        return jsonify({"error": "Please enter a subject and topic."}), 400

    prompt = f"""
    Create clear and student-friendly study notes.

    Subject: {subject}
    Topic: {topic}

    Include:
    1. Introduction
    2. Important concepts
    3. Key points
    4. Examples
    5. Short summary
    6. Five revision questions

    Use simple language, headings and bullet points.
    """

    for model in MODELS:
        try:
            response = client.models.generate_content(
                model=model,
                contents=prompt
            )

            if response.text:
                return jsonify({"notes": response.text})

        except Exception:
            continue

    return jsonify({"error": "Unable to generate notes. Please try again."}), 503

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080, debug=False)
