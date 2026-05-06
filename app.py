"""
Impact Simulator — AI Future Policy Lab
Flask backend + OOP simulation engine

10 policy domains · 10 SDG metrics · 15 cross-domain synergies
Country-specific baselines · Warnings · AI Policy Advisor · Impact Stories
Shock Events mode — simulate a sudden crisis mid-projection

Developed by Shlok Bagde | DS2 ( D21 )
"""

import math
import os
from collections import OrderedDict

from flask import Flask, jsonify, render_template, request


# ======================================================================
# Shock Events — one-time crises that interrupt a projection
# immediate: metric_key → additive delta (shock direction)
# recovery_domains: which policy domains accelerate recovery
# recovery_rate: fraction of shock recovered per year (base)
# ======================================================================
SHOCK_EVENTS = OrderedDict([
    ("pandemic", {
        "label": "Global Pandemic",
        "icon": "🦠",
        "color": "#ff5fa8",
        "description": "A rapidly spreading infectious disease collapses healthcare capacity, disrupts supply chains, and forces mass economic shutdowns.",
        "immediate": {
            "life_expectancy": -3.5,
            "gdp_growth": -3.8,
            "unemployment": +8.5,
            "food_security": -12.0,
            "poverty_rate": +7.0,
            "innovation_index": -5.0,
            "inequality_index": +5.0,
        },
        "recovery_domains": ["healthcare", "social_welfare", "technology", "governance"],
        "recovery_rate": 0.38,
    }),
    ("economic_crash", {
        "label": "Economic Crash",
        "icon": "📉",
        "color": "#a78bfa",
        "description": "A severe financial crisis triggers GDP contraction, bank failures, credit freezes, and a wave of mass unemployment.",
        "immediate": {
            "gdp_growth": -5.5,
            "unemployment": +10.0,
            "poverty_rate": +9.0,
            "inequality_index": +8.0,
            "infrastructure_quality": -5.0,
            "innovation_index": -9.0,
            "food_security": -6.0,
        },
        "recovery_domains": ["trade_industry", "governance", "infrastructure", "education"],
        "recovery_rate": 0.30,
    }),
    ("climate_disaster", {
        "label": "Climate Disaster",
        "icon": "🌪",
        "color": "#4ad6ff",
        "description": "Extreme weather events — floods, droughts, or wildfires — destroy crops, infrastructure, and displace millions of people.",
        "immediate": {
            "food_security": -22.0,
            "infrastructure_quality": -12.0,
            "poverty_rate": +10.0,
            "carbon_emissions": +3.5,
            "gdp_growth": -2.5,
            "life_expectancy": -1.8,
            "unemployment": +4.0,
        },
        "recovery_domains": ["climate_resilience", "agriculture", "infrastructure", "green_energy"],
        "recovery_rate": 0.26,
    }),
    ("financial_crisis", {
        "label": "Banking Crisis",
        "icon": "🏦",
        "color": "#ffd166",
        "description": "Systemic banking collapse freezes credit markets, halts investment, and triggers cascading failures across trade and industry.",
        "immediate": {
            "gdp_growth": -4.2,
            "unemployment": +7.5,
            "inequality_index": +9.5,
            "poverty_rate": +5.5,
            "innovation_index": -7.0,
            "infrastructure_quality": -3.0,
        },
        "recovery_domains": ["governance", "trade_industry", "education", "social_welfare"],
        "recovery_rate": 0.32,
    }),
    ("conflict", {
        "label": "Armed Conflict",
        "icon": "⚔",
        "color": "#fb7185",
        "description": "Regional armed conflict disrupts trade routes, destroys infrastructure, forces mass displacement, and collapses public services.",
        "immediate": {
            "infrastructure_quality": -20.0,
            "gdp_growth": -6.5,
            "food_security": -16.0,
            "life_expectancy": -5.5,
            "poverty_rate": +13.0,
            "unemployment": +11.0,
            "innovation_index": -10.0,
            "inequality_index": +7.0,
        },
        "recovery_domains": ["governance", "infrastructure", "healthcare", "trade_industry"],
        "recovery_rate": 0.20,
    }),
])


