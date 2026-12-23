"""
Micro-CNN Digit Trainer & Pure-Rust (`tract-onnx`) ONNX Exporter.

Usage:
  python train_model.py --data ./raw_dataset --out ./output/pubg_digits_v1.onnx
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path
from typing import Tuple

import numpy as np
import onnx
import onnxruntime as ort
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

from augment import (
    CLASS_FOLDERS,
    NUM_CLASSES,
    TENSOR_H,
    TENSOR_W,
    build_augmented_dataset,
)

HARD_PAIRS = [
    (0, 8, "0 vs 8"),
    (3, 8, "3 vs 8"),
    (5, 6, "5 vs 6"),
    (1, 7, "1 vs 7"),
    (1, 10, "1 vs NOISE"),
]


class PubgDigitMicroCNN(nn.Module):
    """Compact 3-block Conv2d + BatchNorm + ReLU + MaxPool -> GlobalAvgPool -> 11 logits (<200KB FP32)."""

    def __init__(self, num_classes: int = NUM_CLASSES) -> None:
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(1, 24, kernel_size=3, padding=1, bias=False),
            nn.BatchNorm2d(24),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(kernel_size=2, stride=2),  # 24x16 -> 12x8
            nn.Conv2d(24, 48, kernel_size=3, padding=1, bias=False),
            nn.BatchNorm2d(48),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(kernel_size=2, stride=2),  # 12x8 -> 6x4
            nn.Conv2d(48, 64, kernel_size=3, padding=1, bias=False),
            nn.BatchNorm2d(64),
            nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d((1, 1)),         # 6x4 -> 1x1
        )
        self.classifier = nn.Sequential(
            nn.Flatten(),
            nn.Dropout(0.15),
            nn.Linear(64, 32),
            nn.ReLU(inplace=True),
            nn.Linear(32, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.classifier(self.features(x))


def evaluate_model(
    model: nn.Module,
    loader: DataLoader,
    device: torch.device,
) -> Tuple[float, np.ndarray]:
    model.eval()
    conf = np.zeros((NUM_CLASSES, NUM_CLASSES), dtype=np.int64)
    with torch.no_grad():
        for xb, yb in loader:
            xb = xb.to(device)
            preds = model(xb).argmax(dim=1).cpu().numpy()
            truth = yb.numpy()
            for t, p in zip(truth, preds):
                conf[t, p] += 1
    correct = int(np.trace(conf))
    total = int(conf.sum())
    acc = (correct / total) if total > 0 else 0.0
    return acc, conf


def print_confusion_report(conf: np.ndarray) -> None:
    print("\n--- Per-Class Validation Accuracy ---")
    for cls_idx, name in enumerate(CLASS_FOLDERS):
        row_sum = int(conf[cls_idx].sum())
        cls_acc = (conf[cls_idx, cls_idx] / row_sum * 100.0) if row_sum > 0 else 0.0
        print(f"  Class {name:>8s}: {conf[cls_idx, cls_idx]:>4d}/{row_sum:<4d} ({cls_acc:5.1f}%)")

    print("\n--- Confusable Digit Pair Audit ---")
    for a, b, label in HARD_PAIRS:
        err_ab = int(conf[a, b])
        err_ba = int(conf[b, a])
        print(f"  {label:<12s} | {a}->{b}: {err_ab:<3d} | {b}->{a}: {err_ba:<3d}")

    print("\n--- 11x11 Confusion Matrix (rows=true 0..9,10 | cols=pred) ---")
    header = "     " + " ".join(f"{i:>4d}" for i in range(NUM_CLASSES))
    print(header)
    for i in range(NUM_CLASSES):
        row_vals = " ".join(f"{int(conf[i, j]):>4d}" for j in range(NUM_CLASSES))
        print(f"  {i:>2d} {row_vals}")


def export_and_verify_onnx(
    model: nn.Module,
    out_path: Path,
) -> float:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    model_cpu = model.cpu().eval()
    dummy_in = torch.rand(1, 1, TENSOR_H, TENSOR_W, dtype=torch.float32)

    export_kwargs = dict(
        args=(dummy_in,),
        f=str(out_path),
        export_params=True,
        opset_version=13,
        do_constant_folding=True,
        input_names=["input"],
        output_names=["logits"],
        dynamic_axes={"input": {0: "batch"}, "logits": {0: "batch"}},
    )
    # Force legacy TorchScript ONNX exporter on PyTorch >=2.5 so opset 13 embeds cleanly in 1 file
    try:
        torch.onnx.export(model_cpu, dynamo=False, **export_kwargs)
    except TypeError:
        torch.onnx.export(model_cpu, **export_kwargs)

    onnx_model = onnx.load(str(out_path))
    onnx.checker.check_model(onnx_model)

    size_kb = out_path.stat().st_size / 1024.0
    if size_kb >= 500.0:
        raise RuntimeError(f"Exported ONNX exceeds 500KB budget: {size_kb:.1f} KB")

    # PyTorch vs ONNX Runtime numeric parity check
    test_np = np.random.default_rng(7).random((8, 1, TENSOR_H, TENSOR_W), dtype=np.float32)
    with torch.no_grad():
        torch_out = model_cpu(torch.from_numpy(test_np)).numpy()

    sess = ort.InferenceSession(str(out_path), providers=["CPUExecutionProvider"])
    t0 = time.perf_counter()
    ort_out = sess.run(["logits"], {"input": test_np})[0]
    ms_per_digit = ((time.perf_counter() - t0) * 1000.0) / float(test_np.shape[0])

    max_diff = float(np.max(np.abs(torch_out - ort_out)))
    print(
        f"\n[ONNX Verified] {out_path} ({size_kb:.1f} KB) | opset=13 | "
        f"max_diff={max_diff:.2e} | CPU latency={ms_per_digit:.3f} ms/digit"
    )
    if max_diff >= 1e-5:
        raise RuntimeError(f"PyTorch vs ONNX parity check failed: max_diff={max_diff} >= 1e-5")
    return max_diff


def main() -> None:
    parser = argparse.ArgumentParser(description="Train ScrimHub PUBG Mobile Micro-CNN & export ONNX")
    parser.add_argument("--data", type=Path, default=Path("./raw_dataset"), help="Exported raw_dataset folder")
    parser.add_argument("--out", type=Path, default=Path("./output/pubg_digits_v1.onnx"), help="Output ONNX file")
    parser.add_argument("--per-class", type=int, default=600, help="Augmented training samples per class (600x11=6600)")
    parser.add_argument("--epochs", type=int, default=22, help="Training epochs")
    parser.add_argument("--batch-size", type=int, default=64, help="Mini-batch size")
    parser.add_argument("--lr", type=float, default=1.5e-3, help="Initial AdamW learning rate")
    args = parser.parse_args()

    print(f"[1/4] Building synthetic translucent-noise dataset from {args.data} ...")
    X_tr, y_tr, X_va, y_va, real_counts = build_augmented_dataset(
        args.data,
        target_per_class=args.per_class,
    )
    print(f"      Real samples found: {real_counts}")
    print(f"      Train tensor: {X_tr.shape} ({X_tr.dtype}) | Val tensor: {X_va.shape}")

    train_loader = DataLoader(
        TensorDataset(torch.from_numpy(X_tr), torch.from_numpy(y_tr)),
        batch_size=args.batch_size,
        shuffle=True,
    )
    val_loader = DataLoader(
        TensorDataset(torch.from_numpy(X_va), torch.from_numpy(y_va)),
        batch_size=128,
        shuffle=False,
    )

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = PubgDigitMicroCNN().to(device)
    param_count = sum(p.numel() for p in model.parameters())
    print(f"[2/4] PubgDigitMicroCNN initialized on {device} ({param_count:,} params)")

    criterion = nn.CrossEntropyLoss(label_smoothing=0.05)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs)

    best_acc = -1.0
    best_state = None
    best_conf = None

    print(f"[3/4] Training for {args.epochs} epochs ...")
    for epoch in range(1, args.epochs + 1):
        model.train()
        running_loss = 0.0
        for xb, yb in train_loader:
            xb, yb = xb.to(device), yb.to(device)
            optimizer.zero_grad()
            loss = criterion(model(xb), yb)
            loss.backward()
            optimizer.step()
            running_loss += float(loss.item()) * xb.size(0)
        scheduler.step()

        val_acc, conf = evaluate_model(model, val_loader, device)
        avg_loss = running_loss / max(1, len(X_tr))
        if val_acc >= best_acc:
            best_acc = val_acc
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            best_conf = conf

        if epoch == 1 or epoch % 5 == 0 or epoch == args.epochs:
            print(f"      Epoch {epoch:>2d}/{args.epochs} | loss={avg_loss:.4f} | val_acc={val_acc * 100:.2f}%")

    if best_state is not None:
        model.load_state_dict(best_state)
    print(f"\nBest Validation Accuracy: {best_acc * 100:.2f}%")
    if best_conf is not None:
        print_confusion_report(best_conf)

    print(f"\n[4/4] Exporting opset=13 ONNX to {args.out} ...")
    export_and_verify_onnx(model, args.out)


if __name__ == "__main__":
    main()
