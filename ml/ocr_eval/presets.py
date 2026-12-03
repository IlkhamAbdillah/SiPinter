"""Model presets: which backend, model id, prompt and the command that serves it."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

# Instruction for general VLMs. Asks for the text exactly as written: a model that
# "fixes" a student's spelling would change what gets graded.
TRANSCRIBE_PROMPT = (
    "Transcribe all handwritten and printed text in this image exactly as written. "
    "The text is mostly in Indonesian. Keep the student's spelling mistakes; do not "
    "correct, translate, summarize or add anything. Keep line breaks. If a word is "
    "unreadable, write [?] instead of guessing. Output only the transcription."
)

_LIGHTON_SERVE = (
    "vllm serve {model} --limit-mm-per-prompt '{{\"image\": 1}}' "
    "--mm-processor-cache-gb 0 --no-enable-prefix-caching{fit}"
)

# Lets a 1-2B model start on an 8 GB laptop GPU (e.g. RTX 4060) with room for one page.
_FIT_8GB = " --gpu-memory-utilization 0.85 --max-model-len 8192"


@dataclass(frozen=True)
class Preset:
    backend: str  # "openai", "chandra" or "file"
    model: str = ""
    prompt: str = ""
    params: dict[str, Any] = field(default_factory=dict)
    serve: str = ""  # how to start the server, shown in --list
    note: str = ""


PRESETS: dict[str, Preset] = {
    "lightonocr-2-base": Preset(
        backend="openai",
        model="lightonai/LightOnOCR-2-1B-base",
        params={"temperature": 0.2, "top_p": 0.9},
        serve=_LIGHTON_SERVE.format(model="lightonai/LightOnOCR-2-1B-base", fit=_FIT_8GB),
        note="Official base checkpoint for fine-tuning; fits 8 GB; Apache-2.0",
    ),
    "lightonocr-3": Preset(
        backend="openai",
        model="lightonai/LightOnOCR-3-1B",
        params={"temperature": 0.2, "top_p": 0.9},
        serve=_LIGHTON_SERVE.format(model="lightonai/LightOnOCR-3-1B", fit=_FIT_8GB),
        note="Newest LightOnOCR; same architecture as v2; fits 8 GB; Apache-2.0",
    ),
    "qwen3-vl-2b": Preset(
        backend="openai",
        model="Qwen/Qwen3-VL-2B-Instruct",
        prompt=TRANSCRIBE_PROMPT,
        # On 8 GB, weights (4 GB) + vision-encoder profiling (1.8 GB) leave no room for the
        # default KV cache, so pin a small one and a 4k context.
        serve="vllm serve Qwen/Qwen3-VL-2B-Instruct --limit-mm-per-prompt '{\"image\": 1}'"
        " --max-model-len 4096 --max-num-seqs 4 --kv-cache-memory 650000000",
        note="General VLM, best fine-tuning tooling; fits 8 GB (4k context); Apache-2.0",
    ),
    "qwen3-vl-4b": Preset(
        backend="openai",
        model="Qwen/Qwen3-VL-4B-Instruct",
        prompt=TRANSCRIBE_PROMPT,
        serve="vllm serve Qwen/Qwen3-VL-4B-Instruct --limit-mm-per-prompt '{\"image\": 1}'",
        note="General VLM; needs a 16 GB+ GPU (Kaggle T4/RunPod); Apache-2.0",
    ),
    "qwen3-vl-4b-awq": Preset(
        backend="openai",
        model="cyankiwi/Qwen3-VL-4B-Instruct-AWQ-4bit",
        prompt=TRANSCRIBE_PROMPT,
        # 4.4 GB of weights: same squeeze as qwen3-vl-2b on an 8 GB card.
        serve="vllm serve cyankiwi/Qwen3-VL-4B-Instruct-AWQ-4bit --limit-mm-per-prompt '{\"image\": 1}'"
        " --max-model-len 4096 --max-num-seqs 4 --kv-cache-memory 650000000",
        note="Qwen3-VL-4B, community AWQ 4-bit; OCR + grading in one model; fits 8 GB (4k context); Apache-2.0",
    ),
    "nemotron-vl-free": Preset(
        backend="openai",
        model="nvidia/nemotron-3.5-super-vl:free",
        prompt=TRANSCRIBE_PROMPT,
        # Reasoning tokens would eat the small max_tokens budget and leave an empty answer.
        params={"extra_body": {"reasoning": {"enabled": False}}},
        serve="hosted: --base-url https://openrouter.ai/api/v1 --api-key-env OPENROUTER_API_KEY",
        note="OpenRouter free tier (20 req/min, 50 req/day below 10 credits); never send student scans",
    ),
    "qwen2.5-vl-7b": Preset(
        backend="openai",
        model="qwen2.5vl:7b",
        prompt=TRANSCRIBE_PROMPT,
        serve="ollama pull qwen2.5vl:7b && ollama serve  (--base-url http://<host>:11434/v1)",
        note="Model named in docs/Moduls/architecture.md; self-hosted with Ollama; not on OpenRouter",
    ),
    "chandra-2": Preset(
        backend="chandra",
        serve="pip install chandra-ocr && chandra_vllm",
        note="Strongest handwriting claim; modified OpenRAIL-M license; 24 GB GPU (RunPod L4/A10)",
    ),
    "file": Preset(
        backend="file",
        note="Score an existing predictions JSONL (--predictions-file)",
    ),
}
