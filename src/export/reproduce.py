#!/usr/bin/env python3
"""Independent check of a PlasmaScope analysis. Needs only numpy.

Usage: python reproduce.py [path/to/data.csv]

Reads the raw oscilloscope file, repeats every step in numpy and compares the
results with the values PlasmaScope displayed (SI units throughout).
"""
import json
import os
import sys

import numpy as np

SETUP = {}
EXPECTED = {}

SCALE = {"s": 1, "ms": 1e-3, "µs": 1e-6, "ns": 1e-9, "kV": 1e3, "V": 1, "mV": 1e-3, "A": 1, "mA": 1e-3, "µA": 1e-6}
P = SETUP["params"]


# ---------------------------------------------------------------- raw file
def read_columns(path):
    raw = open(path, "rb").read()
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        text = raw.decode("utf-16")
    else:
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = raw.decode("cp1252")
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    while lines and not lines[0].strip():
        lines.pop(0)
    src = SETUP["source"]
    rows = []
    for line in lines[src["dataStart"]:]:
        parts = line.split() if src["delimiter"] == " " else line.split(src["delimiter"])
        try:
            cells = [parts[f].strip().strip('"') for f in src["fields"]]
            if src["decimalComma"]:
                cells = [c.replace(",", ".") for c in cells]
            rows.append([float(c.replace("∞", "inf")) for c in cells])
        except (IndexError, ValueError):
            continue
    data = np.array(rows).T
    for c in data:  # over-range markers become the largest finite reading
        ok = np.isfinite(c)
        c[~ok & (c > 0)], c[~ok & (c < 0)] = c[ok].max(), c[ok].min()
    return data


