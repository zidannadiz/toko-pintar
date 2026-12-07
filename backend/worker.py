"""Cloudflare Python Worker entrypoint for the existing FastAPI API."""
from workers import asgi

from server import app

Default = asgi.entrypoint(app)
