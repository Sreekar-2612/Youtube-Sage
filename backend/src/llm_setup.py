"""Create chat clients for the configured inference providers."""

from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI

from src.config import GROQ_API_KEY, GROQ_MODEL_OPTIONS, HF_MODEL_OPTIONS, HF_TOKEN


def get_groq_llm(model_name: str, temperature: float = 0.5):
    if not GROQ_API_KEY:
        raise ValueError("Groq inference is unavailable. Set GROQ_API_KEY on the server.")
    return ChatGroq(
        model=model_name,
        api_key=GROQ_API_KEY,
        temperature=temperature,
        max_tokens=2048,
        model_kwargs={"reasoning_format": "hidden", "reasoning_effort": "low"},
        timeout=40,
        max_retries=1,
    )


def get_hf_llm(model_name: str, temperature: float = 0.5):
    if not HF_TOKEN:
        raise ValueError("Hugging Face inference is unavailable. Set HUGGINGFACEHUB_API_TOKEN on the server.")
    return ChatOpenAI(
        base_url="https://router.huggingface.co/v1",
        api_key=HF_TOKEN,
        model=model_name,
        temperature=temperature,
        max_tokens=2048,
        timeout=40,
        max_retries=1,
    )


def get_llm(provider: str, model_name: str, temperature: float = 0.5):
    if provider == "groq" and model_name in GROQ_MODEL_OPTIONS.values():
        return get_groq_llm(model_name, temperature)
    if provider == "huggingface" and model_name in HF_MODEL_OPTIONS.values():
        return get_hf_llm(model_name, temperature)
    raise ValueError("Choose a model from the selected provider and try again.")
