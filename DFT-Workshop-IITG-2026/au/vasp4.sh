#!/bin/bash
#SBATCH --job-name=vasp4
#SBATCH --nodes=1
#SBATCH --ntasks=4
#SBATCH --cpus-per-task=1
#SBATCH --time=02:00:00
#SBATCH --output=slurm-%j.out
##SBATCH --reservation=<workshop reservation>      # remove one '#' and fill in if the organisers give you one

# vasp4.sh : run VASP on 4 cores in THIS folder.
#   cd <run folder>        (it must hold INCAR, KPOINTS, POSCAR and POTCAR)
#   sbatch vasp4.sh
# The script picks vasp_gam when KPOINTS is Gamma-only (atoms, molecules), vasp_ncl when INCAR has
# LSORBIT = .TRUE. (spin-orbit coupling), otherwise vasp_std.

# ---- environment (as on the workshop cluster; change only if your admin says so) ----
source /etc/profile.d/modules.sh 2>/dev/null
spack load gcc@12.2.0 2>/dev/null
spack load nvhpc 2>/dev/null
module load mpi/openmpi-cuda 2>/dev/null
module load oneapi/mkl/2022.2.0 2>/dev/null
export OMP_NUM_THREADS=1                     # 4 MPI ranks x 1 thread = 4 cores
VASP_DIR=${VASP_DIR:-/path/to/vasp.6.5.1}    # set by the organisers; ask if 'vasp_std' is not found
export PATH="$VASP_DIR/bin:$PATH"

# ---- checks before spending queue time ----
cd "${SLURM_SUBMIT_DIR:-$PWD}"
for f in INCAR KPOINTS POSCAR POTCAR; do
  [ -s "$f" ] || { echo "ERROR: $f is missing or empty in $PWD"; exit 1; }
done
EXE=vasp_std
if sed -n 3p KPOINTS | grep -qi '^g' && sed -n 4p KPOINTS | grep -Eq '^ *1 +1 +1 *$'; then EXE=vasp_gam; fi
if grep -Eqi '^ *(LSORBIT|LNONCOLLINEAR) *= *\.?T' INCAR; then EXE=vasp_ncl; fi
command -v $EXE >/dev/null || { echo "ERROR: $EXE not found; check VASP_DIR"; exit 1; }

echo "VASP: $(command -v $EXE)   folder: $PWD   start: $(date '+%F %T')"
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
