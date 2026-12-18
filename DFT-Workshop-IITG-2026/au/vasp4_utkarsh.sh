#!/bin/bash
#SBATCH -N 1
#SBATCH --ntasks-per-node=4
#SBATCH --time=3-00:00:00
#SBATCH --job-name=vasp
#SBATCH --partition=cpu
#SBATCH --output=slurm-%j.out
##SBATCH --reservation=<reservation>      # remove one '#' and fill in the reservation the organisers give you

# vasp4_utkarsh.sh : run VASP on 4 cores in THIS folder on Param Utkarsh (4 MPI ranks x 1 thread).
#   cd <run folder>        (it must hold INCAR, KPOINTS, POSCAR and POTCAR)
#   sbatch vasp4.sh          (copied into the folder under that name)
# The script picks vasp_gam when KPOINTS is Gamma-only (atoms, molecules), vasp_ncl when INCAR has
# LSORBIT = .TRUE. (spin-orbit coupling), otherwise vasp_std.

# ---- environment (as on the workshop cluster; change only if your admin says so) ----
ONEAPI_DIR=${ONEAPI_DIR:-$HOME/intel/oneapi}          # your Intel oneAPI install
SPACK_ROOT=${SPACK_ROOT:-/home/apps/spack}            # the cluster's Spack installation
VASP_DIR=${VASP_DIR:-$HOME/vasp/vasp.6.4.3}           # your VASP build (the folder that holds bin/)
source "$ONEAPI_DIR/setvars.sh" >/dev/null
. "$SPACK_ROOT/share/spack/setup-env.sh"
spack load gcc@11.2.0
export LD_LIBRARY_PATH="$(spack location -i gcc@11.2.0)/lib64:$LD_LIBRARY_PATH"
ml load openmpi/4.1.1
source "$ONEAPI_DIR/setvars.sh" >/dev/null           # second time on purpose, in the same order as the tested script
export OMP_NUM_THREADS=1                              # 4 MPI ranks x 1 thread = 4 cores
export PATH="$VASP_DIR/bin:$PATH"

# ---- checks before spending queue time ----
cd "${SLURM_SUBMIT_DIR:-$PWD}"
for f in INCAR KPOINTS POSCAR POTCAR; do
  [ -s "$f" ] || { echo "ERROR: $f is missing or empty in $PWD"; exit 1; }
done
EXE=vasp_std
if sed -n 3p KPOINTS | grep -qi '^g' && sed -n 4p KPOINTS | grep -Eq '^ *1 +1 +1 *$'; then EXE=vasp_gam; fi
if grep -Eqi '^ *(LSORBIT|LNONCOLLINEAR) *= *\.?T' INCAR; then EXE=vasp_ncl; fi
command -v $EXE >/dev/null || { echo "ERROR: $EXE not found in $VASP_DIR/bin; check VASP_DIR"; exit 1; }

echo "VASP: $(command -v $EXE)   mpirun: $(command -v mpirun)   folder: $PWD   start: $(date '+%F %T')"
start=$(date +%s)
mpirun -np 4 $EXE > vasp.out 2>&1
echo "end: $(date '+%F %T')   wall time: $(( $(date +%s) - start )) s"

# ---- quick verdict ----
if grep -q "General timing" OUTCAR 2>/dev/null; then
  echo "finished normally"
  grep "free  energy   TOTEN" OUTCAR | tail -1
else
  echo "VASP stopped early: read the end of vasp.out"; tail -20 vasp.out
fi
