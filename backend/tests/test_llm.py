import httpx

from app import llm


def test_no_provider_by_default(monkeypatch):
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    assert llm.get_provider() is None
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    assert llm.get_provider() is None  # no key: rules instead of a crash


def test_groq_provider_from_env(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    monkeypatch.setenv("LLM_MODEL", "some-model")
    p = llm.get_provider()
    assert p.name == "groq" and p.model == "some-model" and p.base_url.startswith("https://api.groq.com")


def test_complete_and_errors():
    seen = {}

    def ok(request: httpx.Request):
        seen["auth"] = request.headers["authorization"]
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"picks": []}'}}]})

    p = llm.OpenAICompatible("t", "https://x.test/v1", "k", "m", client=httpx.Client(transport=httpx.MockTransport(ok)))
    assert p.complete([{"role": "user", "content": "hi"}]) == '{"picks": []}'
    assert seen["auth"] == "Bearer k"

    for resp in (httpx.Response(429, json={}), httpx.Response(200, json={"weird": 1})):
        bad = llm.OpenAICompatible(
            "t", "https://x.test/v1", "k", "m", client=httpx.Client(transport=httpx.MockTransport(lambda r, x=resp: x))
        )
        assert bad.complete([]) is None
