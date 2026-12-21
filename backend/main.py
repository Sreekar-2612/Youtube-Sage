"""
FastAPI backend for YT-Sage.

This is the layer that turns our LangChain code into something a React
frontend can talk to over HTTP. All the LCEL/RAG/memory logic from src/
is unchanged from the core project -- only the delivery mechanism changed
from Streamlit to a JSON API.

Session model: each "Load video" call creates a session_id. That id maps to
an in-memory dict holding the retriever/chain/agent for that video, AND
(via src/chains.py's own session store) the conversational memory. The
React app just needs to hold onto the session_id string.
"""
import uuid
import os
import re
import logging
import json
import urllib.request
from threading import Lock
from typing import Optional, List

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from dotenv import load_dotenv

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
)
logger = logging.getLogger(__name__)

# Load env variables using absolute path relative to main.py
current_dir = os.path.dirname(os.path.abspath(__file__))
env_path = os.path.join(current_dir, ".env")
load_dotenv(dotenv_path=env_path)

from src.config import DEFAULT_GROQ_MODEL, GROQ_API_KEY, GROQ_MODEL_OPTIONS, HF_MODEL_OPTIONS, HF_TOKEN
from src.youtube_loader import CAPTION_LIMIT, YouTubeTranscriptLoader, extract_video_id
from src.text_processing import split_documents
from src.vectorstore import build_vectorstore, get_retriever
from src.llm_setup import get_llm
from src.chains import build_conversational_chain, build_streaming_chain, clear_session_history, get_session_history
from src.agent_tools import build_agent
from langchain_core.documents import Document

app = FastAPI(title="YT-Sage API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://localhost:4173,https://youyap.vercel.app"
    ).split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# session_id -> {"retriever", "chain", "agent", "video_id"}
MAX_SESSIONS = 50
SESSIONS = {}
SESSION_LOCK = Lock()


def store_session(session_id: str, session_data: dict):
    """Stores a session in-memory, evicting the oldest session if MAX_SESSIONS is exceeded."""
    with SESSION_LOCK:
        if len(SESSIONS) >= MAX_SESSIONS:
            oldest_id = next(iter(SESSIONS))
            SESSIONS.pop(oldest_id)
            clear_session_history(oldest_id)
        SESSIONS[session_id] = session_data


def get_video_title(video_url: str) -> str:
    try:
        video_id = extract_video_id(video_url)
        url = f"https://noembed.com/embed?url=https://www.youtube.com/watch?v={video_id}"
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=5) as response:
            data = json.loads(response.read().decode())
            return data.get("title") or f"Video {video_id}"
    except Exception:
        return "Loaded YouTube Stream"


def generate_video_overview(llm, title: str, chunks: List[Document]) -> tuple[str, List[str]]:
    """Generates an instant executive summary and 3 suggested questions on video load."""
    if not chunks:
        return (
            "General chat session active.",
            ["What can you help me with?", "Explain RAG architecture", "How to use this tool?"]
        )

    sample_count = min(8, len(chunks))
    indexes = [round(i * (len(chunks) - 1) / max(1, sample_count - 1)) for i in range(sample_count)]
    context_sample = "\n\n".join(chunks[index].page_content[:650] for index in indexes)
    prompt = (
        f"You are analyzing a YouTube video titled '{title}'.\n"
        f"Transcript excerpt:\n{context_sample}\n\n"
        "Provide:\n"
        "1. A 2-bullet concise summary of the sampled transcript (markdown format).\n"
        "2. Exactly 3 short, intriguing questions a viewer should ask about this video.\n"
        "Respond ONLY in valid JSON matching this schema:\n"
        "{\n"
        "  \"summary\": \"- Key point 1\\n- Key point 2\",\n"
        "  \"suggested_questions\": [\"Question 1?\", \"Question 2?\", \"Question 3?\"]\n"
        "}"
    )
    try:
        raw = llm.invoke(prompt).content
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.MULTILINE)
        data = json.loads(cleaned)
        summary = data.get("summary")
        questions = data.get("suggested_questions")
        if not isinstance(summary, str) or not isinstance(questions, list) or not all(
            isinstance(question, str) and question.strip() for question in questions
        ) or len(questions) != 3:
            raise ValueError("The model returned an incomplete overview.")
        return (
            data.get("summary", f"Loaded '{title}' with {len(chunks)} indexed segments."),
            data.get("suggested_questions", [
                "Summarize the key takeaways of this video",
                "What tools or concepts are discussed?",
                "What is the conclusion or next step?"
            ])
        )
    except Exception as e:
        logger.warning("Overview generation fallback: %s", type(e).__name__)
        return (
            f"Video '{title}' indexed with {len(chunks)} timestamped segments.",
            [
                "Summarize the main takeaways",
                "What are the most important insights discussed?",
                "List all key concepts mentioned"
            ]
        )


class LoadVideoRequest(BaseModel):
    video_url: str = Field(min_length=1, max_length=2048)
    provider: str = "groq"          # "groq" | "huggingface"
    model_name: str = Field(default=DEFAULT_GROQ_MODEL, max_length=150)
    captions: str | None = Field(default=None, max_length=CAPTION_LIMIT)


class LoadVideoResponse(BaseModel):
    session_id: str
    video_id: str
    num_chunks: int
    title: str
    summary: Optional[str] = None
    suggested_questions: List[str] = []


class ChatRequest(BaseModel):
    session_id: str
    question: str = Field(min_length=1, max_length=4000, pattern=r"\S")
    use_agent: bool = False


class ChatResponse(BaseModel):
    answer: str
    key_points: List[str] = []
    confidence: Optional[str] = None


class ClearRequest(BaseModel):
    session_id: str


class GoogleAuthRequest(BaseModel):
    id_token: str


