Optics of fcc Cu: two steps in each k*_s* folder, run one after the other.
  01_scf    : ground state, writes WAVECAR (LWAVE = .TRUE.)
  02_optics : ISTART = 1, ALGO = Exact, NELM = 1 -> it READS that WAVECAR. Copy it first:
              cd 02_optics && cp ../01_scf/WAVECAR . && sbatch run_vasp.sh
Without the WAVECAR, step 2 starts from random orbitals, does one electronic step and writes a
meaningless dielectric function without any error. The run_vasp.sh in 02_optics refuses to start without it.
