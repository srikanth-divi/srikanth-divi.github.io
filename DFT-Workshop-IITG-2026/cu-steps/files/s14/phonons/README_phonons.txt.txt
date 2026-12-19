Phonons of fcc Cu by finite displacement (phonopy).
disp-001/ is the one displaced 3x3x3 supercell (108 atoms) that phonopy asked for (phonopy_disp.yaml).
After the VASP run in disp-001:
    phonopy -f disp-001/vasprun.xml          # writes FORCE_SETS
    python3 ph_band.py > ph.json             # band path G-X | X'-K-G-L and DOS on a 24^3 mesh, as in the figure
band.conf gives the same path for the phonopy command line:  phonopy -p band.conf
