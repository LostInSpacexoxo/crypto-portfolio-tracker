// Some clients install logging interceptors when their modules first evaluate.
for (const flag of [
  "BYBITTRACE",
  "KRAKENTRACE",
  "BITGETTRACE",
  "KUCOINTRACE",
  "CBTRACE",
  "GATETRACE",
  "HTXTRACE",
])
  delete process.env[flag];
