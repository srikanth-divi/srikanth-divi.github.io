#!/bin/bash
# make_potcars_au.sh POTDIR [top folder] : write a POTCAR into every run folder that has a POTCAR.spec.
#   POTDIR is your licensed potpaw_PBE.64 directory (it holds Au/POTCAR, Cu/POTCAR, ...).
#   bash tools/make_potcars_au.sh /path/to/potpaw_PBE.64          (run from the au_inputs folder)
# The same command works on Param Kamrupa and Param Utkarsh; only the POTDIR path differs.
# Each POTCAR is built in the order of the 'datasets:' line and then checked against the POSCAR
# species line (line 6), so a POTCAR that does not belong to its POSCAR is refused, not written.
set -uo pipefail
lib="${1:-${POTDIR:-}}"; top="${2:-.}"
[ -n "$lib" ] && [ -d "$lib" ] || { echo "usage: bash make_potcars_au.sh /path/to/potpaw_PBE.64"; exit 1; }
made=0; bad=0
while IFS= read -r spec; do
  d=$(dirname "$spec")
  read -r -a ds <<< "$(sed -n 's/^datasets:[[:space:]]*//p' "$spec")"
  ok=1; : > "$d/POTCAR.tmp"
  for s in "${ds[@]}"; do
    if [ -f "$lib/$s/POTCAR" ]; then cat "$lib/$s/POTCAR" >> "$d/POTCAR.tmp"; else echo "MISSING $lib/$s/POTCAR  ($d)"; ok=0; fi
  done
  want=$(sed -n 6p "$d/POSCAR" | xargs)
  got=$(grep TITEL "$d/POTCAR.tmp" | awk '{print $4}' | sed 's/_.*//' | xargs)
  if [ $ok -eq 1 ] && [ "$want" = "$got" ]; then
    mv "$d/POTCAR.tmp" "$d/POTCAR"; made=$((made + 1))
  else
    [ $ok -eq 1 ] && echo "REFUSED $d: POSCAR has '$want' but POTCAR would have '$got'"
    rm -f "$d/POTCAR.tmp"; bad=$((bad + 1))
  fi
done < <(find "$top" -name POTCAR.spec | sort)
echo "POTCAR written in $made folders; $bad refused or incomplete."
[ $bad -eq 0 ]
