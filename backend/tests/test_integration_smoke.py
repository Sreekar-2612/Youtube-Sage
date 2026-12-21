"""Exercise the API with a deterministic model and a real caption index."""

import json
from pathlib import Path
import sys
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda

from main import app
from src.chains import get_session_history


def test_api_smoke():
    client = TestClient(app)
    assert client.get("/api/health").json() == {"status": "ok"}
    assert {"groq_models", "hf_models", "enabled_providers"} <= client.get("/api/config").json().keys()

    def model_response(prompt):
        if isinstance(prompt, str):
            return AIMessage(content=json.dumps({
                "summary": "- Plants convert light into chemical energy.",
                "suggested_questions": ["What energy is stored?", "Where is it stored?", "What is chlorophyll?"],
            }))
        return AIMessage(content="Plants store chemical energy. [00:12]")

    captions = "WEBVTT\n\n00:12.000 --> 00:15.000\nPlants convert light into chemical energy.\n"
    with (
        patch("main.get_llm", return_value=RunnableLambda(model_response)),
        patch("main.get_video_title", return_value="Photosynthesis"),
        patch("main.build_agent"),
    ):
        result = client.post("/api/session/load", json={"video_url": "dQw4w9WgXcQ", "captions": captions})
        assert result.status_code == 200, result.text
        session = result.json()
        assert session["title"] == "Photosynthesis"
        assert session["num_chunks"] == 1
        assert len(session["suggested_questions"]) == 3
        temp = client.post("/api/session/load", json={"video_url": "temp-chat"}).json()
        assert temp["num_chunks"] == 0

    for session_id in (session["session_id"], temp["session_id"]):
        payload = {"session_id": session_id, "question": "How do plants store energy?"}
        streamed = client.post("/api/chat/stream", json=payload)
        assert streamed.status_code == 200
        assert "Plants store chemical energy." in streamed.text
        assert "data: [DONE]" in streamed.text and '"error"' not in streamed.text
        assert len(get_session_history(session_id).messages) == 2
        assert client.post("/api/session/clear", json={"session_id": session_id}).status_code == 200
        assert not get_session_history(session_id).messages

    assert client.post("/api/chat/stream", json={"session_id": "missing", "question": "Hello"}).status_code == 404


if __name__ == "__main__":
    test_api_smoke()
    print("API smoke tests passed.")