@app.get("/api/config")
def get_config():
    """Lets the frontend populate provider/model dropdowns without hardcoding them."""
    return {
        "groq_models": GROQ_MODEL_OPTIONS,
        "hf_models": HF_MODEL_OPTIONS,
        "enabled_providers": [name for name, key in (("groq", GROQ_API_KEY), ("huggingface", HF_TOKEN)) if key],
        "google_client_id": os.getenv("GOOGLE_CLIENT_ID", ""),
    }


@app.post("/api/auth/google")
def google_auth(req: GoogleAuthRequest):
    try:
        from google.oauth2 import id_token
        from google.auth.transport import requests as google_requests

        client_id = os.getenv("GOOGLE_CLIENT_ID")
        if not client_id:
            raise HTTPException(status_code=500, detail="Google Client ID not configured.")
        # Verify OAuth token
        idinfo = id_token.verify_oauth2_token(req.id_token, google_requests.Request(), client_id)
        
        # Extract validated user profile details
        userid = idinfo['sub']
        email = idinfo.get('email')
        name = idinfo.get('name')
        picture = idinfo.get('picture')
        
        return {
            "email": email,
            "name": name,
            "picture": picture,
            "userid": userid
        }
    except HTTPException:
        raise
    except ValueError:
        raise HTTPException(status_code=400, detail="Google sign-in could not be verified.")


@app.post("/api/session/load", response_model=LoadVideoResponse)
def load_video(req: LoadVideoRequest):
    try:
        llm = get_llm(req.provider, req.model_name)
        if req.video_url == "temp-chat":
            session_id = str(uuid.uuid4())
            title = "Temporary Chat"
            
            store_session(session_id, {
                "chain": build_conversational_chain(llm, None),
                "stream_chain": build_streaming_chain(llm, None),
                "agent": None,
                "video_id": "temp-chat",
                "title": title,
            })
            return LoadVideoResponse(
                session_id=session_id,
                video_id="temp-chat",
                num_chunks=0,
                title=title,
                summary="Temporary general chat session. You can ask anything without video indexing.",
                suggested_questions=[
                    "How does RAG retrieval work?",
                    "What makes Groq LPU inference fast?",
                    "How do timestamped video citations work?"
                ]
            )

        loader = YouTubeTranscriptLoader(req.video_url)
        docs = loader.load(req.captions)
        chunks = split_documents(docs)
        vectorstore = build_vectorstore(chunks)
        # Pass chunks to initialize HybridRetriever (Dense FAISS + BM25 keyword matching)
        retriever = get_retriever(vectorstore, chunks)

        session_id = str(uuid.uuid4())
        
        # Get video title
        title = get_video_title(req.video_url)

        # Generate instant executive summary and suggested questions
        summary, suggested_questions = generate_video_overview(llm, title, chunks)

        store_session(session_id, {
            "retriever": retriever,
            "chain": build_conversational_chain(llm, retriever),
            "stream_chain": build_streaming_chain(llm, retriever),
            "agent": build_agent(llm, retriever),
            "video_id": docs[0].metadata["video_id"],
            "title": title,
            "summary": summary,
            "suggested_questions": suggested_questions,
        })

        return LoadVideoResponse(
            session_id=session_id,
            video_id=docs[0].metadata["video_id"],
            num_chunks=len(chunks),
            title=title,
            summary=summary,
            suggested_questions=suggested_questions,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception:
        logger.exception("Video indexing failed.")
        raise HTTPException(status_code=500, detail="The video could not be indexed. Try again.")


def inference_error(error: Exception) -> HTTPException:
    status = getattr(error, "status_code", None)
    if status in {401, 403}:
        return HTTPException(503, "The server's inference credentials could not be accepted.")
    if status == 429:
        return HTTPException(429, "The inference provider is rate limited. Try again shortly.")
    return HTTPException(502, "The inference provider could not complete this answer. Try again.")


@app.post("/api/chat", response_model=ChatResponse)
def chat(req: ChatRequest):
    session = SESSIONS.get(req.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found. Load a video first.")

    try:
        if req.use_agent and session["agent"] is not None:
            history = get_session_history(req.session_id)
            result = session["agent"].invoke(
                {"question": req.question, "chat_history": history.messages}
            )
            history.add_user_message(req.question)
            history.add_ai_message(result["output"])
            return ChatResponse(answer=result["output"])

        result = session["chain"].invoke(
            {"question": req.question},
            config={"configurable": {"session_id": req.session_id}},
        )
        return ChatResponse(
            answer=result.answer,
            key_points=result.key_points,
            confidence=result.confidence,
        )
    except Exception as e:
        logger.warning("Chat failed: %s", type(e).__name__)
        raise inference_error(e) from e


@app.post("/api/chat/stream")
async def chat_stream(req: ChatRequest):
    session = SESSIONS.get(req.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found. Load a video first.")

    async def event_generator():
        try:
            async for token in session["stream_chain"].astream(
                {"question": req.question},
                config={"configurable": {"session_id": req.session_id}}
            ):
                if token:
                    data = json.dumps({"token": token})
                    yield f"data: {data}\n\n"

            yield "data: [DONE]\n\n"
        except Exception as err:
            logger.warning("Streaming chat failed: %s", type(err).__name__)
            failure = inference_error(err)
            err_data = json.dumps({"error": failure.detail, "status": failure.status_code})
            yield f"data: {err_data}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )


@app.post("/api/session/clear")
def clear_session(req: ClearRequest):
    if req.session_id not in SESSIONS:
        raise HTTPException(status_code=404, detail="Session expired. Load the video again.")
    clear_session_history(req.session_id)
    return {"status": "cleared"}


@app.get("/api/health")
def health():
    return {"status": "ok"}
