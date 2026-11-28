"""One small interface for every AI provider, picked by environment variables.

    LLM_PROVIDER=none        # default: no AI, Chef uses its own ranking rules
    LLM_PROVIDER=groq        # free plan: needs GROQ_API_KEY (console.groq.com)
    LLM_MODEL=...            # optional; check the provider's current model list
    LLM_PROVIDER=openai_compatible  LLM_BASE_URL=...  LLM_API_KEY=...   # any other OpenAI-style API

Switching to a paid model later is a config change, not a code change. Every
call has a short timeout and any error returns None, so the app falls back to
the rules instead of failing.
"""

from __future__ import annotations

import os
from typing import Protocol

import httpx

TIMEOUT_S = 12.0
DEFAULTS = {
    "groq": ("https://api.groq.com/openai/v1", "GROQ_API_KEY", "openai/gpt-oss-120b"),
}


class ChatProvider(Protocol):
    name: str

    def complete(self, messages: list[dict]) -> str | None: ...


class OpenAICompatible:
    """Groq, OpenAI, Together, a local server... anything with /chat/completions."""

    def __init__(self, name: str, base_url: str, api_key: str, model: str, client: httpx.Client | None = None):
        self.name = name
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.client = client

    def complete(self, messages: list[dict]) -> str | None:
        try:
            c = self.client or httpx.Client(timeout=TIMEOUT_S)
            res = c.post(
                f"{self.base_url}/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": self.model,
                    "messages": messages,
                    "temperature": 0.4,
                    "max_tokens": 400,
                    "response_format": {"type": "json_object"},
                },
            )
            res.raise_for_status()
            return res.json()["choices"][0]["message"]["content"]
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError):
            return None


def get_provider() -> ChatProvider | None:
    name = os.environ.get("LLM_PROVIDER", "none").strip().lower()
    if name in ("", "none"):
        return None
    if name in DEFAULTS:
        base, key_var, model = DEFAULTS[name]
        key = os.environ.get(key_var) or os.environ.get("LLM_API_KEY")
        if not key:
            return None
        return OpenAICompatible(name, os.environ.get("LLM_BASE_URL", base), key, os.environ.get("LLM_MODEL", model))
    if name == "openai_compatible":
        base, key, model = (os.environ.get(v) for v in ("LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"))
        return OpenAICompatible(name, base, key, model) if base and key and model else None
    return None
