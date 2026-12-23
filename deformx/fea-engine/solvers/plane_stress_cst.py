"""
2D Plane-Stress Linear Elastic Finite Element Solver (Constant Strain Triangle).
Generates a graded triangular mesh around a circular hole inside a rectangular plate,
solves K * u = f via SciPy sparse solver, and extracts nodal von Mises stress and displacements.
"""

from dataclasses import dataclass
from typing import Dict, List, Tuple
import time

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from scipy.spatial import Delaunay


@dataclass
class SampleFEAResult:
    nodes_xy: List[List[float]]
    triangles: List[List[int]]
    nodal_von_mises_mpa: List[float]
    nodal_sigma_x_mpa: List[float]
    nodal_sigma_y_mpa: List[float]
    nodal_ux_mm: List[float]
    nodal_uy_mm: List[float]
    peak_von_mises_mpa: float
    peak_sigma_x_mpa: float
    peak_sigma_y_mpa: float
    nominal_net_stress_mpa: float
    fea_kt: float
    analytical_kt: float
    kt_percent_diff: float
    max_displacement_mm: float
    node_count: int
    element_count: int
    execution_time_sec: float


def _generate_plate_with_hole_mesh(
    width: float,
    height: float,
    hole_d: float,
    cx: float,
    cy: float,
    n_radial: int = 14,
    n_theta: int = 64,
    n_edge: int = 18,
) -> Tuple[np.ndarray, np.ndarray]:
    """Generate a valid 2D triangular mesh with radial refinement around the circular hole."""
    r_hole = hole_d / 2.0
    max_r_x = min(cx, width - cx)
    max_r_y = min(cy, height - cy)
    r_ring_outer = min(max_r_x, max_r_y) * 0.85
    r_ring_outer = max(r_ring_outer, r_hole * 1.15)

    points: List[Tuple[float, float]] = []

    # 1. Concentric rings around the hole (graded finer near hole)
    thetas = np.linspace(0.0, 2.0 * np.pi, n_theta, endpoint=False)
    radii = r_hole + (r_ring_outer - r_hole) * (np.linspace(0.0, 1.0, n_radial) ** 1.4)
    for r in radii:
        for th in thetas:
            x = cx + r * np.cos(th)
            y = cy + r * np.sin(th)
            if 0.0 < x < width and 0.0 < y < height:
                points.append((float(x), float(y)))

    # 2. Outer rectangular grid points outside the refinement ring
    xs = np.linspace(0.0, width, n_edge)
    ys = np.linspace(0.0, height, max(n_edge, int(n_edge * height / width)))
    for x in xs:
        for y in ys:
            dist = np.hypot(x - cx, y - cy)
            on_boundary = (x == 0.0 or x == width or y == 0.0 or y == height)
            if on_boundary or dist > r_ring_outer * 1.05:
                points.append((float(x), float(y)))

    pts = np.unique(np.round(np.array(points, dtype=np.float64), 6), axis=0)
    tri = Delaunay(pts)

    # Filter out triangles whose centroid lies inside the circular hole
    centroids = pts[tri.simplices].mean(axis=1)
    dist_c = np.hypot(centroids[:, 0] - cx, centroids[:, 1] - cy)
    valid_mask = dist_c > r_hole * 0.995
    simplices = tri.simplices[valid_mask]

    # Remove degenerate near-zero-area triangles
    p0 = pts[simplices[:, 0]]
    p1 = pts[simplices[:, 1]]
    p2 = pts[simplices[:, 2]]
    areas = 0.5 * np.abs((p1[:, 0] - p0[:, 0]) * (p2[:, 1] - p0[:, 1]) - (p2[:, 0] - p0[:, 0]) * (p1[:, 1] - p0[:, 1]))
    simplices = simplices[areas > 1e-6]

    return pts, simplices