# ======================================================================
# Country baseline data
# ======================================================================
COUNTRY_DATA = OrderedDict([
    ("global", {
        "name": "Global Average", "flag": "🌍", "region": "World",
        "baselines": {
            "poverty_rate": 28.0, "carbon_emissions": 36.5,
            "literacy_rate": 72.0, "life_expectancy": 73.0,
            "gdp_growth": 2.5,    "food_security": 60.0,
            "unemployment": 6.2,  "inequality_index": 42.0,
            "infrastructure_quality": 55.0, "innovation_index": 50.0,
        },
        "domain_defaults": {k: 50 for k in [
            "education","green_energy","healthcare","infrastructure","agriculture",
            "technology","governance","social_welfare","trade_industry","climate_resilience",
        ]},
    }),
    ("india", {
        "name": "India", "flag": "🇮🇳", "region": "South Asia",
        "baselines": {
            "poverty_rate": 20.0, "carbon_emissions": 2.9,
            "literacy_rate": 77.0, "life_expectancy": 70.0,
            "gdp_growth": 6.5,   "food_security": 58.0,
            "unemployment": 8.1, "inequality_index": 35.0,
            "infrastructure_quality": 50.0, "innovation_index": 55.0,
        },
        "domain_defaults": {
            "education":55,"green_energy":60,"healthcare":50,"infrastructure":65,
            "agriculture":70,"technology":60,"governance":45,"social_welfare":50,
            "trade_industry":60,"climate_resilience":55,
        },
    }),
    ("usa", {
        "name": "United States", "flag": "🇺🇸", "region": "North America",
        "baselines": {
            "poverty_rate": 11.5, "carbon_emissions": 5.0,
            "literacy_rate": 99.0, "life_expectancy": 77.0,
            "gdp_growth": 2.1,   "food_security": 87.0,
            "unemployment": 3.7, "inequality_index": 41.0,
            "infrastructure_quality": 80.0, "innovation_index": 90.0,
        },
        "domain_defaults": {
            "education":70,"green_energy":55,"healthcare":75,"infrastructure":65,
            "agriculture":55,"technology":90,"governance":70,"social_welfare":65,
            "trade_industry":80,"climate_resilience":50,
        },
    }),
    ("china", {
        "name": "China", "flag": "🇨🇳", "region": "East Asia",
        "baselines": {
            "poverty_rate": 9.0, "carbon_emissions": 11.5,
            "literacy_rate": 96.0, "life_expectancy": 78.0,
            "gdp_growth": 4.5,  "food_security": 78.0,
            "unemployment": 5.1, "inequality_index": 38.0,
            "infrastructure_quality": 72.0, "innovation_index": 72.0,
        },
        "domain_defaults": {
            "education":75,"green_energy":70,"healthcare":65,"infrastructure":90,
            "agriculture":65,"technology":80,"governance":50,"social_welfare":60,
            "trade_industry":85,"climate_resilience":65,
        },
    }),
    ("brazil", {
        "name": "Brazil", "flag": "🇧🇷", "region": "South America",
        "baselines": {
            "poverty_rate": 26.0, "carbon_emissions": 0.5,
            "literacy_rate": 93.0, "life_expectancy": 75.0,
            "gdp_growth": 2.8,   "food_security": 75.0,
            "unemployment": 13.2, "inequality_index": 52.0,
            "infrastructure_quality": 55.0, "innovation_index": 48.0,
        },
        "domain_defaults": {
            "education":55,"green_energy":65,"healthcare":60,"infrastructure":50,
            "agriculture":65,"technology":45,"governance":40,"social_welfare":60,
            "trade_industry":55,"climate_resilience":55,
        },
    }),
    ("germany", {
        "name": "Germany", "flag": "🇩🇪", "region": "Europe",
        "baselines": {
            "poverty_rate": 3.0, "carbon_emissions": 0.7,
            "literacy_rate": 99.0, "life_expectancy": 81.0,
            "gdp_growth": 1.4,  "food_security": 89.0,
            "unemployment": 3.0, "inequality_index": 31.0,
            "infrastructure_quality": 87.0, "innovation_index": 85.0,
        },
        "domain_defaults": {
            "education":80,"green_energy":80,"healthcare":85,"infrastructure":80,
            "agriculture":55,"technology":85,"governance":85,"social_welfare":80,
            "trade_industry":80,"climate_resilience":80,
        },
    }),
    ("nigeria", {
        "name": "Nigeria", "flag": "🇳🇬", "region": "West Africa",
        "baselines": {
            "poverty_rate": 42.0, "carbon_emissions": 0.12,
            "literacy_rate": 62.0, "life_expectancy": 55.0,
            "gdp_growth": 3.2,   "food_security": 30.0,
            "unemployment": 17.5, "inequality_index": 43.0,
            "infrastructure_quality": 25.0, "innovation_index": 20.0,
        },
        "domain_defaults": {
            "education":40,"green_energy":25,"healthcare":35,"infrastructure":30,
            "agriculture":55,"technology":25,"governance":30,"social_welfare":30,
            "trade_industry":40,"climate_resilience":30,
        },
    }),
    ("uk", {
        "name": "United Kingdom", "flag": "🇬🇧", "region": "Europe",
        "baselines": {
            "poverty_rate": 11.0, "carbon_emissions": 0.38,
            "literacy_rate": 99.0, "life_expectancy": 81.0,
            "gdp_growth": 0.8,  "food_security": 83.0,
            "unemployment": 4.2, "inequality_index": 36.0,
            "infrastructure_quality": 82.0, "innovation_index": 82.0,
        },
        "domain_defaults": {
            "education":75,"green_energy":70,"healthcare":80,"infrastructure":70,
            "agriculture":50,"technology":80,"governance":80,"social_welfare":75,
            "trade_industry":75,"climate_resilience":70,
        },
    }),
    ("japan", {
        "name": "Japan", "flag": "🇯🇵", "region": "East Asia",
        "baselines": {
            "poverty_rate": 2.5, "carbon_emissions": 1.06,
            "literacy_rate": 99.0, "life_expectancy": 84.0,
            "gdp_growth": 1.5,  "food_security": 88.0,
            "unemployment": 2.6, "inequality_index": 32.0,
            "infrastructure_quality": 88.0, "innovation_index": 84.0,
        },
        "domain_defaults": {
            "education":80,"green_energy":65,"healthcare":85,"infrastructure":85,
            "agriculture":60,"technology":90,"governance":80,"social_welfare":75,
            "trade_industry":80,"climate_resilience":70,
        },
    }),
    ("australia", {
        "name": "Australia", "flag": "🇦🇺", "region": "Oceania",
        "baselines": {
            "poverty_rate": 5.5, "carbon_emissions": 0.42,
            "literacy_rate": 99.0, "life_expectancy": 83.0,
            "gdp_growth": 2.0,  "food_security": 88.0,
            "unemployment": 4.5, "inequality_index": 34.0,
            "infrastructure_quality": 85.0, "innovation_index": 80.0,
        },
        "domain_defaults": {
            "education":75,"green_energy":55,"healthcare":80,"infrastructure":75,
            "agriculture":65,"technology":75,"governance":80,"social_welfare":75,
            "trade_industry":70,"climate_resilience":55,
        },
    }),
    ("south_africa", {
        "name": "South Africa", "flag": "🇿🇦", "region": "Southern Africa",
        "baselines": {
            "poverty_rate": 37.0, "carbon_emissions": 0.47,
            "literacy_rate": 87.0, "life_expectancy": 64.0,
            "gdp_growth": 1.0,   "food_security": 49.0,
            "unemployment": 22.0, "inequality_index": 57.0,
            "infrastructure_quality": 45.0, "innovation_index": 35.0,
        },
        "domain_defaults": {
            "education":50,"green_energy":35,"healthcare":50,"infrastructure":40,
            "agriculture":50,"technology":35,"governance":35,"social_welfare":45,
            "trade_industry":50,"climate_resilience":35,
        },
    }),
])


