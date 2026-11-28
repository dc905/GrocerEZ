from app import auth


def test_password_hash_roundtrip():
    h = auth.hash_password("correct horse")
    assert h.startswith("scrypt$") and "correct horse" not in h
    assert auth.verify_password("correct horse", h)
    assert not auth.verify_password("wrong", h)
    assert not auth.verify_password("x", None)
    assert not auth.verify_password("x", "garbage")
    assert auth.hash_password("same") != auth.hash_password("same")  # salted


def test_tokens_are_random_and_hashed():
    a, b = auth.new_token(), auth.new_token()
    assert a != b and len(a) >= 40
    assert auth.token_hash(a) != a and len(auth.token_hash(a)) == 64


def test_bearer_parsing():
    assert auth._bearer("Bearer abc") == "abc"
    assert auth._bearer("bearer  abc ") == "abc"
    assert auth._bearer("Basic abc") is None
    assert auth._bearer(None) is None
