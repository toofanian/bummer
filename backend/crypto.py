"""Encrypt/decrypt Spotify refresh tokens at rest using Fernet symmetric encryption."""

import logging
import os

from cryptography.fernet import Fernet

logger = logging.getLogger(__name__)

# Every Fernet token starts with this prefix (version byte + timestamp, base64)
FERNET_PREFIX = "gAAAAA"


def get_cipher() -> Fernet | None:
    """Return a Fernet cipher from TOKEN_ENCRYPTION_KEY, or None if not set."""
    key = os.getenv("TOKEN_ENCRYPTION_KEY")
    if not key:
        return None
    return Fernet(key.encode())


def encrypt_token(token: str) -> str:
    """Encrypt a token string. Returns plaintext if no key is configured."""
    cipher = get_cipher()
    if not cipher:
        return token
    return cipher.encrypt(token.encode()).decode()


def decrypt_token(token: str) -> str:
    """Decrypt a token string. Falls back to returning input on any error."""
    cipher = get_cipher()
    if not cipher:
        if token and token.startswith(FERNET_PREFIX):
            logger.warning(
                "Token looks Fernet-encrypted but TOKEN_ENCRYPTION_KEY is not set; "
                "returning ciphertext unchanged"
            )
        return token
    try:
        return cipher.decrypt(token.encode()).decode()
    except Exception:
        return token  # Graceful fallback for unencrypted tokens during migration
