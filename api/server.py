"""FastAPI server streaming algorithm visualization events."""
import json
import sys
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from algorithm_stream import run_pipeline_stream  # noqa: E402

app = FastAPI(title="Crime Predictor Visualization API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

DATASET_PATH = ROOT / "crime_dataset.csv"
FRONTEND_DIST = ROOT / "frontend" / "dist"


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "dataset": str(DATASET_PATH),
        "dataset_exists": DATASET_PATH.exists(),
    }


@app.get("/api/dataset/preview")
def dataset_preview(limit: int = 20):
    import pandas as pd

    df = pd.read_csv(DATASET_PATH, nrows=limit)
    return {
        "total_estimate": sum(1 for _ in open(DATASET_PATH, encoding="utf-8")) - 1,
        "preview": df.to_dict(orient="records"),
        "columns": list(df.columns),
    }


@app.get("/api/run/{algorithm}")
def run_algorithm(algorithm: str):
    if algorithm not in ("kmeans", "genetic", "both"):
        algorithm = "kmeans"

    def event_stream():
        for event in run_pipeline_stream(str(DATASET_PATH), algorithm=algorithm):
            yield f"data: {json.dumps(event)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
