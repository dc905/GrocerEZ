from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .routers import chef, products, users

app = FastAPI(title="GrocerEZ API", version="0.1.0")

# The Expo dev client / web preview runs on another origin during development.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

app.include_router(products.router)
app.include_router(chef.router)
app.include_router(users.router)


@app.get("/health")
def health() -> dict:
    return {"ok": True}