# ======================================================================
# Simulation engine
# ======================================================================
class Simulator:

    START_YEAR = 2026
    MIN_HORIZON = 1
    MAX_HORIZON = 50
    DEFAULT_HORIZON = 5

    DOMAINS = OrderedDict([
        ("education",          {"label": "Education Investment",         "hint": "Schools, teachers, digital access"}),
        ("green_energy",       {"label": "Green Energy Transition",      "hint": "Renewables, grid, electrification"}),
        ("healthcare",         {"label": "Healthcare Funding",           "hint": "Clinics, prevention, workforce"}),
        ("infrastructure",     {"label": "Infrastructure",               "hint": "Roads, rail, water, housing"}),
        ("agriculture",        {"label": "Agriculture & Food",           "hint": "Yields, irrigation, food systems"}),
        ("technology",         {"label": "Tech & Innovation",            "hint": "R&D, digital adoption, AI"}),
        ("governance",         {"label": "Governance & Anti-Corruption", "hint": "Institutions, rule of law"}),
        ("social_welfare",     {"label": "Social Welfare",               "hint": "Safety nets, pensions, transfers"}),
        ("trade_industry",     {"label": "Trade & Industry",             "hint": "Exports, manufacturing, SMEs"}),
        ("climate_resilience", {"label": "Climate Resilience",           "hint": "Adaptation, biodiversity, water"}),
    ])

    METRICS = OrderedDict([
        ("poverty_rate", {
            "label": "Poverty Rate", "unit": "%", "color": "#39ff8a",
            "baseline": 28.0, "floor": 1.0, "ceil": 60.0,
            "direction": "lower_better", "drift": 0.35,
            "weights": {"education":1.3,"healthcare":1.0,"social_welfare":1.4,"trade_industry":0.9,"governance":0.8,"agriculture":0.7},
        }),
        ("carbon_emissions", {
            "label": "Carbon Emissions", "unit": "Gt", "color": "#4ad6ff",
            "baseline": 36.5, "floor": 0.05, "ceil": 60.0,
            "direction": "lower_better", "drift": 0.65,
            "weights": {"green_energy":1.6,"climate_resilience":1.1,"technology":0.6,"infrastructure":0.4},
        }),
        ("literacy_rate", {
            "label": "Literacy Rate", "unit": "%", "color": "#ff5fa8",
            "baseline": 72.0, "floor": 30.0, "ceil": 99.5,
            "direction": "higher_better", "drift": 0.20,
            "weights": {"education":1.8,"technology":0.5,"social_welfare":0.6,"healthcare":0.4},
        }),
        ("life_expectancy", {
            "label": "Life Expectancy", "unit": "yrs", "color": "#ffd166",
            "baseline": 73.0, "floor": 50.0, "ceil": 95.0,
            "direction": "higher_better", "drift": 0.15,
            "weights": {"healthcare":1.5,"social_welfare":0.7,"agriculture":0.5,"green_energy":0.4,"infrastructure":0.4},
        }),
        ("gdp_growth", {
            "label": "GDP Growth", "unit": "%", "color": "#a78bfa",
            "baseline": 2.5, "floor": -2.0, "ceil": 9.0,
            "direction": "higher_better", "drift": 0.30,
            "weights": {"trade_industry":1.0,"infrastructure":0.9,"technology":1.0,"education":0.5,"agriculture":0.4},
        }),
        ("food_security", {
            "label": "Food Security", "unit": "/100", "color": "#65f0c2",
            "baseline": 60.0, "floor": 10.0, "ceil": 99.0,
            "direction": "higher_better", "drift": 0.25,
            "weights": {"agriculture":1.6,"climate_resilience":0.7,"trade_industry":0.5,"infrastructure":0.5,"technology":0.5},
        }),
        ("unemployment", {
            "label": "Unemployment", "unit": "%", "color": "#fb7185",
            "baseline": 6.2, "floor": 1.0, "ceil": 25.0,
            "direction": "lower_better", "drift": 0.20,
            "weights": {"trade_industry":1.1,"education":0.7,"infrastructure":0.7,"technology":0.4,"agriculture":0.4},
        }),
        ("inequality_index", {
            "label": "Inequality (Gini)", "unit": "x100", "color": "#f59e0b",
            "baseline": 42.0, "floor": 18.0, "ceil": 65.0,
            "direction": "lower_better", "drift": 0.30,
            "weights": {"social_welfare":1.3,"education":0.9,"healthcare":0.8,"governance":1.0},
        }),
        ("infrastructure_quality", {
            "label": "Infrastructure Quality", "unit": "/100", "color": "#22d3ee",
            "baseline": 55.0, "floor": 10.0, "ceil": 99.0,
            "direction": "higher_better", "drift": 0.30,
            "weights": {"infrastructure":1.7,"green_energy":0.6,"trade_industry":0.4,"technology":0.4},
        }),
        ("innovation_index", {
            "label": "Innovation Index", "unit": "/100", "color": "#c084fc",
            "baseline": 50.0, "floor": 10.0, "ceil": 99.0,
            "direction": "higher_better", "drift": 0.20,
            "weights": {"technology":1.7,"education":1.1,"trade_industry":0.5,"governance":0.4},
        }),
    ])

    SYNERGIES = [
        {"a":"technology",      "b":"agriculture",    "metric":"food_security",         "weight":0.95,"label":"AgriTech yields"},
        {"a":"technology",      "b":"agriculture",    "metric":"gdp_growth",            "weight":0.55,"label":"Smart farming output"},
        {"a":"education",       "b":"healthcare",     "metric":"life_expectancy",       "weight":0.70,"label":"Health literacy compounds"},
        {"a":"education",       "b":"healthcare",     "metric":"literacy_rate",         "weight":0.45,"label":"Healthy students learn more"},
        {"a":"green_energy",    "b":"infrastructure", "metric":"carbon_emissions",      "weight":0.95,"label":"Clean grid build-out"},
        {"a":"education",       "b":"technology",     "metric":"innovation_index",      "weight":1.05,"label":"Talent meets tooling"},
        {"a":"healthcare",      "b":"social_welfare", "metric":"inequality_index",      "weight":0.85,"label":"Universal safety net"},
        {"a":"infrastructure",  "b":"trade_industry", "metric":"gdp_growth",            "weight":0.85,"label":"Supply-chain uplift"},
        {"a":"governance",      "b":"social_welfare", "metric":"inequality_index",      "weight":0.65,"label":"Effective redistribution"},
        {"a":"climate_resilience","b":"agriculture",  "metric":"food_security",         "weight":0.65,"label":"Climate-proof yields"},
        {"a":"technology",      "b":"healthcare",     "metric":"life_expectancy",       "weight":0.55,"label":"Med-tech adoption"},
        {"a":"trade_industry",  "b":"education",      "metric":"unemployment",          "weight":0.75,"label":"Skills match the job market"},
        {"a":"governance",      "b":"trade_industry", "metric":"gdp_growth",            "weight":0.55,"label":"Predictable rule of law"},
        {"a":"infrastructure",  "b":"agriculture",    "metric":"food_security",         "weight":0.50,"label":"Cold-chain & roads"},
        {"a":"education",       "b":"social_welfare", "metric":"poverty_rate",          "weight":0.85,"label":"Generational mobility"},
    ]

    def __init__(self, inputs: dict, horizon: int = DEFAULT_HORIZON,
                 country: str = "global", shock_key: str = None, shock_at: int = None):
        self.inputs = {k: self._clamp(inputs.get(k, 50)) for k in self.DOMAINS}
        self.horizon = self._clamp_horizon(horizon)
        self.country_key = country if country in COUNTRY_DATA else "global"
        self._country = COUNTRY_DATA[self.country_key]

        self.shock_key = shock_key if shock_key in SHOCK_EVENTS else None
        self.shock = SHOCK_EVENTS.get(self.shock_key) if self.shock_key else None
        if self.shock and shock_at is not None:
            try:
                sa = int(float(shock_at))
            except (TypeError, ValueError):
                sa = max(1, self.horizon // 3)
            self.shock_at = max(1, min(self.horizon - 1, sa))
        else:
            self.shock_at = None

    @staticmethod
    def _clamp(v):
        try:
            x = float(v)
        except (TypeError, ValueError):
            x = 0.0
        return max(0.0, min(100.0, x))

    @classmethod
    def _clamp_horizon(cls, n):
        try:
            x = int(float(n))
        except (TypeError, ValueError):
            x = cls.DEFAULT_HORIZON
        return max(cls.MIN_HORIZON, min(cls.MAX_HORIZON, x))

    @staticmethod
    def _n(v):
        return v / 100.0

    def _baseline(self, key):
        raw = self._country["baselines"].get(key, self.METRICS[key]["baseline"])
        spec = self.METRICS[key]
        return max(spec["floor"], min(spec["ceil"], raw))

    def _project(self, key):
        spec = self.METRICS[key]
        direction = spec["direction"]
        floor_v, ceil_v = spec["floor"], spec["ceil"]
        base = self._baseline(key)

        direct = sum(
            w * math.sqrt(self._n(self.inputs.get(d, 0)))
            for d, w in spec["weights"].items()
        )
        synergy_boost = sum(
            s["weight"] * self._n(self.inputs.get(s["a"], 0)) *
            self._n(self.inputs.get(s["b"], 0))
            for s in self.SYNERGIES if s["metric"] == key
        )

        weighted_domains = list(spec["weights"].keys())
        avg_invest = (
            sum(self._n(self.inputs.get(d, 0)) for d in weighted_domains)
            / max(len(weighted_domains), 1)
        )
        drift = spec["drift"] * (1 - 0.65 * avg_invest)

        base_annual = (
            -(direct + synergy_boost) * 0.28 + drift
            if direction == "lower_better"
            else (direct + synergy_boost) * 0.28 - drift
        )

        shock = self.shock
        recovery_strength = 0.0
        if shock:
            rec_domains = shock.get("recovery_domains", [])
            recovery_strength = (
                sum(self._n(self.inputs.get(d, 0)) for d in rec_domains)
                / max(len(rec_domains), 1)
            )

        series, scores, val = [], [], base
        shock_applied = False

        for t in range(self.horizon + 1):
            if t > 0:
                step_annual = base_annual

                if shock_applied and shock and t > self.shock_at:
                    years_since = t - self.shock_at
                    rec_mag = shock["recovery_rate"] * recovery_strength / math.sqrt(years_since)
                    if direction == "lower_better":
                        step_annual -= rec_mag
                    else:
                        step_annual += rec_mag

                if step_annual < 0:
                    dist = max(val - floor_v, 0.001)
                    norm = max(base - floor_v, 0.001)
                else:
                    dist = max(ceil_v - val, 0.001)
                    norm = max(ceil_v - base, 0.001)

                step = step_annual * (dist / norm)
                val = max(floor_v, min(ceil_v, val + step))

                if shock and self.shock_at and t == self.shock_at and not shock_applied:
                    delta = shock["immediate"].get(key, 0.0)
                    val = max(floor_v, min(ceil_v, val + delta))
                    shock_applied = True

            series.append(round(val, 3))
            scores.append(self._score(key, val))

        return {
            "key": key,
            "label": spec["label"],
            "unit": spec["unit"],
            "color": spec["color"],
            "direction": direction,
            "baseline": round(base, 3),
            "data": series,
            "scores": scores,
            "annual_change": round(base_annual, 4),
            "shock_at": self.shock_at,
        }

    def _score(self, key, val):
        spec = self.METRICS[key]
        floor_v, ceil_v = spec["floor"], spec["ceil"]
        if ceil_v == floor_v:
            return 50.0
        ratio = (val - floor_v) / (ceil_v - floor_v)
        ratio = max(0.0, min(1.0, ratio))
        if spec["direction"] == "lower_better":
            ratio = 1 - ratio
        return round(ratio * 100, 2)

    def _active_synergies(self):
        out = []
        for s in self.SYNERGIES:
            a = self._n(self.inputs.get(s["a"], 0))
            b = self._n(self.inputs.get(s["b"], 0))
            strength = s["weight"] * a * b
            if strength <= 0.05:
                continue
            out.append({
                "label": s["label"],
                "metric": s["metric"],
                "metric_label": self.METRICS[s["metric"]]["label"],
                "domains": [self.DOMAINS[s["a"]]["label"], self.DOMAINS[s["b"]]["label"]],
                "strength": round(strength, 3),
                "strength_pct": round((strength / s["weight"]) * 100, 1),
            })
        out.sort(key=lambda x: x["strength"], reverse=True)
        return out[:8]

    def _compute_warnings(self):
        inp = self.inputs
        warns = []

        if inp["infrastructure"] > 65 and inp["green_energy"] < 35:
            warns.append({"level":"risk","text":"High Infrastructure + low Green Energy: rapid build-out without clean power significantly raises carbon emissions."})
        if inp["social_welfare"] > 70 and inp["trade_industry"] < 30:
            warns.append({"level":"risk","text":"High Social Welfare spending with weak Trade & Industry risks fiscal stress — growth engine is insufficient."})
        if inp["technology"] > 70 and inp["education"] < 30:
            warns.append({"level":"caution","text":"Tech investment without Education foundation reduces adoption capacity — skilled workforce gap limits returns."})
        if inp["agriculture"] > 70 and inp["climate_resilience"] < 30:
            warns.append({"level":"caution","text":"Intensive Agriculture without Climate Resilience risks yield collapse from extreme weather events."})
        if inp["governance"] < 20:
            warns.append({"level":"risk","text":"Very low Governance investment reduces effectiveness of every other policy — corruption erodes returns."})
        if inp["healthcare"] < 20 and inp["social_welfare"] > 60:
            warns.append({"level":"caution","text":"Social transfers without healthcare investment limits human-capital gains — illness traps households in poverty."})
        if sum(inp.values()) > 750:
            warns.append({"level":"info","text":f"Total investment intensity is {int(sum(inp.values()))}/1000 — this exceeds typical budget constraints."})

        if self.shock:
            rec_domains = self.shock.get("recovery_domains", [])
            rec_strength = sum(self._n(inp.get(d, 0)) for d in rec_domains) / max(len(rec_domains), 1)
            if rec_strength < 0.35:
                warns.append({
                    "level": "risk",
                    "text": (
                        f"[{self.shock['label']}] Recovery policy is WEAK ({int(rec_strength*100)}%) — "
                        f"raise {', '.join(self.DOMAINS[d]['label'] for d in rec_domains[:2])} to accelerate bounce-back."
                    ),
                })

        return warns

    def _impact_stories(self, metrics_result):
        stories = []
        country = self._country["name"]
        h = self.horizon

        for key, proj in metrics_result.items():
            spec = self.METRICS[key]
            start, end = proj["data"][0], proj["data"][-1]
            if start == 0:
                continue
            pct = abs((end - start) / start * 100)
            improving = end < start if spec["direction"] == "lower_better" else end > start
            if not improving or pct < 3:
                continue
            delta = abs(end - start)

            if key == "poverty_rate":
                stories.append(f"In {country}, poverty falls by {delta:.1f} pp over {h} years — potentially lifting millions out of subsistence-level income.")
            elif key == "carbon_emissions":
                stories.append(f"Emissions drop by {delta:.2f} Gt in {h} years — equivalent to retiring dozens of major coal plants and meaningfully slowing warming.")
            elif key == "literacy_rate":
                stories.append(f"Literacy improves by {delta:.1f} pp, expanding the educated workforce and compounding long-term innovation and productivity gains.")
            elif key == "life_expectancy":
                stories.append(f"Life expectancy rises by {delta:.1f} years in {country} — reducing premature mortality and boosting workforce participation.")
            elif key == "gdp_growth":
                stories.append(f"GDP growth rate reaches {end:.2f}% — compounds into substantially larger output over a {h}-year horizon.")
            elif key == "food_security":
                stories.append(f"Food security index gains {delta:.1f} points, reducing chronic hunger and improving child development outcomes.")
            elif key == "unemployment":
                stories.append(f"Unemployment falls from {start:.1f}% to {end:.1f}% — formal job creation reduces social strain and widens the tax base.")
            elif key == "inequality_index":
                stories.append(f"Inequality (Gini) contracts by {delta:.1f} points, improving social cohesion and long-run political stability.")

        if self.shock:
            stories.insert(0, f"[{self.shock['label']}] Despite the shock hitting in year {self.shock_at}, sustained policy investment enables partial-to-full recovery of key metrics by end of the {h}-year window.")

        return stories[:4]

    def _suggest(self, summary):
        suggestions = []
        inp = self.inputs

        for key, s in summary.items():
            if s["final_score"] >= 65:
                continue
            spec = self.METRICS[key]
            candidates = sorted(spec["weights"].items(), key=lambda x: x[1], reverse=True)
            for domain, _ in candidates:
                current = inp.get(domain, 50)
                if current < 70:
                    target = min(95, current + 18)
                    suggestions.append({
                        "domain": domain,
                        "domain_label": self.DOMAINS[domain]["label"],
                        "metric": spec["label"],
                        "current": int(current),
                        "suggested": int(target),
                        "impact": f"Projected ~{abs(s['improvement_pct'] * 0.35):.1f}% further improvement in {spec['label']}.",
                    })
                    break

        for s in self.SYNERGIES:
            a_val, b_val = inp.get(s["a"], 0), inp.get(s["b"], 0)
            if a_val < 50 and b_val < 50:
                suggestions.append({
                    "domain": s["a"],
                    "domain_label": self.DOMAINS[s["a"]]["label"],
                    "metric": self.METRICS[s["metric"]]["label"],
                    "current": int(a_val),
                    "suggested": int(min(70, a_val + 20)),
                    "impact": f"Unlock '{s['label']}' synergy — raising both domains together amplifies {self.METRICS[s['metric']]['label']}.",
                })
                break

        if inp.get("governance", 50) < 30:
            suggestions.append({
                "domain": "governance",
                "domain_label": "Governance & Anti-Corruption",
                "metric": "All metrics (systemic multiplier)",
                "current": int(inp.get("governance", 30)),
                "suggested": 50,
                "impact": "Low governance undermines every other policy. Raising it boosts effectiveness across the board.",
            })

        if self.shock:
            rec_domains = self.shock.get("recovery_domains", [])
            for d in rec_domains[:2]:
                current = inp.get(d, 50)
                if current < 65:
                    suggestions.insert(0, {
                        "domain": d,
                        "domain_label": self.DOMAINS[d]["label"],
                        "metric": f"Recovery from {self.shock['label']}",
                        "current": int(current),
                        "suggested": int(min(85, current + 20)),
                        "impact": f"Key recovery domain for {self.shock['label']}. Raising it accelerates post-shock bounce-back.",
                    })

        seen, deduped = set(), []
        for s in suggestions:
            if s["domain"] not in seen:
                seen.add(s["domain"])
                deduped.append(s)
        return deduped[:5]

    def _recovery_rating(self):
        if not self.shock:
            return None
        rec_domains = self.shock.get("recovery_domains", [])
        strength = sum(self._n(self.inputs.get(d, 0)) for d in rec_domains) / max(len(rec_domains), 1)
        if strength >= 0.65:
            return {"label": "Strong", "detail": "Rapid bounce-back expected. Policies are well-positioned to absorb this shock.", "pct": round(strength * 100)}
        elif strength >= 0.38:
            return {"label": "Moderate", "detail": "Partial recovery within the horizon. Consider boosting recovery domains.", "pct": round(strength * 100)}
        else:
            return {"label": "Weak", "detail": "Lasting damage likely. Recovery domains are under-invested — significant policy risk.", "pct": round(strength * 100)}

    def years(self):
        return [self.START_YEAR + i for i in range(self.horizon + 1)]

    def run(self):
        years = self.years()
        metrics = OrderedDict((k, self._project(k)) for k in self.METRICS)

        summary = {}
        overall_scores = []
        for k, m in metrics.items():
            start, end = m["data"][0], m["data"][-1]
            delta = round(end - start, 3)
            pct = (
                -((end - start) / start * 100) if m["direction"] == "lower_better"
                else ((end - start) / start * 100)
            ) if start else 0
            summary[k] = {
                "start": start, "end": end, "delta": delta,
                "improvement_pct": round(pct, 2),
                "final_score": m["scores"][-1],
            }
            overall_scores.append(m["scores"][-1])

        result = {
            "horizon": self.horizon,
            "years": years,
            "inputs": self.inputs,
            "country": self.country_key,
            "country_name": self._country["name"],
            "metrics": metrics,
            "summary": summary,
            "overall_score": round(sum(overall_scores) / len(overall_scores), 1),
            "synergies": self._active_synergies(),
            "warnings": self._compute_warnings(),
            "stories": self._impact_stories(metrics),
            "suggestions": self._suggest(summary),
            "shock": None,
        }

        if self.shock:
            result["shock"] = {
                "key": self.shock_key,
                "label": self.shock["label"],
                "icon": self.shock["icon"],
                "color": self.shock["color"],
                "description": self.shock["description"],
                "at": self.shock_at,
                "year": self.START_YEAR + self.shock_at,
                "recovery_rating": self._recovery_rating(),
                "top_hit_metrics": sorted(
                    [
                        {"metric": self.METRICS[k]["label"], "delta": v}
                        for k, v in self.shock["immediate"].items()
                    ],
                    key=lambda x: abs(x["delta"]), reverse=True
                )[:3],
            }

        return result


# ======================================================================
# Flask app
# ======================================================================
app = Flask(__name__, static_folder="static", template_folder="templates")


def _read_payload():
    if request.method == "POST":
        return request.get_json(silent=True) or {}
    return request.args


@app.route("/")
def index():
    return render_template(
        "index.html",
        domains=Simulator.DOMAINS,
        metrics=Simulator.METRICS,
        countries=COUNTRY_DATA,
        max_horizon=Simulator.MAX_HORIZON,
        min_horizon=Simulator.MIN_HORIZON,
        default_horizon=Simulator.DEFAULT_HORIZON,
    )


@app.route("/api/simulate", methods=["GET", "POST"])
def api_simulate():
    payload = _read_payload()
    inputs = {k: payload.get(k, 50) for k in Simulator.DOMAINS}
    horizon = payload.get("horizon", Simulator.DEFAULT_HORIZON)
    country = payload.get("country", "global")
    shock_key = payload.get("shock") or None
    shock_at  = payload.get("shock_at") or None
    sim = Simulator(inputs, horizon, country, shock_key, shock_at)
    return jsonify(sim.run())


@app.route("/api/config")
def api_config():
    return jsonify({
        "domains": [{"key": k, **v} for k, v in Simulator.DOMAINS.items()],
        "metrics": [
            {"key":k,"label":v["label"],"unit":v["unit"],"color":v["color"],"direction":v["direction"],"baseline":v["baseline"]}
            for k, v in Simulator.METRICS.items()
        ],
        "horizon": {"min": Simulator.MIN_HORIZON, "max": Simulator.MAX_HORIZON, "default": Simulator.DEFAULT_HORIZON},
        "synergies": Simulator.SYNERGIES,
    })


@app.route("/api/countries")
def api_countries():
    return jsonify([
        {"key":k,"name":v["name"],"flag":v["flag"],"region":v["region"],"domain_defaults":v["domain_defaults"]}
        for k, v in COUNTRY_DATA.items()
    ])


@app.route("/api/shocks")
def api_shocks():
    return jsonify([
        {"key":k,"label":v["label"],"icon":v["icon"],"color":v["color"],"description":v["description"],"recovery_domains":v["recovery_domains"]}
        for k, v in SHOCK_EVENTS.items()
    ])


@app.route("/api/healthz")
def healthz():
    return jsonify({"status": "ok"})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)