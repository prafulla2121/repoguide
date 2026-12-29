"""Sample the API process memory every 2 s until it exits or Ctrl+C; print the peaks.

Usage: python eval/memwatch.py <pid> [out.csv]
Render's free plan kills the service above 512 MB, so this is the number to watch.
"""

import sys
import time

import psutil  # dev-only: pip install psutil

proc = psutil.Process(int(sys.argv[1]))
out = open(sys.argv[2], "w") if len(sys.argv) > 2 else None
peak_rss = peak_uss = 0
try:
    while proc.is_running():
        m = proc.memory_full_info()
        peak_rss, peak_uss = max(peak_rss, m.rss), max(peak_uss, m.uss)
        if out:
            out.write(f"{time.time():.0f},{m.rss / 2**20:.0f},{m.uss / 2**20:.0f}\n")
            out.flush()
        time.sleep(2)
except (psutil.NoSuchProcess, KeyboardInterrupt):
    pass
print(f"peak RSS {peak_rss / 2**20:.0f} MB, peak USS (private) {peak_uss / 2**20:.0f} MB")
