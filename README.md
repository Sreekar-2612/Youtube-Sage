# YouTube Sage

**Chat with a YouTube video. Jump straight to the moment that answers your question.**

[Open the app](https://youyap.vercel.app) · [FastAPI reference](https://youtube-sage-backend.onrender.com/docs) · [Report an issue](https://github.com/Sreekar-2612/Youtube-Sage/issues)

YouTube Sage turns public video captions into a searchable workspace. Paste a link, inspect the video, and ask a question in your own words. Responses stream into the chat, and timestamp citations open the matching section of the embedded player.

## Try it

1. Continue as a guest or sign in with Google if the deployment offers it.
2. Paste a YouTube link or video ID, pick an available model, and click **Inspect**.
3. Ask a question like “What are the three most useful ideas in this video?” or “Where does the speaker walk through the example?”
4. Click a timestamp in the answer to jump to the cited moment. Turn on **Agent Mode** to ask for chapters, a study quiz, or a list of tools mentioned.

If captions are unavailable from the server, open **Attach captions**, select a `.vtt`, `.srt`, or `.txt` file up to 500 KB, and inspect the same URL. Timestamped VTT and SRT files retain seekable citations. Plain text works as context without timestamps.

## How it works

```mermaid
flowchart LR
    A["YouTube link or uploaded captions"] --> B["FastAPI caption loader"]
    B --> C["Overlapping transcript chunks"]
    C --> D["FAISS vector index"]
    C --> E["BM25 keyword index"]
    D --> F["Reciprocal rank fusion"]
    E --> F
    F --> G["LangChain + hosted model"]
    G --> H["Streaming answer and clickable citations"]
    I["Question and chat history"] --> F
```

YouTube Sage groups timestamped captions into overlapping 75-second windows. FAISS and BM25 rank the transcript independently, then reciprocal rank fusion combines their results. The model uses the best matching excerpts and the chat history to answer. The overview on load draws on samples across the video. Temporary chat starts a fresh conversation in the same app without indexing a video.

| Layer | Tools |
| --- | --- |
| Browser | React 18, Vite, Tailwind CSS, React Markdown, Google Fonts and Material Symbols |
| API | Python 3.11, FastAPI, Pydantic, Uvicorn, python-dotenv |
| Captions and video | youtube-transcript-api, a timestamped text fallback from youtube-transcript.ai, optional caption uploads, Noembed metadata, YouTube's privacy-enhanced embed |
| Retrieval | LangChain, rolling timestamp windows, FAISS CPU, BM25, reciprocal rank fusion |
| Embeddings | Lightweight token vectors by default on Render, optional Sentence Transformers with `all-MiniLM-L6-v2` |
| Inference | Groq GPT-OSS 20B and 120B, optional Hugging Face Inference Providers through its OpenAI-compatible endpoint |
| Delivery | Server-Sent Events for regular chat, JSON for tool calling, optional Google Identity Services |
| Hosting | Vercel static frontend, Dockerized API on Render |

## Run locally

Install **Python 3.11**, **Node.js 22 or 24**, and npm. Clone this repository, then use two terminals.

```bash
git clone https://github.com/Sreekar-2612/Youtube-Sage.git
cd Youtube-Sage/backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

On Windows PowerShell, activate with `.\.venv\Scripts\Activate.ps1` and copy with `Copy-Item .env.example .env`. Set an inference key in `backend/.env`, then run:

```bash
python -m uvicorn main:app --reload
```

```bash
cd Youtube-Sage/frontend
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). The API listens on [localhost:8000](http://localhost:8000/docs). For a local production build, copy `frontend/.env.example` to `frontend/.env` before running `npm run build` and `npm run preview`.

| Variable | Where | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | Backend | Enables Groq models. Create a key in [Groq Console](https://console.groq.com/keys). |
| `HUGGINGFACEHUB_API_TOKEN` | Backend | Enables Hugging Face models. Use a token authorized for Inference Providers. |
| `HF_MODEL_ID` | Backend | Optional Hugging Face model override. Defaults to `openai/gpt-oss-20b`. Pick a chat model that supports tool calling to use Agent Mode. |
| `GOOGLE_CLIENT_ID` | Backend | Optional Google OAuth web client ID. Register the frontend origins in Google Cloud. Guest access works without it. |
| `CORS_ORIGINS` | Backend | Comma-separated frontend origins, including scheme and port if needed. |
| `FORCE_LIGHTWEIGHT_EMBEDDINGS` | Backend | Set to `true` for the minimal runtime. To use MiniLM, install `sentence-transformers==3.3.1` and set this to `false`. The first load downloads the model. |
| `VITE_API_URL` | Frontend | Base URL of the API. Vite reads it at build time. |

Keep provider keys in backend environment variables. Values prefixed with `VITE_` are included in the public browser bundle.

## Deploy

1. **Render API.** Import `render.yaml` as a Blueprint for a new service, or configure an existing Docker service with root directory `backend`, Dockerfile path `./Dockerfile`, and health check `/api/health`. Set the inference key and the frontend origin in Render. Run one instance and one Uvicorn worker because sessions live in process memory.
2. **Vercel frontend.** Import the same GitHub repository, select Vite, and set the root directory to `frontend`. The supplied `vercel.json` proxies `/api/*` to the production Render service. For a different service, update that destination or set `VITE_API_URL` and allow the frontend origin in `CORS_ORIGINS`.
3. **Smoke check.** Confirm `/api/health` returns `{"status":"ok"}`, then inspect a captioned video, stream a question, and click a citation. Try a caption upload and an Agent Mode request if the chosen model supports tools.

See the [Render Blueprint reference](https://render.com/docs/blueprint-spec) and [Vercel Git integration](https://vercel.com/docs/git) for hosting settings.

## Verify or troubleshoot

```bash
# In backend/ with the Python environment activated
python tests/run_all_tests.py

# In frontend/
npm ci
npm run build
npm audit
```

- **No inference provider available:** Add a Groq or Hugging Face credential to the backend and restart or redeploy it.
- **A video cannot be inspected:** Public and auto-generated captions vary by video and hosting network. Supply captions you have access to or try another video.
- **Session expired:** Reload the video to rebuild the index. The backend stores up to 50 recent sessions in memory. Restarts, redeployments, and eviction clear server-side session state.
- **First request is slow:** A free Render instance can sleep and take time to start. Retry once the health endpoint responds.
- **Preview cannot reach the API:** Verify `VITE_API_URL` and include the preview site's origin in `CORS_ORIGINS`.

### API map

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Process health |
| GET | `/api/config` | Model choices, enabled providers, optional Google client ID |
| POST | `/api/session/load` | Load a video, index supplied captions, or open a temporary chat |
| POST | `/api/chat/stream` | Stream an answer as Server-Sent Events |
| POST | `/api/chat` | Return a JSON answer with optional agent tool calls |
| POST | `/api/session/clear` | Clear the active conversation while retaining its index |
| POST | `/api/auth/google` | Verify a Google ID token for the optional profile |

Guest access and Google profile sign-in use the same public API. Transcript excerpts and questions are sent to the selected inference provider. Temporary chat keeps the conversation out of the app's history view.
