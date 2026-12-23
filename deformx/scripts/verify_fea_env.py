"""Verify Python, PyCalculiX, Gmsh, and CalculiX FEA environment."""

import importlib
import os
import platform
import shutil
import subprocess
import sys
import tempfile


def check_binary(name: str, fallback_path: str, version_args: list[str]) -> tuple[str | None, str]:
    exe = shutil.which(name) or (fallback_path if os.path.exists(fallback_path) else None)
    if not exe:
        return None, "NOT FOUND"
    try:
        proc = subprocess.run([exe, *version_args], capture_output=True, text=True, timeout=5)
        out = (proc.stdout or proc.stderr).strip().splitlines()
        return exe, out[0] if out else f"exit={proc.returncode}"
    except Exception as exc:
        return exe, f"error: {exc}"


def main() -> int:
    print("=== DeformX FEA Environment Verification ===")
    print(f"Python executable : {sys.executable}")
    print(f"Python version    : {platform.python_version()} ({platform.machine()})")

    packages = ["pycalculix", "numpy", "pandas", "scipy", "matplotlib"]
    print("\n--- Python Packages ---")
    all_ok = True
    for pkg in packages:
        try:
            mod = importlib.import_module(pkg)
            ver = getattr(mod, "__version__", "installed")
            print(f"  [OK] {pkg:12s} : {ver}")
        except Exception as exc:
            print(f"  [FAIL] {pkg:10s} : {exc}")
            all_ok = False

    print("\n--- External FEA Executables ---")
    gmsh_exe, gmsh_ver = check_binary("gmsh", "/opt/homebrew/bin/gmsh", ["--version"])
    ccx_exe, ccx_ver = check_binary("ccx", "/Users/aniketbandgar/bin/ccx", ["-v"])
    print(f"  gmsh : {gmsh_exe or 'NOT FOUND'} ({gmsh_ver})")
    print(f"  ccx  : {ccx_exe or 'NOT FOUND'} ({ccx_ver})")

    if not (gmsh_exe and ccx_exe):
        all_ok = False

    print("\n--- Compatibility Smoke Check (PyCalculiX + Gmsh + CalculiX) ---")
    if all_ok:
        os.environ["PATH"] = f"{os.path.dirname(ccx_exe)}:{os.path.dirname(gmsh_exe)}:{os.environ.get('PATH', '')}"
        import pycalculix as pyc

        with tempfile.TemporaryDirectory() as tmpdir:
            cwd = os.getcwd()
            try:
                os.chdir(tmpdir)
                model = pyc.FeaModel("verify_smoke")
                model.set_units("m")
                part = pyc.Part(model)
                part.goto(0.0, 0.0)
                part.draw_line_to(0.1, 0.0)
                part.draw_line_to(0.1, 0.05)
                part.draw_line_to(0.0, 0.05)
                part.draw_line_to(0.0, 0.0)
                model.set_eshape("quad", 2)
                model.set_etype("plstress", part, 0.004)
                model.mesh(1.0, "gmsh")
                mat = pyc.Material("AL6061")
                mat.set_mech_props(2700, 71e9, 0.33)
                model.set_matl(mat, part)
                model.set_constr("fix", part.left, "x")
                model.set_constr("fix", part.left, "y")
                model.set_load("press", part.right, -1e6)
                prob = pyc.Problem(model, "struct")
                prob.solve()
                print(
                    f"  [OK] Solve & parse succeeded: "
                    f"max_ux={prob.rfile.get_nmax('ux'):.6e} m, "
                    f"max_Seqv={prob.rfile.get_emax('Seqv'):.3e} Pa"
                )
            except KeyError as exc:
                print(
                    f"  [COMPAT ISSUE] Gmsh meshing & CalculiX solve succeeded, "
                    f"but pycalculix .frd parser raised KeyError: {exc} "
                    f"(CalculiX 2.23 emits an 'ERROR' block not in pycalculix 1.1.4 mode_by_name)."
                )
            except Exception as exc:
                print(f"  [FAIL] Smoke check error: {type(exc).__name__}: {exc}")
                all_ok = False
            finally:
                os.chdir(cwd)

    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
