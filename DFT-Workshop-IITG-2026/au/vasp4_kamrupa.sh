#!/bin/bash
#SBATCH --job-name=vasp
#SBATCH --nodes=1
#SBATCH --ntasks=1
#SBATCH --cpus-per-task=4
#SBATCH --output=slurm-%j.out
#SBATCH --reservation=dft2026_reservation      # workshop reservation on Param Kamrupa; put one more '#' in front to run outside it

# vasp4_kamrupa.sh : run VASP in THIS folder on Param Kamrupa (1 MPI rank x 4 OpenMP threads = 4 cores).
#   cd <run folder>        (it must hold INCAR, KPOINTS, POSCAR and POTCAR)
#   sbatch vasp4.sh          (copied into the folder under that name)
# The script picks vasp_gam when KPOINTS is Gamma-only (atoms, molecules; vasp_std if vasp_gam is not built), vasp_ncl when INCAR has
# LSORBIT = .TRUE. (spin-orbit coupling), otherwise vasp_std.
# More cores for a big cell: raise --cpus-per-task (up to the 48 cores of one node).
set -o pipefail

# ---- 1. compiler, MPI and libraries (as in the tested Param Kamrupa script) ----
source /home/apps/spack/share/spack/setup-env.sh
spack load gcc@12.2.0/zkcsjla
spack load nvhpc/75eg7nk
module load mpi/openmpi-cuda              # the OpenMPI your VASP executable was built with
module load oneapi/mkl/2022.2.0           # Intel MKL runtime libraries
export OMP_NUM_THREADS=${SLURM_CPUS_PER_TASK:-4}   # one thread per CPU the job was given, never more

# ---- 2. VASP and HDF5 (set VASP_DIR / HDF5_DIR if yours are elsewhere) ----
VASP_DIR=${VASP_DIR:-$HOME/VASP/vasp.6.5.1}
HDF5_DIR=${HDF5_DIR:-$HOME/VASP/HDF5_nvc/hdf5-1.14.6/build}
export PATH="$VASP_DIR/bin:$HDF5_DIR/bin:$PATH"
export LD_LIBRARY_PATH="$HDF5_DIR/lib:$LD_LIBRARY_PATH"

# ---- 3. NVHPC QD libraries ----
NVFORTRAN=$(readlink -f "$(which nvfortran)")
if [ -z "$NVFORTRAN" ] || [ ! -f "$NVFORTRAN" ]; then echo "ERROR: NVHPC compiler not found."; exit 1; fi
QD_LIB="$(dirname "$(dirname "$NVFORTRAN")")/extras/qd/lib"
[ -d "$QD_LIB" ] || { echo "ERROR: QD library directory not found: $QD_LIB"; exit 1; }
export LD_LIBRARY_PATH="$QD_LIB:$LD_LIBRARY_PATH"

# ---- 4. checks before spending queue time ----
cd "${SLURM_SUBMIT_DIR:-$PWD}"
for f in INCAR KPOINTS POSCAR POTCAR; do
  [ -s "$f" ] || { echo "ERROR: $f is missing or empty in $PWD"; exit 1; }
done
EXE=vasp_std
if sed -n 3p KPOINTS | grep -qi '^g' && sed -n 4p KPOINTS | grep -Eq '^ *1 +1 +1 *$'; then EXE=vasp_gam; fi
if grep -Eqi '^ *(LSORBIT|LNONCOLLINEAR) *= *\.?T' INCAR; then EXE=vasp_ncl; fi
# no vasp_gam build? vasp_std runs a Gamma-only KPOINTS correctly too (just a little slower)
if [ "$EXE" = vasp_gam ] && [ ! -x "$VASP_DIR/bin/vasp_gam" ]; then echo "note: vasp_gam not built here; using vasp_std"; EXE=vasp_std; fi
VASP="$VASP_DIR/bin/$EXE"
[ -x "$VASP" ] || { echo "ERROR: $VASP not found; check VASP_DIR"; exit 1; }
MPI="$(which mpirun)"
if ldd "$VASP" 2>&1 | grep "not found"; then echo "ERROR: missing VASP runtime libraries (listed above)."; exit 1; fi

# ---- 5. run ----
echo "VASP: $VASP   MPI: $MPI   threads: $OMP_NUM_THREADS   folder: $PWD   start: $(date '+%F %T')"
start=$(date +%s)
"$MPI" -np 1 --bind-to none "$VASP" > vasp.out 2>&1
status=$?
echo "end: $(date '+%F %T')   wall time: $(( $(date +%s) - start )) s   exit status: $status"

# ---- 6. quick verdict ----
if [ $status -eq 0 ] && grep -q "General timing" OUTCAR 2>/dev/null; then
  echo "finished normally"
  grep "free  energy   TOTEN" OUTCAR | tail -1
else
  echo "VASP stopped early: read the end of vasp.out"; tail -20 vasp.out; exit 1
fi
