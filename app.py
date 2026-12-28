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


def search_images(query):
    """Find relevant freely accessible images from Wikimedia Commons."""
    try:
        response = requests.get(
            "https://commons.wikimedia.org/w/api.php",
            params={
                "action": "query",
                "generator": "search",
                "gsrsearch": query + " filetype:bitmap",
                "gsrnamespace": 6,
                "gsrlimit": 4,
                "prop": "imageinfo",
                "iiprop": "url",
                "iiurlwidth": 700,
                "format": "json"
            },
            headers={"User-Agent": "StudyBuddyAI/1.0"},
            timeout=12
        )
        response.raise_for_status()

        pages = response.json().get("query", {}).get("pages", {})
        images = []

        for page in pages.values():
            info = page.get("imageinfo", [{}])[0]
            image_url = info.get("thumburl") or info.get("url")

            if image_url:
                images.append({
                    "url": image_url,
                    "title": page.get("title", "Image"),
                    "source": info.get("descriptionurl", "")
                })

        return images

    except Exception:
        app.logger.exception("Image search failed")
        return []


def clean_json(text):
    text = text.strip()
    text = re.sub(r"^```json\s*", "", text)
    text = re.sub(r"^```\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    return json.loads(text)


@app.route("/api/chat", methods=["POST"])
def chat():
    if not client:
        return jsonify({"error": "Gemini API key is missing. Check your .env file."}), 500

    data = request.get_json(silent=True) or {}
    message = data.get("message", "").strip()

    if not message:
        return jsonify({"error": "Please type a question first."}), 400

    prompt = f"""
You are StudyBuddyAI, a friendly, patient and accurate AI assistant.

Answer questions about school, college, programming, mathematics,
science, technology, history, geography, general knowledge and other
ordinary topics.

Explain clearly with examples when useful.

Decide whether a visual would genuinely help answer the question.

Return ONLY valid JSON in this exact structure:

{{
  "reply": "Your complete helpful text answer",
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
- visual_type must be none, image, diagram, or chart.
- Use image when a real-world picture would help explain the topic.
- image_query should be a short, specific image search phrase.
- Use diagram for a useful educational flowchart or concept diagram.
- For diagram, provide valid Mermaid flowchart syntax in diagram.
- Use chart only when actual numerical data is available or supplied.
- Chart values must be numbers and labels must match the values.
- Never invent statistics and present them as real facts.
- For chart, fill in chart.title, chart.labels and chart.values.
- If no visual is useful, use none.
- Do not put Markdown code fences around the JSON.

Student's question:
{message}
"""

    errors = []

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

            reply = str(result.get("reply", "No answer received."))
            visual_type = result.get("visual_type", "none")

            output = {
                "reply": reply,
                "visual_type": visual_type
            }

            if visual_type == "image":
                query = str(result.get("image_query", "")).strip()
                if query:
                    output["images"] = search_images(query)

            elif visual_type == "diagram":
                diagram = str(result.get("diagram", "")).strip()
                if diagram.startswith("flowchart ") or diagram.startswith("graph "):
                    output["diagram"] = diagram

            elif visual_type == "chart":
                chart = result.get("chart", {})
                labels = chart.get("labels", [])
                values = chart.get("values", [])

                if (
                    isinstance(labels, list)
                    and isinstance(values, list)
                    and len(labels) == len(values)
                    and len(labels) > 0
                    and all(isinstance(v, (int, float)) for v in values)
                ):
                    output["chart"] = {
                        "labels": labels,
                        "values": values,
                        "title": chart.get("title", "Chart")
                    }

            return jsonify(output)

        except Exception as error:
            app.logger.exception("Gemini request failed")
            errors.append(str(error))

    return jsonify({
        "error": "The AI service could not complete your request. Please try again later."
    }), 503


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080, debug=False)