def thin(x):
    return x[:: max(1, len(x) // 10000)]


def median(x):
    return float(np.median(thin(x)))


def load(path):
    data, m = read_columns(path), SETUP["mapping"]
    sign = lambda c: -1.0 if c["invert"] else 1.0
    v = data[m["v"]["column"]] * SCALE[m["v"]["unit"]] * m["v"]["attenuation"] * sign(m["v"])
    i = q = None
    if m["i"]:
        c = m["i"]
        gain = {"direct": 1.0, "gain": c["value"], "shunt": 1.0 / c["value"]}[c["conversion"]]
        i = data[c["column"]] * SCALE[c["unit"]] * gain * sign(c)
    if m["m"]:
        c = m["m"]
        q = data[c["column"]] * SCALE[c["unit"]] * c["attenuation"] * c["cm_nF"] * 1e-9 * sign(c)
    n = len(v)
    if m["time"]["kind"] == "uniform":
        return SETUP["time_base"]["t0"], m["time"]["dt_ns"] * 1e-9, v, i, q
    t = data[m["time"]["column"]] * SCALE[m["time"]["unit"]]
    k = np.arange(n) - (n - 1) / 2
    dt = float(k @ (t - t.mean()) / (k @ k))
    t0 = t.mean() - dt * (n - 1) / 2
    steps = np.diff(t)
    step = median(steps)
    grid = None
    if (steps > 1.5 * step).any() and np.mean(np.abs(steps - step) < 0.1 * step) > 0.9:  # missing rows
        count = int(round((t[-1] - t[0]) / step)) + 1
        t0, dt = t[0], (t[-1] - t[0]) / (count - 1)
        grid = t0 + np.arange(count) * dt
    elif np.abs(t - t0 - np.arange(n) * dt).max() > 1.5 * dt:  # uneven sampling
        grid = t0 + np.arange(n) * dt
    if grid is not None:
        v, i, q = (None if y is None else np.interp(grid, t, y) for y in (v, i, q))
    return t0, dt, v, i, q


# -------------------------------------------------------------- numerics
def at(x, p):
    return np.interp(p, np.arange(len(x)), x)


def smooth(x, width):
    half = int(width // 2)
    if half < 1:
        return x.copy()
    n = len(x)
    k = np.arange(n)
    h = np.minimum(np.minimum(half, k), n - 1 - k)
    for _ in range(2):
        cum = np.concatenate([[0.0], np.cumsum(x)])
        x = (cum[k + h + 1] - cum[k - h]) / (2 * h + 1)
    return x


def derivative(x, dt, width):
    return np.gradient(smooth(x, width), dt)


def window(x, a, b):
    """Samples on [a, b] including interpolated end points, and their positions."""
    p = np.arange(np.ceil(a), np.floor(b) + 1)
    p = np.concatenate([[a], p, [b]])
    return p, at(x, p)


def int_product(x, y, a, b):
    p, xs = window(x, a, b)
    return float(np.trapezoid(xs * at(y, p), p))


def int_v_dq(v, q, a, b):
    p, vs = window(v, a, b)
    return float(np.sum(0.5 * (vs[1:] + vs[:-1]) * np.diff(at(q, p))))


def extend(x, pad, period):
    """Continue the record periodically by pad samples on both sides, keeping the drift per period."""
    last = len(x) - 1
    per = min(period, last)
    k = np.arange(1, pad + 1)
    lo = at(x, per - k % per) - (at(x, per) - x[0])
    hi = at(x, last - per + k % per) + (x[-1] - at(x, last - per))
    return np.concatenate([lo[::-1], x, hi])


def periodic_derivative(x, dt, width, period):
    pad = int(np.ceil(width)) + 2
    return derivative(extend(x, pad, period), dt, width)[pad:pad + len(x)]


def shift(x, s, period):
    """x(t + s) by four-point Lagrange interpolation, extended periodically at the ends."""
    if s == 0:
        return x
    n, m = len(x), int(np.floor(s))
    f, pad = s - m, abs(m) + 3
    y = extend(x, pad, period)
    w = [-f * (f - 1) * (f - 2) / 6, (f + 1) * (f - 1) * (f - 2) / 2, -(f + 1) * f * (f - 2) / 2, (f + 1) * f * (f - 1) / 6]
    j = pad + m + np.arange(n)
    return sum(c * y[j + o] for c, o in zip(w, (-1, 0, 1, 2)))


def fundamental_hz(v, dt):
    n = 2 ** int(np.log2(len(v)))
    y = (v[:n] - v[:n].mean()) * (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n) / n))
    mag = np.abs(np.fft.rfft(y, 4 * n))
    k = int(np.argmax(mag[1:-1])) + 1
    a, b, c = np.log(mag[k - 1:k + 2])
    return repetition(v, 4 * n / (k + 0.5 * (a - c) / (a - 2 * b + c))) / dt


def repetition(v, period):
    """Repetition rate per sample. In a train of short pulses the strongest spectral line can be a
    high harmonic; the record then repeats much better after several of its periods than after one."""
    n = len(v)
    k_max = int(n / 2 / period)
    if k_max < 2:
        return 1 / period
    y = v - v.mean()
    energy = np.concatenate([[0], np.cumsum(y * y)])
    lag = np.arange(n)
    similar = np.fft.irfft(np.abs(np.fft.rfft(y, 2 * n)) ** 2)[:n]
    similar = similar / np.sqrt(np.maximum(energy[n - lag] * (energy[n] - energy[lag]), 1e-300))
    found = []
    for k in range(1, k_max + 1):
        lo, hi = max(1, int(np.ceil((k - 0.125) * period))), int(min(n - 2, (k + 0.125) * period))
        found.append(lo + int(np.argmax(similar[lo:hi + 1])))
    top = similar[found].max()
    if top < 0.5 or similar[found[0]] > 0.8 * top:
        return 1 / period
    best = next(k for k in found if similar[k] >= 0.9 * top)
    a, b, c = similar[best - 1:best + 2]
    return 1 / (best + 0.5 * (a - c) / (a - 2 * b + c))


def sine_fit_hz(v, dt, guess):
    """Least-squares sine for records too short to time from zero crossings."""
    step = max(1, len(v) // 1000)
    x = v[::step]
    k = np.arange(len(x)) - len(x) / 2

    def cost(f):
        w = 2 * np.pi * f * dt * step
        basis = np.stack([np.ones(len(x)), np.cos(w * k), np.sin(w * k)], 1)
        return np.sum((x - basis @ np.linalg.lstsq(basis, x, rcond=None)[0]) ** 2)

    grid = guess * (0.65 + 0.01 * np.arange(71))
    best = min(69, max(1, int(np.argmin([cost(f) for f in grid]))))
    a, b, g = grid[best - 1], grid[best + 1], (5 ** 0.5 - 1) / 2
    for _ in range(40):
        c, d = b - g * (b - a), a + g * (b - a)
        a, b = (a, d) if cost(c) < cost(d) else (c, b)
    return (a + b) / 2


def crossings(y, sign):
    s, arm = sign * y, -0.35 * np.sqrt(np.mean(y * y))
    out, armed = [], False
    # Only samples below the arming level or at an upward crossing change the state.
    cross = np.zeros(len(s), bool)
    cross[1:] = (s[:-1] < 0) & (s[1:] >= 0)
    for k in np.flatnonzero((s < arm) | cross):
        if s[k] < arm:
            armed = True
        elif armed:
            out.append(k - 1 + s[k - 1] / (s[k - 1] - s[k]))
            armed = False
    return np.array(out)


def find_cycles(v, dt):
    f0 = P["freqOverride_kHz"] * 1e3 if P["freqOverride_kHz"] else fundamental_hz(v, dt)
    period = 1 / (f0 * dt)
    low, mean, found = smooth(v, period / 40), v.mean(), None
    for _ in range(3):  # later passes take the mean over whole cycles only
        up, down = crossings(low - mean, 1), crossings(low - mean, -1)
        best = up if len(up) >= len(down) else down
        if len(best) < 2 or np.any(np.abs(np.diff(best) / period - 1) >= 0.2):
            break
        found = best
        mean = int_product(v, np.ones(len(v)), best[0], best[-1]) / (best[-1] - best[0])
    if found is not None:
        return found
    if len(best) < 2 and not P["freqOverride_kHz"]:
        period = 1 / (sine_fit_hz(v, dt, f0) * dt)
    count = int((len(v) - 1) / period + 1e-6)
    start = best[0] if len(best) and best[0] + count * period <= len(v) - 1 else 0
    return np.minimum(len(v) - 1, start + np.arange(count + 1) * period)


def phasor(x, a, b):
    p = np.arange(np.ceil(a), np.floor(b) + 1)
    w = np.ones(len(p))
    w[0], w[-1] = 0.5 + p[0] - a, 0.5 + b - p[-1]
    return 2 / (b - a) * np.sum(w * x[p.astype(int)] * np.exp(-2j * np.pi * (p - a) / (b - a)))


# --------------------------------------------------------------- analysis
def analyse(path):
    t0, dt, v_raw, i_raw, q_raw = load(path)
    vi, n = P["mode"] == "vi", len(v_raw)
    x_raw = i_raw if vi else q_raw
    cyc = P["window"] == "cycles"
    if cyc:
        bounds = find_cycles(v_raw, dt)
        total = len(bounds) - 1
        first = min(total, max(1, P["firstCycle"] or 1))
        last = min(total, max(first, P["lastCycle"] or total))
        bounds = bounds[first - 1:last + 1]
        f = (len(bounds) - 1) / ((bounds[-1] - bounds[0]) * dt)
        period = 1 / (f * dt)
    else:
        bounds, period = np.array([0.0, n - 1.0]), n - 1
        f = P["freqOverride_kHz"] * 1e3 if P["freqOverride_kHz"] else 1 / ((n - 1) * dt)
    a, b, N = bounds[0], bounds[-1], len(bounds) - 1
    base = (n - 1) if not cyc else period
    one = np.ones(n)
    v_mean, x_mean = (int_product(y, one, a, b) / (b - a) for y in (v_raw, x_raw))
    off = lambda sub: (v_raw - v_mean, x_raw - x_mean) if sub else (v_raw, x_raw)
    v, x0 = off(P["subtractMean"])

    def power(vv, xx, skew_s):
        y = shift(xx, skew_s / dt, period)
        e = int_product(vv, y, a, b) * dt if vi else int_v_dq(vv, y, a, b)
        return e * f / N

    skew = P["skew_ns"] * 1e-9
    x = shift(x0, skew / dt, period)
    dq = P["dqSmooth_ns"] * 1e-9 / dt if P["dqSmooth_ns"] is not None else base / 400
    dv = P["dvSmooth_ns"] * 1e-9 / dt if P["dvSmooth_ns"] is not None else base / 100
    i = x if vi else periodic_derivative(x, dt, dq, period)
    pairs = list(zip(bounds[:-1], bounds[1:]))
    E = np.array([int_product(v, x, s, e) * dt if vi else int_v_dq(v, x, s, e) for s, e in pairs])
    r = {"frequency_Hz": f, "cycles": N, "V_mean_V": v_mean, "E_cycle_J": E.mean(), "P_avg_W": E.mean() * f}
    p_cycle = E / ((bounds[1:] - bounds[:-1]) * dt) if cyc else E * f
    if N > 1:
        r["P_cycle_std_W"] = p_cycle.std(ddof=1)
    inside = slice(int(np.ceil(a)), int(np.floor(b)) + 1)
    r["V_peak_V"], r["V_pkpk_V"] = np.abs(v[inside]).max(), np.ptp(v[inside])
    r["I_peak_A"] = np.abs(i[inside]).max()
    r["V_rms_V"] = np.sqrt(sum(int_product(v, v, s, e) for s, e in pairs) / (b - a))
    r["I_rms_A"] = np.sqrt(sum(int_product(i, i, s, e) for s, e in pairs) / (b - a))
    r["S_VA"] = r["V_rms_V"] * r["I_rms_A"]
    r["power_factor"] = r["P_avg_W"] / r["S_VA"]
    if cyc:
        z = sum(phasor(x, s, e) * np.conj(phasor(v, s, e)) for s, e in pairs) * (1 if vi else 1j)
        r["phase_deg"] = np.degrees(np.angle(z))

    # Uncertainty budget
    ds, other = P["sigmaSkew_ns"] * 1e-9, off(not P["subtractMean"])
    terms = {
        "skew": abs(power(v, x0, skew + ds) - power(v, x0, skew - ds)) / 2,
        "voltage": abs(r["P_avg_W"]) * P["tolV_pct"] / 100,
        "channel2": abs(r["P_avg_W"]) * P["tolI_pct"] / 100,
        "baseline": abs(power(*other, skew) - r["P_avg_W"]),
    }
    if N > 1:
        terms["repeat"] = r["P_cycle_std_W"] / np.sqrt(N)
    r.update({f"P_sigma_{k}_W": s for k, s in terms.items()})
    r["P_sigma_combined_W"] = np.sqrt(sum(s * s for s in terms.values()))

    # Averaged Q-V loop
    q = x
    if vi:
        q = np.concatenate([[0.0], np.cumsum(0.5 * (x[1:] + x[:-1]) * dt)])
        q = q - at(q, a) - (at(q, b) - at(q, a)) * (np.arange(n) - a) / (b - a)
    M = 500
    grid = [s + (e - s) * np.arange(M) / M for s, e in pairs]
    lv, lq = np.mean([at(v, p) for p in grid], 0), np.mean([at(q, p) for p in grid], 0)
    lq = lq - (lq.max() + lq.min()) / 2
    r["P_averaged_loop_W"] = 0.5 * np.sum(np.roll(lv, 1) * lq - lv * np.roll(lq, 1)) * f

    # Parallelogram edges over the voltage windows used in the application
    c_disp = P["cCell_pF"] * 1e-12 if P["cCell_pF"] is not None else None
    if SETUP["edge_windows_V"]:
        s = -1.0 if lv @ lq < 0 else 1.0
        lo, hi, w = int(np.argmin(lv)), int(np.argmax(lv)), np.abs(np.roll(lv, -1) - np.roll(lv, 1)) / 2
        arc = lambda k0, k1: (k0 + np.arange((k1 - k0) % M + 1)) % M
        line = {}
        for name, (v0, v1) in SETUP["edge_windows_V"].items():
            k = arc(lo, hi) if name.endswith("Rise") else arc(hi, lo)
            k = k[(lv[k] >= v0) & (lv[k] <= v1)]
            usable = len(k) > 2 and np.ptp(lv[k]) > 0  # a window can miss the loop when no discharge is resolved
            line[name] = np.polyfit(lv[k], s * lq[k], 1, w=np.sqrt(w[k])) if usable else np.full(2, np.nan)
        cc = (line["offRise"][0] + line["offFall"][0]) / 2
        cd = (line["onRise"][0] + line["onFall"][0]) / 2
        # Is a parallelogram a better description than a linear lossy load (an ellipse)?
        sq, rising = s * lq, np.isin(np.arange(M), arc(lo, hi))
        edge = {name: np.polyval(p, lv) for name, p in line.items()}
        model = np.where(rising, np.maximum(edge["offRise"], edge["onRise"]), np.minimum(edge["offFall"], edge["onFall"]))
        basis = np.stack([np.ones(M), lv, np.roll(lv, -5) - np.roll(lv, 5)], 1)
        basis /= np.linalg.norm(basis, axis=0)
        linear = sq - basis @ np.linalg.lstsq(basis, sq, rcond=None)[0]
        if cc > 0 and cd / cc > 1.2 and np.sum((sq - model) ** 2) < np.sum(linear ** 2):
            ub = abs(line["onRise"][1] / line["onRise"][0] - line["onFall"][1] / line["onFall"][0]) / 2
            mid = (lv.max() + lv.min()) / 2
            gap = abs(np.polyval(line["offRise"], mid) - np.polyval(line["offFall"], mid))
            r.update(C_cell_F=cc, C_diel_F=cd, C_gas_F=cc * cd / (cd - cc), U_b_V=ub, U_min_V=ub / (1 - cc / cd),
                     Q_trans_C=gap / (1 - cc / cd), Q_pkpk_C=np.ptp(lq))
            if P["cDielTrue_pF"]:  # partial surface discharging
                true = P["cDielTrue_pF"] * 1e-12
                whole = 1 - cc / true
                r.update(partial_alpha=(true - cd) / (true - cc), partial_U_b_V=ub * whole / (1 - cc / cd),
                         partial_C_gas_F=cc / whole, partial_Q_trans_C=gap / whole)
            c_disp = c_disp if c_disp is not None else np.sign(s * line["offRise"][0]) * cc

    # Conduction-current pulses
    dvdt = periodic_derivative(v, dt, dv, period)
    if c_disp is None:
        c_disp = int_product(i, dvdt, a, b) / int_product(dvdt, dvdt, a, b)
    y_all = i - c_disp * dvdt
    y = y_all[inside]
    before = y_all[inside.start - 1] if inside.start > 0 else None
    after = y_all[inside.stop] if inside.stop < n else None
    med = median(y)
    mad = float(np.median(np.abs(thin(y) - med)))
    y = y - med
    thr, sep, k, prev_end, prev_sign, pulses = P["spikeK"] * mad, P["spikeSep_ns"] * 1e-9 / dt - 1e-6, 0, -np.inf, 0, []
    above = np.flatnonzero(np.abs(y) > thr)
    while True:
        j = np.searchsorted(above, k)
        if j == len(above):
            break
        k = above[j]
        sg, end = np.sign(y[k]), k
        while end < len(y) and sg * y[end] > thr:
            end += 1
        peak = k + int(np.argmax(sg * y[k:end]))
        # A pulse that peaks outside the window belongs to the neighbouring cycle.
        if (peak == 0 and before is not None and sg * (before - med) > sg * y[0]) or (
                peak == len(y) - 1 and after is not None and sg * (after - med) > sg * y[-1]):
            k = end
            continue
        floor, lo, hi = max(0.05 * abs(y[peak]), 2 * mad), peak, peak
        while lo > 0 and lo > prev_end + 1 and sg * y[lo - 1] > floor:
            lo -= 1
        while hi < len(y) - 1 and sg * y[hi + 1] > floor and not (hi + 1 >= end and sg * y[hi + 1] > thr):
            hi += 1
        charge = y[lo:hi + 1].sum() * dt
        if pulses and sg == prev_sign and peak - prev_end < sep:
            pulses[-1] = (pulses[-1][0], pulses[-1][1] + charge)
        else:
            pulses.append((sg, charge))
        k, prev_end, prev_sign = max(end, hi + 1), hi, sg
    r.update(C_displacement_F=c_disp, pulse_threshold_A=thr, pulses_total=len(pulses),
             pulses_positive_per_cycle=sum(s > 0 for s, _ in pulses) / N, pulses_negative_per_cycle=sum(s < 0 for s, _ in pulses) / N)
    if pulses:
        r["pulse_mean_abs_charge_C"] = np.mean([abs(c) for _, c in pulses])
    return r


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else SETUP["file"]
    if not os.path.exists(path):
        sys.exit(f"Data file not found: {path}\nUsage: python {os.path.basename(sys.argv[0])} path/to/data.csv")
    result = analyse(path)
    # Quantities that can cancel to nearly zero are compared on 1e-5 of their natural scale
    # when they fall below it, because their own relative error is then only rounding noise.
    floor = {k: 1e-5 * result["S_VA"] for k in EXPECTED if k.endswith("_W")}
    # The threshold is what is left after two nearly equal currents cancel. Below a thousandth of
    # the peak current it is rounding noise.
    floor["pulse_threshold_A"] = 1e-3 * result["I_peak_A"]
    floor.update(E_cycle_J=1e-5 * result["S_VA"] / result["frequency_Hz"], power_factor=1e-5, V_mean_V=1e-5 * result["V_rms_V"])
    print(f"{'quantity':<28}{'numpy':>16}{'PlasmaScope':>16}{'rel. diff.':>12}")
    worst = 0.0
    for key, want in EXPECTED.items():
        got = result.get(key, float("nan"))
        diff = abs(got - want) / max(abs(want), floor.get(key, 1e-300))
        worst = max(worst, diff if diff == diff else float("inf"))
        print(f"{key:<28}{got:>16.8g}{want:>16.8g}{diff:>12.1e}")
    print(f"\nLargest relative difference: {worst:.1e}")
    sys.exit(0 if worst < 1e-3 else 1)
