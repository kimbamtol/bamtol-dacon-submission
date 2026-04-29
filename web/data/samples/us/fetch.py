"""US 미국주식 5종목 + S&P 500 1Y 일봉 정적 CSV 다운로드.

ADR-008(자산군 어댑터 PoC) — bamtol-dacon /backtesting US 시연용.

사용:
    /home/thk0304/finance_project/주식백로그/apps/engine/venv/bin/python fetch.py

출력: AAPL.csv MSFT.csv GOOGL.csv AMZN.csv META.csv SPX.csv (이 폴더)
형식: date,open,high,low,close,volume (헤더 1행, ASC)

데이터 출처: Yahoo Finance (yfinance 1.3.0, 2026-04-29 기준)
주의: 시연용 정적 스냅샷. 실시간 X. 라이선스 = Yahoo Finance ToS.
"""

from datetime import date, timedelta
from pathlib import Path

import yfinance as yf

OUT = Path(__file__).parent
SYMBOLS = ["AAPL", "MSFT", "GOOGL", "AMZN", "META", "^SPX"]
FILE_NAMES = {"^SPX": "SPX"}


def fetch(sym: str) -> None:
    end = date.today()
    start = end - timedelta(days=400)
    df = yf.download(sym, start=start, end=end, progress=False, auto_adjust=True)
    if df.empty:
        print(f"  ! {sym} no data")
        return
    # multi-level column 정리.
    if hasattr(df.columns, "get_level_values"):
        df.columns = [c[0] if isinstance(c, tuple) else c for c in df.columns]
    df = df.reset_index()
    df["Date"] = df["Date"].dt.strftime("%Y-%m-%d")
    df = df.rename(
        columns={
            "Date": "date",
            "Open": "open",
            "High": "high",
            "Low": "low",
            "Close": "close",
            "Volume": "volume",
        }
    )
    out = OUT / f"{FILE_NAMES.get(sym, sym)}.csv"
    df[["date", "open", "high", "low", "close", "volume"]].to_csv(
        out, index=False, float_format="%.4f"
    )
    print(f"  {sym} -> {out.name} ({len(df)} bars)")


for s in SYMBOLS:
    print(f"fetching {s} ...")
    fetch(s)
print("done.")
