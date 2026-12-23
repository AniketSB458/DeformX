from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "DeformX"
    APP_TAGLINE: str = "Simulate. Predict. Optimize."
    APP_VERSION: str = "0.1.0"
    APP_ENV: str = "development"
    API_V1_PREFIX: str = "/api/v1"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Resource & Concurrency Controls (8 GB RAM macOS safe defaults)
    MAX_CONCURRENT_FEA_JOBS: int = 1
    DEFORMX_STORAGE_DIR: str = "../storage"
    DEFORMX_MAX_MESH_NODES_DEV: int = 15000

    # NVIDIA NIM API (Backend ONLY)
    NVIDIA_API_KEY: str = ""
    NVIDIA_MODEL: str = "nvidia/nemotron-3.5-lightning-30b-a3b"

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def storage_path(self) -> Path:
        return Path(self.DEFORMX_STORAGE_DIR).resolve()


@lru_cache
def get_settings() -> Settings:
    return Settings()
