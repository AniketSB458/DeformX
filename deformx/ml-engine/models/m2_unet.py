"""
M2 PyTorch U-Net CNN for full-field 2D von Mises stress and deformation map prediction.
Consumes fixed 64x64 geometry + hole-distance + load/material channels and predicts
(seqv_mpa, utot_mm) maps while evaluating global and hole-region errors separately.
"""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset


class DoubleConv(nn.Module):
    def __init__(self, in_ch: int, out_ch: int) -> None:
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(in_ch, out_ch, 3, padding=1),
            nn.BatchNorm2d(out_ch),
            nn.ReLU(inplace=True),
            nn.Conv2d(out_ch, out_ch, 3, padding=1),
            nn.BatchNorm2d(out_ch),
            nn.ReLU(inplace=True),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


class PlateUNet(nn.Module):
    def __init__(self, in_channels: int = 6, out_channels: int = 2, base_ch: int = 16) -> None:
        super().__init__()
        self.enc1 = DoubleConv(in_channels, base_ch)
        self.pool1 = nn.MaxPool2d(2)
        self.enc2 = DoubleConv(base_ch, base_ch * 2)
        self.pool2 = nn.MaxPool2d(2)
        self.bottleneck = DoubleConv(base_ch * 2, base_ch * 4)

        self.up2 = nn.ConvTranspose2d(base_ch * 4, base_ch * 2, kernel_size=2, stride=2)
        self.dec2 = DoubleConv(base_ch * 4, base_ch * 2)
        self.up1 = nn.ConvTranspose2d(base_ch * 2, base_ch, kernel_size=2, stride=2)
        self.dec1 = DoubleConv(base_ch * 2, base_ch)
        self.head = nn.Conv2d(base_ch, out_channels, kernel_size=1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        e1 = self.enc1(x)
        e2 = self.enc2(self.pool1(e1))
        b = self.bottleneck(self.pool2(e2))
        d2 = self.dec2(torch.cat([self.up2(b), e2], dim=1))
        d1 = self.dec1(torch.cat([self.up1(d2), e1], dim=1))
        return self.head(d1)


def load_unet_tensors(
    df: pd.DataFrame,
    dataset_dir: Path,
    stress_scale: float = 150.0,
    disp_scale: float = 0.05,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Build (X, Y, mask, hole_region_mask) arrays of shape (N, C, 64, 64)."""
    n = len(df)
    X = np.zeros((n, 6, 64, 64), dtype=np.float32)
    Y = np.zeros((n, 2, 64, 64), dtype=np.float32)
    masks = np.zeros((n, 64, 64), dtype=np.float32)
    hole_masks = np.zeros((n, 64, 64), dtype=np.float32)

    xs_norm = np.linspace(0.0, 1.0, 64, dtype=np.float32)
    ys_norm = np.linspace(0.0, 1.0, 64, dtype=np.float32)
    gx_n, gy_n = np.meshgrid(xs_norm, ys_norm)

    for idx, row in enumerate(df.itertuples(index=False)):
        npz_path = dataset_dir / str(row.fields_npz)
        data = np.load(npz_path)
        mask = data["grid_mask"].astype(np.float32)
        seqv = data["grid_seqv_mpa"].astype(np.float32)
        utot = data["grid_utot_mm"].astype(np.float32)

        L = float(row.plate_length_mm)
        W = float(row.plate_width_mm)
        cx = float(row.hole_center_x_mm)
        cy = float(row.hole_center_y_mm)
        r = float(row.hole_diameter_mm) / 2.0

        gx = gx_n * L
        gy = gy_n * W
        dist = np.hypot(gx - cx, gy - cy)
        sdf = (dist - r) / max(W, 1e-6)
        hole_ring = ((dist >= r) & (dist <= r + 0.15 * W)).astype(np.float32) * mask

        X[idx, 0] = mask
        X[idx, 1] = gx_n
        X[idx, 2] = gy_n
        X[idx, 3] = sdf
        X[idx, 4] = float(row.applied_traction_mpa) / 40.0
        X[idx, 5] = float(row.young_modulus_mpa) / 200000.0

        Y[idx, 0] = (seqv / stress_scale) * mask
        Y[idx, 1] = (utot / disp_scale) * mask
        masks[idx] = mask
        hole_masks[idx] = hole_ring

    return X, Y, masks, hole_masks


def train_and_evaluate_m2(
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    dataset_dir: str | Path,
    oor_df: pd.DataFrame | None = None,
    seed: int = 42,
    epochs: int = 20,
    batch_size: int = 32,
    lr: float = 1e-3,
    checkpoint_path: str | Path | None = None,
    preloaded: Dict[str, Any] | None = None,
) -> Dict[str, Any]:
    """Train M2 U-Net on train_df ONLY, track val_loss, and evaluate on test_df & oor_df."""
    torch.manual_seed(seed)
    torch.set_num_threads(1)
    np.random.seed(seed)
    device = torch.device("cpu")

    ds_path = Path(dataset_dir)
    if preloaded is not None:
        stress_scale = preloaded["stress_scale"]
        disp_scale = preloaded["disp_scale"]
        X_tr, Y_tr, M_tr, H_tr = preloaded["train"]
        X_va, Y_va, M_va, _ = preloaded["val"]
        X_te, Y_te, M_te, H_te = preloaded["test"]
    else:
        stress_scale = max(float(train_df["max_von_mises_mpa"].max()), 50.0)
        disp_scale = max(float(train_df["max_deformation_mm"].max()), 0.01)
        X_tr, Y_tr, M_tr, H_tr = load_unet_tensors(train_df, ds_path, stress_scale, disp_scale)
        X_va, Y_va, M_va, _ = load_unet_tensors(val_df, ds_path, stress_scale, disp_scale)
        X_te, Y_te, M_te, H_te = load_unet_tensors(test_df, ds_path, stress_scale, disp_scale)

    tr_loader = DataLoader(
        TensorDataset(torch.from_numpy(X_tr), torch.from_numpy(Y_tr), torch.from_numpy(M_tr), torch.from_numpy(H_tr)),
        batch_size=batch_size,
        shuffle=True,
    )
    va_loader = DataLoader(
        TensorDataset(torch.from_numpy(X_va), torch.from_numpy(Y_va), torch.from_numpy(M_va)),
        batch_size=batch_size,
        shuffle=False,
    )

    model = PlateUNet().to(device)
    opt = torch.optim.Adam(model.parameters(), lr=lr)

    train_losses: List[float] = []
    val_losses: List[float] = []
    t_train0 = time.perf_counter()

    for _ in range(epochs):
        model.train()
        tr_sum = 0.0
        for xb, yb, mb, hb in tr_loader:
            xb = xb.to(device)
            yb = yb.to(device)
            mb = mb.to(device).unsqueeze(1)
            hb = hb.to(device).unsqueeze(1)
            opt.zero_grad()
            pred = model(xb)
            weights = mb * (1.0 + 4.0 * hb)
            pix_loss = (((pred - yb) ** 2) * weights).sum() / weights.sum().clamp_min(1.0)
            pred_peak = (pred * mb).amax(dim=(2, 3))
            true_peak = (yb * mb).amax(dim=(2, 3))
            peak_loss = ((pred_peak - true_peak) ** 2).mean()
            loss = pix_loss + 0.5 * peak_loss
            loss.backward()
            opt.step()
            tr_sum += float(loss.item()) * len(xb)
        train_losses.append(round(tr_sum / max(1, len(X_tr)), 6))

        model.eval()
        va_sum = 0.0
        with torch.no_grad():
            for xb, yb, mb in va_loader:
                xb, yb, mb = xb.to(device), yb.to(device), mb.to(device).unsqueeze(1)
                pred = model(xb)
                loss = (((pred - yb) ** 2) * mb).sum() / mb.sum().clamp_min(1.0)
                va_sum += float(loss.item()) * len(xb)
        val_losses.append(round(va_sum / max(1, len(X_va)), 6))

    train_time = time.perf_counter() - t_train0

    def _predict_split(X_arr: np.ndarray, M_arr: np.ndarray, Y_arr: np.ndarray, H_arr: np.ndarray) -> Dict[str, Any]:
        model.eval()
        t0 = time.perf_counter()
        with torch.no_grad():
            preds = model(torch.from_numpy(X_arr).to(device)).cpu().numpy()
        inf_t = time.perf_counter() - t0

        pred_seqv = preds[:, 0] * stress_scale * M_arr
        pred_disp = preds[:, 1] * disp_scale * M_arr
        true_seqv = Y_arr[:, 0] * stress_scale * M_arr

        # Global map MAE & hole-region MAE
        valid_px = M_arr > 0.5
        hole_px = H_arr > 0.5
        map_mae = float(np.mean(np.abs(pred_seqv[valid_px] - true_seqv[valid_px]))) if np.any(valid_px) else 0.0
        hole_mae = float(np.mean(np.abs(pred_seqv[hole_px] - true_seqv[hole_px]))) if np.any(hole_px) else 0.0

        return {
            "pred_peak_stress": pred_seqv.reshape(len(X_arr), -1).max(axis=1),
            "pred_max_disp": pred_disp.reshape(len(X_arr), -1).max(axis=1),
            "map_stress_mae_mpa": round(map_mae, 4),
            "hole_region_stress_mae_mpa": round(hole_mae, 4),
            "inference_time_sec": round(inf_t, 6),
            "per_sample_ms": round((inf_t / max(1, len(X_arr))) * 1000.0, 4),
        }

    test_out = _predict_split(X_te, M_te, Y_te, H_te)
    out: Dict[str, Any] = {
        "seed": seed,
        "epochs": epochs,
        "device": str(device),
        "train_time_sec": round(train_time, 3),
        "train_losses": train_losses,
        "val_losses": val_losses,
        "test": test_out,
    }

    if oor_df is not None and len(oor_df) > 0:
        if preloaded is not None and "oor" in preloaded:
            X_o, Y_o, M_o, H_o = preloaded["oor"]
        else:
            X_o, Y_o, M_o, H_o = load_unet_tensors(oor_df, ds_path, stress_scale, disp_scale)
        out["oor"] = _predict_split(X_o, M_o, Y_o, H_o)

    if checkpoint_path is not None:
        cp = Path(checkpoint_path)
        cp.parent.mkdir(parents=True, exist_ok=True)
        torch.save(
            {
                "state_dict": model.state_dict(),
                "stress_scale": stress_scale,
                "disp_scale": disp_scale,
                "seed": seed,
                "epochs": epochs,
            },
            cp,
        )
        out["checkpoint_path"] = str(cp)

    return out
