# ScrimHub PUBG Mobile Digit Micro-CNN Trainer (`ml-trainer`)

Self-contained PyTorch training pipeline that expands a small set of real GameLoop crops (`20–100+` labeled images exported from ScrimHub's **AI Dataset Labeler**) into **6,600+ translucent-noise training samples** and exports a `<500KB` ONNX model (`opset=13`) compatible with pure-Rust `tract-onnx`.

## Locked Tensor Contract

- **Input**: `"input"` — `NCHW [batch, 1, 24, 16]` (`float32`, continuous `0.0..1.0`, zero binary thresholding)
- **Output**: `"logits"` — `[batch, 11]` (`float32` logits for digits `0..9` + class `10 = NOISE/SLASH`)

## Setup

```bash
cd ml-trainer
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## One-Command Train & Export

1. Label crops inside ScrimHub Studio (**AI Dataset Labeler** tab) and click **Export Dataset for Python** (writes `ml-trainer/raw_dataset/<0..9 | 10_noise>/` + `metadata.json`).
2. Run training & ONNX verification:

```bash
python train_model.py --data ./raw_dataset --out ./output/pubg_digits_v1.onnx
```

Options:
- `--per-class 600` (default `600` × `11` classes = `6,600` samples)
- `--epochs 22`
- `--out ./output/pubg_digits_v2.onnx` (increment version tag when promoting new active models)
