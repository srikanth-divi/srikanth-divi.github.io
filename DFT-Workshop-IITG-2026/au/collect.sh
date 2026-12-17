#!/usr/bin/env bash
# collect.sh : one line per finished run under calc/ -> path nions E0(sigma->0) F volume elapsed_s ranks iters host
cd "$(dirname "$0")/.."
find calc -name OUTCAR | sort | while read -r o; do
  d=${o%/OUTCAR}; grep -q "General timing" "$o" || continue
  n=$(awk '/NIONS =/{print $NF; exit}' "$o")
  e0=$(grep "energy  without entropy" "$o" | tail -1 | awk '{print $NF}')
  f=$(grep "free  energy   TOTEN" "$o" | tail -1 | awk '{print $(NF-1)}')
  v=$(grep "volume of cell" "$o" | tail -1 | awk '{print $NF}')
  t=$(awk '/Elapsed time/{print $NF}' "$o")
  np=$(awk '/running on/{print $3; exit} /running +[0-9]+ mpi-ranks/{print $2; exit}' "$o")
  it=$(grep -c Iteration "$o"); io=$(grep -c "energy  without entropy" "$o")
  echo -e "${d#calc/}\t$n\t$e0\t$f\t$v\t$t\t$np\t$it\t$(hostname)\t$io"
done
