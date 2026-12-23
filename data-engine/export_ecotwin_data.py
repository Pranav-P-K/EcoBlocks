"""Build pre-computed EcoTwin India JSON data pack from the 36 CPCB CSVs.

Reuses verified Round 1 (forensics_engine.py) & Round 2 (PI012_R2_results.json)
results so every single figure displayed in the Round 3 live prototype matches
our submitted Round 1 and Round 2 numbers to the exact decimal place.

Output directory: ../backend/data/
    - stations.json
    - daily_series.json
    - analytics.json
    - forensics.json
    - model_params.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Dict

import numpy as np
import pandas as pd
import statsmodels.api as sm

REPO_ROOT = Path(__file__).resolve().parent.parent
STATATHON_ROOT = REPO_ROOT.parent
sys.path.insert(0, str(STATATHON_ROOT / "submission"))

from data_loader import CITY_CODES, CITY_ORDER, PM10_COL, PM25_COL, discover_dataset_files, find_header_column
from forensics_engine import compute_bonus_forensics, compute_tasks_1_to_5, load_all_station_data

# Verified GPS coordinates (lat, lon) of the 12 CPCB/SPCB monitoring stations
STATION_COORDS: Dict[str, Dict] = {
    "108": {"lat": 28.4707, "lon": 77.1099, "label": "Aya Nagar", "zone": "Peri-urban / South Delhi"},
    "301": {"lat": 28.6476, "lon": 77.3158, "label": "Anand Vihar", "zone": "Traffic / Industrial Hotspot"},
    "1425": {"lat": 28.6118, "lon": 77.2377, "label": "Major Dhyan Chand Stadium", "zone": "Central Urban"},
    "162": {"lat": 12.9128, "lon": 77.6092, "label": "BTM Layout", "zone": "Residential / Mixed"},
    "1553": {"lat": 12.9569, "lon": 77.5397, "label": "Bapuji Nagar", "zone": "Urban Arterial / Industrial"},
    "288": {"lat": 12.9756, "lon": 80.2212, "label": "Velachery Res. Area", "zone": "Coastal Residential"},
    "5363": {"lat": 12.9614, "lon": 80.2416, "label": "Perungudi", "zone": "IT Corridor / Dump Yard Proximity"},
    "5618": {"lat": 13.2145, "lon": 80.3204, "label": "Gandhi Nagar Ennore", "zone": "Coastal Industrial"},
    "296": {"lat": 22.6279, "lon": 88.3804, "label": "Rabindra Bharati Univ.", "zone": "North Urban"},
    "5129": {"lat": 22.5816, "lon": 88.4100, "label": "Bidhannagar", "zone": "Planned Urban / Salt Lake"},
    "5400": {"lat": 19.2324, "lon": 72.8689, "label": "Borivali East", "zone": "Suburban / Green Fringe"},
    "5810": {"lat": 19.0659, "lon": 72.8620, "label": "Bandra Kurla Complex", "zone": "Central Commercial Hub"},
}

CITY_CENTER = {
    "Delhi": {"lat": 28.6139, "lon": 77.2090, "zoomHeight": 42000},
    "Bengaluru": {"lat": 12.9450, "lon": 77.5750, "zoomHeight": 26000},
    "Chennai": {"lat": 13.0600, "lon": 80.2650, "zoomHeight": 45000},
    "Kolkata": {"lat": 22.6050, "lon": 88.3950, "zoomHeight": 22000},
    "Mumbai": {"lat": 19.1500, "lon": 72.8650, "zoomHeight": 36000},
}


def naaqs_category(pm25: float) -> Dict[str, str]:
    """India CPCB National Air Quality Index PM2.5 24h sub-index bands."""
    if pm25 <= 30:
        return {"band": "Good", "color": "#10b981", "severity": "low"}
    if pm25 <= 60:
        return {"band": "Satisfactory", "color": "#84cc16", "severity": "low"}
    if pm25 <= 90:
        return {"band": "Moderately Polluted", "color": "#f59e0b", "severity": "moderate"}
    if pm25 <= 120:
        return {"band": "Poor", "color": "#f97316", "severity": "high"}
    if pm25 <= 250:
        return {"band": "Very Poor", "color": "#ef4444", "severity": "severe"}
    return {"band": "Severe", "color": "#991b1b", "severity": "critical"}


def export_all() -> None:
    out_dir = REPO_ROOT / "backend" / "data"
    out_dir.mkdir(parents=True, exist_ok=True)

    resolved_dir, files = discover_dataset_files(str(STATATHON_ROOT / "Raw Data Sets"))
    print(f"[INFO] Loading {len(files)} CSVs from {resolved_dir}...")
    full, meta_audit = load_all_station_data(files)
    r1 = compute_tasks_1_to_5(full, meta_audit)
    bonus = compute_bonus_forensics(full, r1["city_day_valid"], r1["station_coverage"], r1["task5"])

    pm25_col = find_header_column(full.columns, PM25_COL)
    pm10_col = find_header_column(full.columns, PM10_COL)
    no2_col = find_header_column(full.columns, "NO2")
    o3_col = find_header_column(full.columns, "Ozone")
    co_col = find_header_column(full.columns, "CO")
    so2_col = find_header_column(full.columns, "SO2")
    at_col = find_header_column(full.columns, "AT")
    rh_col = find_header_column(full.columns, "RH")
    ws_col = find_header_column(full.columns, "WS")

    # Quick lookups for station forensic flags
    inv_map = {r["station_id"]: r for r in bonus["pm_inversion_by_station"]}
    flat_map = {r["station_id"]: r for r in bonus["flatlines"]}
    cap_map = {r["station_id"]: r for r in bonus["cap_by_station"]}

    # 1. Build stations.json (all 12 real stations with full metadata + forensic badges)
    stations = []
    for _, sr in r1["station_coverage"].iterrows():
        sid = str(sr["StationID"])
        coord = STATION_COORDS[sid]
        sub = full.loc[full["StationID"].astype(str) == sid]
        sub25 = sub.loc[sub["Year_ts"] == 2025]
        mean_pm25 = float(sr["full_period_mean"]) if pd.notna(sr["full_period_mean"]) else 0.0
        mean_2025 = float(sub25[pm25_col].mean()) if sub25[pm25_col].notna().any() else mean_pm25

        def safe_mean(col):
            v = sub[col].mean()
            return round(float(v), 2) if pd.notna(v) else None

        badges = []
        eligible = bool(sr["eligible"])
        if not eligible:
            badges.append({"type": "excluded", "label": f"Excluded (<70%): {sr['valid_pct']:.1f}% valid"})
        inv = inv_map[sid]
        if inv["pm25_gt_pm10_hours"] >= 30:
            badges.append({"type": "sensor", "label": f"PM2.5>PM10: {inv['pm25_gt_pm10_hours']}h ({inv['inversion_pct']:.2f}%)"})
        fl = flat_map[sid]
        if fl["longest_flat_hours"] >= 24:
            badges.append({"type": "flatline", "label": f"Flatline: {fl['longest_flat_hours']}h @ {fl['longest_flat_value']}"})
        cp = cap_map[sid]
        if cp["hours_gt_500"] >= 50:
            badges.append({"type": "extreme", "label": f">500 µg/m³: {cp['hours_gt_500']}h (max {cp['max_pm25']})"})

        cat = naaqs_category(mean_pm25)
        stations.append(
            {
                "stationId": sid,
                "name": coord["label"],
                "zone": coord["zone"],
                "city": str(sr["City"]),
                "cityCode": int(sr["CityCode"]),
                "agency": str(sr["Agency"]),
                "lat": coord["lat"],
                "lon": coord["lon"],
                "eligible": eligible,
                "validCount": int(sr["valid_count"]),
                "totalRows": int(sr["total_rows"]),
                "coveragePct": round(float(sr["valid_pct"]), 2),
                "meanPM25": round(mean_pm25, 2),
                "meanPM25_2025": round(mean_2025, 2),
                "meanPM10": safe_mean(pm10_col),
                "meanNO2": safe_mean(no2_col),
                "meanOzone": safe_mean(o3_col),
                "meanCO": safe_mean(co_col),
                "meanSO2": safe_mean(so2_col),
                "meanAT": safe_mean(at_col),
                "meanRH": safe_mean(rh_col),
                "meanWS": safe_mean(ws_col),
                "naaqsBand": cat["band"],
                "naaqsColor": "#64748b" if not eligible else cat["color"],
                "severity": cat["severity"],
                "whoExceedMultiple": round(mean_pm25 / 15.0, 2),
                "naaqsExceedMultiple": round(mean_pm25 / 60.0, 2),
                "badges": badges,
                "forensics": {
                    "pm25GtPm10Hours": inv["pm25_gt_pm10_hours"],
                    "inversionPct": inv["inversion_pct"],
                    "maxExcess": inv["max_excess_ugm3"],
                    "longestFlatHours": fl["longest_flat_hours"],
                    "longestFlatValue": fl["longest_flat_value"],
                    "longestFlatStart": fl["longest_flat_start"],
                    "longestFlatEnd": fl["longest_flat_end"],
                    "hoursGt500": cp["hours_gt_500"],
                    "hoursGt900": cp["hours_gt_900"],
                    "maxPM25": cp["max_pm25"],
                },
            }
        )

    # Build city-level daily multi-pollutant series (compact arrays: [date, pm25, pm10, no2, o3])
    elig_ids = {s["stationId"] for s in stations if s["eligible"]}
    elig_df = full.loc[full["StationID"].astype(str).isin(elig_ids)].copy()

    def build_daily_multi(df_group_cols):
        sd = (
            elig_df.groupby(df_group_cols + ["Date"], as_index=False)
            .agg(
                n25=(pm25_col, lambda s: int(s.notna().sum())),
                pm25=(pm25_col, "mean"),
                pm10=(pm10_col, "mean"),
                no2=(no2_col, "mean"),
                o3=(o3_col, "mean"),
            )
        )
        return sd

    st_day_all = build_daily_multi(["City", "StationID"])
    st_daily_map: Dict[str, list] = {}
    for sid in sorted(STATION_COORDS.keys(), key=int):
        # Include even 5618 for inspection (flagged excluded in UI)
        sdf = (
            full.loc[full["StationID"].astype(str) == sid]
            .groupby("Date", as_index=False)
            .agg(
                n25=(pm25_col, lambda s: int(s.notna().sum())),
                pm25=(pm25_col, "mean"),
                pm10=(pm10_col, "mean"),
                no2=(no2_col, "mean"),
                o3=(o3_col, "mean"),
            )
        )
        sdf = sdf.loc[sdf["n25"] >= 18].sort_values("Date")
        st_daily_map[sid] = [
            [
                d.strftime("%Y-%m-%d"),
                round(float(p25), 2) if pd.notna(p25) else None,
                round(float(p10), 2) if pd.notna(p10) else None,
                round(float(no2), 2) if pd.notna(no2) else None,
                round(float(o3), 2) if pd.notna(o3) else None,
            ]
            for d, p25, p10, no2, o3 in zip(sdf["Date"], sdf["pm25"], sdf["pm10"], sdf["no2"], sdf["o3"])
        ]

    # City-day series strictly matching mandatory rules (>=18h station-day, >=2 eligible stations)
    cd_valid = r1["city_day_valid"]
    # Also attach daily mean PM10/NO2/O3 for valid city-days (visual overlay)
    cd_poll = (
        st_day_all.loc[st_day_all["n25"] >= 18]
        .groupby(["City", "Date"], as_index=False)[["pm10", "no2", "o3"]]
        .mean()
    )
    cd_merged = cd_valid.merge(cd_poll, on=["City", "Date"], how="left")
    city_daily_map: Dict[str, list] = {}
    for city in CITY_ORDER:
        sub = cd_merged.loc[cd_merged["City"] == city].sort_values("Date")
        city_daily_map[city] = [
            [
                d.strftime("%Y-%m-%d"),
                round(float(p25), 2),
                round(float(p10), 2) if pd.notna(p10) else None,
                round(float(no2), 2) if pd.notna(no2) else None,
                round(float(o3), 2) if pd.notna(o3) else None,
            ]
            for d, p25, p10, no2, o3 in zip(sub["Date"], sub["city_day_mean"], sub["pm10"], sub["no2"], sub["o3"])
        ]

    # Monthly multi-pollutant summary per city
    monthly_by_city = {}
    for city in CITY_ORDER:
        sub = elig_df.loc[elig_df["City"] == city]
        grp = sub.groupby("Month")[[pm25_col, pm10_col, no2_col, o3_col]].mean()
        monthly_by_city[city] = {
            "pm25": [round(float(grp.loc[m, pm25_col]), 2) if m in grp.index and pd.notna(grp.loc[m, pm25_col]) else None for m in range(1, 13)],
            "pm10": [round(float(grp.loc[m, pm10_col]), 2) if m in grp.index and pd.notna(grp.loc[m, pm10_col]) else None for m in range(1, 13)],
            "no2": [round(float(grp.loc[m, no2_col]), 2) if m in grp.index and pd.notna(grp.loc[m, no2_col]) else None for m in range(1, 13)],
            "o3": [round(float(grp.loc[m, o3_col]), 2) if m in grp.index and pd.notna(grp.loc[m, o3_col]) else None for m in range(1, 13)],
        }

    # Exact Round 2 model parameters (OLS-1, OLS-3, OLS-3 + City FE) for live backend inference
    r2_json = json.loads((STATATHON_ROOT / "PI012_R2_results.json").read_text(encoding="utf-8"))
    # Re-fit City-FE coefficients identically on 2023-2024 complete station-days
    sd_r2 = elig_df.groupby(["City", "StationID", "Date", "Year_ts"], as_index=False).agg(
        n25=(pm25_col, lambda s: int(s.notna().sum())),
        n10=(pm10_col, lambda s: int(s.notna().sum())),
        nn2=(no2_col, lambda s: int(s.notna().sum())),
        no3=(o3_col, lambda s: int(s.notna().sum())),
        PM25=(pm25_col, "mean"),
        PM10=(pm10_col, "mean"),
        NO2=(no2_col, "mean"),
        Ozone=(o3_col, "mean"),
    )
    usable = sd_r2[(sd_r2["n25"] >= 18) & (sd_r2["n10"] >= 18) & (sd_r2["nn2"] >= 18) & (sd_r2["no3"] >= 18)].copy()
    tr = usable[usable["Year_ts"].isin([2023, 2024])].copy()
    d_tr = pd.get_dummies(tr[["PM10", "NO2", "Ozone", "City"]], columns=["City"], drop_first=True, dtype=float)
    X_fe = sm.add_constant(d_tr)
    m_fe = sm.OLS(tr["PM25"].to_numpy(dtype=float), X_fe).fit()
    city_fe_params = {k: float(v) for k, v in m_fe.params.items()}

    # Task 6 exact values (from Round 1 Minute-60 Bulletin: exclude PM2.5 > 500)
    task6_cities = []
    for city in CITY_ORDER:
        sub = elig_df.loc[elig_df["City"] == city]
        bm = float(sub.groupby("StationID")[pm25_col].mean().mean())
        scr = sub.loc[sub[pm25_col].notna() & (sub[pm25_col] <= 500.0)]
        pm = float(scr.groupby("StationID")[pm25_col].mean().mean())
        task6_cities.append(
            {
                "city": city,
                "cityCode": CITY_CODES[city],
                "baselineMean": round(bm, 2),
                "postScreenMean": round(pm, 2),
                "pctChange": round((pm - bm) / bm * 100.0, 2),
                "excludedHours": int((sub[pm25_col] > 500.0).sum()),
            }
        )

    # Save JSON files
    (out_dir / "stations.json").write_text(
        json.dumps(
            {
                "generatedFor": "PITHON'26 Round 3 - EcoTwin India (Team PI012 Hype)",
                "cityOrder": CITY_ORDER,
                "cityCodes": CITY_CODES,
                "cityCenters": CITY_CENTER,
                "stations": stations,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    (out_dir / "daily_series.json").write_text(
        json.dumps(
            {
                "columns": ["date", "pm25", "pm10", "no2", "o3"],
                "cities": city_daily_map,
                "stations": st_daily_map,
            },
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )

    (out_dir / "analytics.json").write_text(
        json.dumps(
            {
                "overview": {
                    "totalFiles": meta_audit["total_files"],
                    "totalHourlyRows": meta_audit["total_rows"],
                    "validPM25": r1["task1"]["valid_count"],
                    "missingPM25": r1["task1"]["missing_count"],
                    "missingPct": round(r1["task1"]["missing_pct"], 2),
                    "eligibleStations": r1["task1"]["eligible_station_count"],
                    "excludedStation": "5618",
                },
                "cityRanges": r1["task2"]["city_ranges"],
                "trajectories": r1["task3"]["cities"],
                "diurnal": bonus["diurnal"],
                "monthly": bonus["monthly"],
                "monthlyMulti": monthly_by_city,
                "weekday": bonus["weekday"],
                "dowNames": bonus["dow_names"],
                "correlations": bonus["correlations"],
                "corrVars": bonus["corr_vars"],
                "varCompleteness": bonus["var_completeness_overall"],
                "stationVarMatrix": bonus["station_var_matrix"],
                "shortVars": bonus["short_vars"],
                "guidelines": bonus["guidelines"],
                "task6Sensitivity500": task6_cities,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    (out_dir / "forensics.json").write_text(
        json.dumps(
            {
                "outliers": r1["task4"]["cities"],
                "persistence": r1["task5"]["cities"],
                "longestEpisode": bonus["episode_deep_dive"],
                "pmInversions": sorted(bonus["pm_inversion_by_station"], key=lambda r: -r["inversion_pct"]),
                "pmInversionTotalHours": bonus["pm_inversion_total_hours"],
                "pmPairedValidHours": bonus["pm_paired_valid_hours"],
                "flatlines": sorted(bonus["flatlines"], key=lambda r: -r["longest_flat_hours"]),
                "sensorCaps": sorted(bonus["cap_by_station"], key=lambda r: -r["hours_gt_500"]),
                "totalHoursGt500": bonus["total_hours_gt_500"],
                "totalHoursGe995": bonus["total_hours_ge_995"],
                "exploratorySensitivityCurve": bonus["exploratory_sensitivity_curve"],
                "disclaimer": (
                    "Statistical upper Tukey outliers and extreme readings (>500 µg/m³) "
                    "are NOT proven measurement errors; they require QA/QC corroboration."
                ),
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    (out_dir / "model_params.json").write_text(
        json.dumps(
            {
                "ols1": r2_json["ols1_coeffs_hc3"],
                "ols3": r2_json["ols3_coeffs_hc3"],
                "olsCityFE": {
                    "referenceCity": "Bengaluru",
                    "params": city_fe_params,
                },
                "modelTable": r2_json["model_table"],
                "internal23to24": r2_json["internal_2023_to_2024_ols3"],
                "vifs": r2_json["vifs"],
                "breuschPaganLM": r2_json["breusch_pagan_lm"],
                "breuschPaganP": r2_json["breusch_pagan_p"],
                "lag1Autocorr": r2_json["lag1_residual_autocorr"],
                "cityErrors2025": r2_json["city_errors_2025"],
                "bandErrors2025": r2_json["band_errors_2025"],
                "worst2025Case": r2_json["worst_2025_case"],
                "sensitivityDropWorst": r2_json["sensitivity_drop_worst_chennai"],
                "nTrain": r2_json["n_train"],
                "nTest": r2_json["n_test"],
                "disclaimer": (
                    "Same-day co-pollutant proxy estimation — NOT a future forecast. "
                    "Association and predictive accuracy do not establish causality."
                ),
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    sizes = {p.name: f"{p.stat().st_size / 1024:.1f} KB" for p in sorted(out_dir.glob("*.json"))}
    print("[OK] Exported EcoTwin India JSON data pack:", sizes)


if __name__ == "__main__":
    export_all()
