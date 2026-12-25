# YouTube Sage

**Chat with a YouTube video. Jump straight to the moment that answers your question.**

[Open the app](https://youyap.vercel.app) · [API health](https://youyap.vercel.app/api/health) · [Report an issue](https://github.com/Sreekar-2612/Youtube-Sage/issues)

YouTube Sage turns public video captions into a searchable workspace. Paste a link, inspect the video, and ask a question in your own words. Responses stream into the chat, and timestamp citations open the matching section of the embedded player.

## Try it

1. Continue as a guest on the live site.
2. Paste a YouTube link or video ID, pick an available model, and click **Inspect**.
3. Try a phrase from the video or ask for an overview. Caption search returns relevant excerpts. With an AI model configured, you can ask a question in your own words.
4. Click a timestamp in the answer to jump to the cited moment. With AI enabled, turn on **Agent Mode** to ask for chapters, a study quiz, or a list of tools mentioned.

If automatic caption lookup is unavailable, open **Attach captions** and paste the text from YouTube’s **Show transcript** panel, or select a `.vtt`, `.srt`, or `.txt` file up to 500 KB, and inspect the same URL. Timestamped VTT and SRT files retain seekable citations. Plain text works as context without timestamps.

## How it works

```mermaid
flowchart LR
    A["YouTube link or uploaded captions"] --> B["Vercel caption loader"]
    B --> C["Timestamped transcript chunks"]
    C --> F["Caption relevance ranking"]
    I["Question and recent turns"] --> F
    F --> G["Vercel AI Gateway"]
    G --> H["Streaming answer and clickable citations"]
    F --> J["Caption search when AI is unavailable"]
```

The live site loads existing captions, groups them into short timestamped excerpts, and keeps the index and conversation in the current browser tab. The Vercel API ranks the excerpts for each question and streams a grounded answer. Caption search can return matching excerpts when the model is unavailable. Temporary chat uses the AI model without requiring a video.

| Layer | Tools |
| --- | --- |
| Browser | React 18, Vite, Tailwind CSS, React Markdown, Google Fonts and Material Symbols |
| Production API | Node.js Vercel Functions, same-origin JSON and Server-Sent Events |
| Inference | Caption search by default, optional GPT-OSS 20B through Groq or Gemini Flash Lite through Vercel AI Gateway |
| Captions and player | YouTube captions and metadata, optional Supadata native caption lookup, pasted text and VTT/SRT/TXT, YouTube privacy-enhanced embed |
| Self-hosted API | Python 3.11, FastAPI, Uvicorn, LangChain, FAISS, BM25, Groq or Hugging Face, optional MiniLM embeddings and Google profile sign-in |

## Run the self-hosted API locally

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

1. Import the GitHub repository into Vercel, select Vite, and set the root directory to `frontend`. The included routing configuration serves the app and API on one origin. Leave `VITE_API_URL` unset to use this API.
2. For generative answers, set `GROQ_API_KEY` as a server environment variable, or enable project OIDC and set `ENABLE_AI_GATEWAY=true` on an account with AI Gateway access. A server-side `AI_GATEWAY_API_KEY` can also authenticate Gateway requests. With no provider configured, the site offers caption search.
3. Optionally set `SUPADATA_API_KEY` on the server to enable a second native caption source. The app uses only existing captions with this integration.
4. Check `/api/health` and `/api/config`, then inspect a video, ask a question, and click a citation.

The original FastAPI implementation can also be self-hosted. Import `render.yaml` for a Docker deployment or run the local commands above. Set the frontend’s `VITE_API_URL` to that API and allow your frontend origin in `CORS_ORIGINS`.

See the [Vercel AI Gateway authentication guide](https://vercel.com/docs/ai-gateway/authentication-and-byok) and the [Supadata native caption API](https://docs.supadata.ai/get-transcript).

## Verify or troubleshoot

```bash
# In backend/ with the Python environment activated
python tests/run_all_tests.py

# In frontend/
npm ci
npm test
npm run build
npm audit
```

- **AI is temporarily unavailable.** Caption search can still return matching excerpts. General chat requires a working model and available Gateway quota.
- **Captions could not be fetched.** Open the video’s Show transcript panel and paste its text, or upload a caption file. YouTube can restrict caption requests from hosting networks.
- **Session closed.** The live app keeps your session in the browser tab. Reloading rebuilds the workspace from a new inspection.

### API map

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Process health |
| GET | `/api/config` | Model choices, enabled providers, optional Google client ID |
| POST | `/api/session/load` | Load a video, index supplied captions, or open a temporary chat |
| POST | `/api/chat/stream` | Stream an answer as Server-Sent Events |
| POST | `/api/chat` | Return a JSON answer with optional agent tool calls |
| POST | `/api/session/clear` | Clear the active conversation while retaining its index |
| POST | `/api/auth/google` | Optional Google profile sign-in on the self-hosted API |

The live app offers guest access. With AI selected, relevant caption excerpts, recent turns, and the question are sent to the inference provider. Temporary chat keeps the conversation out of the app's history view.
