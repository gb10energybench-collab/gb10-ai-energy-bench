#!/usr/bin/env python3
"""Export every table and view of the release database to Parquet for Hugging Face.

  python3 -I scripts/export_parquet.py [--db release/gb10_ai_energy.sqlite] [--out release/parquet]
Large tables are written in chunks so memory stays small.
"""
import argparse, pathlib, sqlite3, sys
import pandas as pd
import pyarrow as pa, pyarrow.parquet as pq

ROOT = pathlib.Path(__file__).resolve().parent.parent

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=str(ROOT / "release" / "gb10_ai_energy.sqlite"))
    ap.add_argument("--out", default=str(ROOT / "release" / "parquet"))
    a = ap.parse_args()
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(f"file:{a.db}?mode=ro", uri=True)
    names = [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type IN ('table','view') ORDER BY name")]
    for n in names:
        w = None; rows = 0
        decl = {r[1]: (r[2] or "").upper() for r in con.execute(f'PRAGMA table_info("{n}")')}
        for chunk in pd.read_sql(f'SELECT * FROM "{n}"', con, chunksize=500_000):
            t = pa.Table.from_pandas(chunk, preserve_index=False)
            # a column empty in this chunk has type null; use the declared type so later chunks fit
            t = t.cast(pa.schema([pa.field(f.name, pa.string() if any(k in decl.get(f.name, "") for k in ("CHAR", "TEXT", "CLOB"))
                                           else pa.float64()) if pa.types.is_null(f.type) else f for f in t.schema]))
            w = w or pq.ParquetWriter(out / f"{n}.parquet", t.schema, compression="zstd")
            w.write_table(t.cast(w.schema)); rows += len(chunk)
        if w: w.close()
        print(f"  {n}: {rows} rows")
    return 0

if __name__ == "__main__":
    sys.exit(main())
