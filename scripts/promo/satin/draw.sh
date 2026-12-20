set -eo pipefail
s=$(dirname "$0")
d=$1
g++ -std=c++17 -Ofast -fopenmp "$s/lathe.cpp" -o "$d/lathe" -l:libembree4.so.4
"$d/lathe" "$2" "$3" "$4" "$5" 1 <"$d/attack" 2>"$d/positions-$4" | ffmpeg -v error -y -f rawvideo -pixel_format rgb24 -video_size "$2x$(($2*9/16))" -framerate 60 -i - -q:v 1 -start_number "$4" "$d/v%d.jpg"