def run_plane_stress_cst(
    plate_width_mm: float,
    plate_height_mm: float,
    thickness_mm: float,
    hole_diameter_mm: float,
    hole_center_x_mm: float,
    hole_center_y_mm: float,
    young_modulus_mpa: float,
    poisson_ratio: float,
    tensile_load_n: float,
) -> SampleFEAResult:
    """Solve 2D plane-stress linear elasticity using CST elements."""
    t0 = time.perf_counter()

    pts, simplices = _generate_plate_with_hole_mesh(
        plate_width_mm,
        plate_height_mm,
        hole_diameter_mm,
        hole_center_x_mm,
        hole_center_y_mm,
    )
    n_nodes = len(pts)
    n_elems = len(simplices)

    # Plane-stress constitutive matrix D (MPa = N/mm^2)
    coef = young_modulus_mpa / (1.0 - poisson_ratio ** 2)
    D = coef * np.array(
        [
            [1.0, poisson_ratio, 0.0],
            [poisson_ratio, 1.0, 0.0],
            [0.0, 0.0, (1.0 - poisson_ratio) / 2.0],
        ],
        dtype=np.float64,
    )

    rows: List[int] = []
    cols: List[int] = []
    vals: List[float] = []
    elem_B: List[np.ndarray] = []
    elem_area = np.zeros(n_elems, dtype=np.float64)

    for e, (i, j, k) in enumerate(simplices):
        xi, yi = pts[i]
        xj, yj = pts[j]
        xk, yk = pts[k]

        det = (xj - xi) * (yk - yi) - (xk - xi) * (yj - yi)
        if det < 0:
            # Ensure counter-clockwise node ordering
            simplices[e] = [i, k, j]
            xj, yj, xk, yk = xk, yk, xj, yj
            det = -det

        area = 0.5 * det
        elem_area[e] = area

        bi = yj - yk
        bj = yk - yi
        bk = yi - yj
        ci = xk - xj
        cj = xi - xk
        ck = xj - xi

        B = (1.0 / (2.0 * area)) * np.array(
            [
                [bi, 0.0, bj, 0.0, bk, 0.0],
                [0.0, ci, 0.0, cj, 0.0, ck],
                [ci, bi, cj, bj, ck, bk],
            ],
            dtype=np.float64,
        )
        elem_B.append(B)
        Ke = thickness_mm * area * (B.T @ D @ B)

        dofs = [2 * i, 2 * i + 1, 2 * j, 2 * j + 1, 2 * k, 2 * k + 1]
        for a in range(6):
            for b in range(6):
                rows.append(dofs[a])
                cols.append(dofs[b])
                vals.append(float(Ke[a, b]))

    n_dof = 2 * n_nodes
    K = coo_matrix((vals, (rows, cols)), shape=(n_dof, n_dof)).tocsr()

    # Load vector: uniform tension F along right edge (x == plate_width_mm)
    f = np.zeros(n_dof, dtype=np.float64)
    right_nodes = np.where(np.isclose(pts[:, 0], plate_width_mm, atol=1e-4))[0]
    right_nodes = right_nodes[np.argsort(pts[right_nodes, 1])]
    # Consistent nodal tributary lengths along right edge
    y_right = pts[right_nodes, 1]
    weights = np.zeros(len(right_nodes), dtype=np.float64)
    for idx in range(len(right_nodes)):
        dy_low = 0.5 * (y_right[idx] - y_right[idx - 1]) if idx > 0 else 0.0
        dy_high = 0.5 * (y_right[idx + 1] - y_right[idx]) if idx < len(right_nodes) - 1 else 0.0
        weights[idx] = dy_low + dy_high
    weights /= weights.sum()
    for node_id, w in zip(right_nodes, weights):
        f[2 * node_id] = tensile_load_n * w

    # Boundary conditions: ux = 0 on left edge (x == 0), uy = 0 at left-mid node
    left_nodes = np.where(np.isclose(pts[:, 0], 0.0, atol=1e-4))[0]
    mid_left_node = left_nodes[np.argmin(np.abs(pts[left_nodes, 1] - plate_height_mm / 2.0))]

    fixed_dofs = [2 * int(n) for n in left_nodes] + [2 * int(mid_left_node) + 1]
    fixed_mask = np.zeros(n_dof, dtype=bool)
    fixed_mask[fixed_dofs] = True
    free_dofs = np.where(~fixed_mask)[0]

    u = np.zeros(n_dof, dtype=np.float64)
    u[free_dofs] = spsolve(K[free_dofs][:, free_dofs], f[free_dofs])

    # Recover element stresses and area-weighted nodal stresses
    nodal_vm_sum = np.zeros(n_nodes, dtype=np.float64)
    nodal_sx_sum = np.zeros(n_nodes, dtype=np.float64)
    nodal_sy_sum = np.zeros(n_nodes, dtype=np.float64)
    nodal_area_sum = np.zeros(n_nodes, dtype=np.float64)

    for e, (i, j, k) in enumerate(simplices):
        dofs = [2 * i, 2 * i + 1, 2 * j, 2 * j + 1, 2 * k, 2 * k + 1]
        ue = u[dofs]
        sigma = D @ (elem_B[e] @ ue)  # [sx, sy, txy]
        sx, sy, txy = sigma
        vm = float(np.sqrt(max(0.0, sx ** 2 - sx * sy + sy ** 2 + 3.0 * txy ** 2)))
        a = elem_area[e]
        for nid in (i, j, k):
            nodal_vm_sum[nid] += vm * a
            nodal_sx_sum[nid] += float(sx) * a
            nodal_sy_sum[nid] += float(sy) * a
            nodal_area_sum[nid] += a

    nodal_vm = np.divide(nodal_vm_sum, nodal_area_sum, out=np.zeros_like(nodal_vm_sum), where=nodal_area_sum > 0)
    nodal_sx = np.divide(nodal_sx_sum, nodal_area_sum, out=np.zeros_like(nodal_sx_sum), where=nodal_area_sum > 0)
    nodal_sy = np.divide(nodal_sy_sum, nodal_area_sum, out=np.zeros_like(nodal_sy_sum), where=nodal_area_sum > 0)
    ux = u[0::2]
    uy = u[1::2]
    disp_mag = np.hypot(ux, uy)

    peak_vm = float(np.max(nodal_vm))
    peak_sx = float(np.max(np.abs(nodal_sx)))
    peak_sy = float(np.max(np.abs(nodal_sy)))
    max_disp = float(np.max(disp_mag))

    net_area = max(1e-6, (plate_width_mm - hole_diameter_mm) * thickness_mm)
    nom_stress = tensile_load_n / net_area
    fea_kt = peak_vm / nom_stress if nom_stress > 0 else 0.0

    r_ratio = hole_diameter_mm / plate_width_mm
    analytical_kt = 3.0 - 3.14 * r_ratio + 3.667 * (r_ratio ** 2) - 1.527 * (r_ratio ** 3)
    kt_diff = abs(fea_kt - analytical_kt) / analytical_kt * 100.0 if analytical_kt > 0 else 0.0

    elapsed = time.perf_counter() - t0

    return SampleFEAResult(
        nodes_xy=np.round(pts, 4).tolist(),
        triangles=simplices.tolist(),
        nodal_von_mises_mpa=np.round(nodal_vm, 4).tolist(),
        nodal_sigma_x_mpa=np.round(nodal_sx, 4).tolist(),
        nodal_sigma_y_mpa=np.round(nodal_sy, 4).tolist(),
        nodal_ux_mm=np.round(ux, 6).tolist(),
        nodal_uy_mm=np.round(uy, 6).tolist(),
        peak_von_mises_mpa=round(peak_vm, 4),
        peak_sigma_x_mpa=round(peak_sx, 4),
        peak_sigma_y_mpa=round(peak_sy, 4),
        nominal_net_stress_mpa=round(nom_stress, 4),
        fea_kt=round(fea_kt, 4),
        analytical_kt=round(analytical_kt, 4),
        kt_percent_diff=round(kt_diff, 2),
        max_displacement_mm=round(max_disp, 6),
        node_count=n_nodes,
        element_count=n_elems,
        execution_time_sec=round(elapsed, 3),
    )
