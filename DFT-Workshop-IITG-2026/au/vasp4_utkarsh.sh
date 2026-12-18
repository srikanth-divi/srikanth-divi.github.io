#!/bin/sh
#SBATCH -N 1
#SBATCH --ntasks-per-node=4
#SBATCH --time=3-00:00:00
#SBATCH --job-name=vasp
#SBATCH --partition=cpu
#SBATCH --reservation=mahe_res      # workshop reservation on Param Utkarsh; put one more '#' in front to run outside it

# vasp4_utkarsh.sh : run VASP on 4 cores in this folder on Param Utkarsh.   Submit with: sbatch vasp4.sh
export LD_LIBRARY_PATH=/home/apps/spack/opt/spack/linux-centos7-skylake_avx512/gcc-8.3.0/gcc-11.2.0-fufsigm7go2apn3xzygaw3x266zuxav4/lib64:$LD_LIBRARY_PATH
source $HOME/intel/oneapi/setvars.sh
. /home/apps/spack/share/spack/setup-env.sh
spack load gcc@11.2.0
ml load openmpi/4.1.1
source $HOME/intel/oneapi/setvars.sh
export PATH=$HOME/vasp/vasp.6.4.3/bin:$PATH

# vasp_std normally; vasp_gam for Gamma-only atoms, vasp_ncl for spin-orbit runs
EXE=vasp_std
sed -n 4p KPOINTS | grep -Eq '^ *1 +1 +1 *$' && EXE=vasp_gam
grep -Eqi '^ *LSORBIT *= *\.?T' INCAR && EXE=vasp_ncl
mpirun -np 4 $EXE > vasp.out
