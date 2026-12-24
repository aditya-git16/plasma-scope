# PlasmaScope

A browser workbench for the electrical diagnostics of low-temperature plasmas: AC dielectric barrier discharges, plasma jets, catalysis reactors and pulsed discharges. Drop in an oscilloscope CSV with voltage and either current or monitor-capacitor voltage. PlasmaScope returns discharge power, the Lissajous (Q–V) analysis, a microdischarge inspection, and an audit of how channel timing skew and probe tolerances limit the result.

Everything runs in the browser. There is no server and no upload.

**[Open the app](https://aditya-git16.github.io/plasma-scope/)** · **[Interactive guide](https://aditya-git16.github.io/plasma-scope/docs/)** · [Guide on GitHub](docs/README.md)

<img src="docs/images/window.webp" alt="PlasmaScope with parameters on the left, waveforms in the centre and results on the right" width="100%">

## Run

```sh
npm install
npm run dev      # development server
npm test         # numerical, parser and export tests
npm run build    # type check and static build in dist/
npm run smoke    # drives the build in an installed Chrome
npm run docs     # retakes the pictures and rewrites the guide
```

Every push to `main` is tested, built and published on GitHub Pages by `.github/workflows/pages.yml`. `dist/` uses relative paths, so it can be served from any static host or GitHub Pages subfolder.

## The guide

The guide has one source, `docs/content.ts`, and two forms:

- [`docs/README.md`](docs/README.md) reads directly on GitHub.
- An [interactive page](https://aditya-git16.github.io/plasma-scope/docs/) is built with the app and served beside it at `docs/`. Hover any part of a picture to see what it does, search for a control, or switch a picture to the live app.

After changing the interface, run `npm run docs`. It photographs the running app, finds each explained control on screen, and fails if a control is missing or has no explanation. `npm test` fails if the Markdown no longer matches its source.

## What it does

Parameters are on the left, charts in the centre and results with data checks on the right.

| View | Contents |
| --- | --- |
| Waveforms | V, I and P, per-cycle statistics, harmonics |
| Lissajous | Averaged loop, four edge fits with draggable windows, Ccell, ζdiel, Cgas, Ub, Umin, transferred charge |
| Skew and uncertainty | Live skew slider, P(Δt) curve, uncertainty budget |
| Microdischarges | Displacement and conduction current, pulse statistics, phase-resolved map |
| Compare runs | 2 to 25 files with one probe setup |

It reads Tektronix, Rigol, Keysight, PicoScope and generic CSV/TSV files. If the oscilloscope saved each channel separately, select or drop the files together and they are joined on their time stamps. It exports charts (SVG, PNG), tables (CSV), the full settings (JSON, which can be loaded again) and a numpy script that repeats the analysis from the raw file and compares every number.

## Method

The in-app **Theory** page gives the equations. Conventions worth knowing:

- **Skew sign.** Δt is the delay of channel 2 that is removed: `I_corr(t) = I(t + Δt)`. For a sine pair, `P = S cos(φ + 2πfΔt)`, with φ positive when current leads.
- **Whole cycles.** Integrals run between interpolated zero crossings of the low-passed voltage.
- **ζdiel** is the measured plasma-on slope. It equals the true dielectric capacitance only if the plasma covers the whole electrode. Supply the true value to correct Ub, Cgas and Qtrans for partial coverage.
- **Umin and Qtrans** follow from the series equivalent circuit with a constant gap voltage: `Umin = Ub / (1 − Ccell/Cdiel)` and `E = 2 Ub Qtrans`. The reference paper gives the circuit but not these two forms, so they are derived here and tested against the exact parallelogram.
- **Uncertainty.** Tolerances are taken as one standard uncertainty and combined in quadrature. Repeatability enters as the standard error s/√N.
- **DC offsets** are always reported and never removed unless the switch is on. The one exception is V–I mode charge, where linear drift is removed so the loop closes.

## Verification

| Check | Result |
| --- | --- |
| Sine pair, 100 VA at 89° | 1.74524 W within 1e-4; ±100 ns skew within 1e-3 of the exact cosine |
| Exact parallelogram, 15 pF / 60 pF / 3 kV / 8 kV | Loop area within 1e-3; Ccell, Cdiel, Cgas, Ub within 1 % |
| 25 random reactors from a separate circuit model | Without noise, power and all six circuit values within 1e-4. With 0.5 % noise, power within 0.5 % and circuit values within 3 % |
| Partly discharging electrode, two areas in parallel | α, Ub, Cgas, Umin and Qtrans within 1e-3 of the model |
| Harmonic series with known power, random skew | Within 1e-5 of the apparent power |
| Uncertainty budget, 300 trials with random probe errors | About 68 % of true values within 1 σ and 95 % within 2 σ |
| Simulated discharges read through the real importer | Ccell, Cdiel and Ub within 5 % of the simulated circuit |
| Exported numpy script against the application | All values within 1e-5 over 12 cases, and within 1e-4 for 4 records shorter than two periods |
| Diagnostic checks | Clipped, offset, inverted, high-phase and truncated signals flagged; clean and coarsely quantised signals pass |
| Speed | 65,625 samples analysed in under 100 ms; the skew slider keeps the display rate on 500,000 rows |

The numpy script shares its method with the application, so agreement shows the code is right, not that the model fits a given reactor.

**Measured records.** These were run by hand on 25 December 2026. They are not bundled, because the first has no stated licence.

| Record | Outcome |
| --- | --- |
| Surface discharge, Tektronix TDS2022B, 2 cycles, [Graves Lab](https://github.com/brandoncurtis/sagemath) | Loop area over each cycle equals a separate numpy integral to 12 digits. The two cycles differ by 22 %, so the power carries ±11.5 %. The source gives no capacitor value and no power, so watts could not be compared |
| Pulsed discharge, 130,432 samples, [Zenodo 14752222](https://zenodo.org/records/14752222) | Repetition period matches the pulse edges to 1 sample; mean power agrees with a separate average within 1.1 % of its value. The file states no time step or units |
| 16 oscilloscope exports from public repositories: 5 Tektronix, 5 Keysight, 4 Rigol, 2 PicoScope | All read. Nine hold one channel, so each needs its partner file |

## Limits

- **No absolute power has been compared with a published or calorimetric value.** The measured records above check the arithmetic, not the probes or the model.
- A file rarely states Cm, the probe factor or the probe attenuation. PlasmaScope starts from a guess, lists every guess above the charts until it is changed or confirmed, and writes the open ones into the exports.
- The starting tolerances (10 ns, 3 %, 1 %) are placeholders. The ± on the power means nothing until they are replaced with values for your probes.
- Only the power has an uncertainty. The capacitances and voltages of the circuit do not.
- The voltage probe usually reads the reactor plus Cm. Power is unaffected. Each fitted capacitance C is low by the fraction C/Cm, for example 4 % for 400 pF on 10 nF. Stray capacitance across the reactor biases Cgas, Umin and Qtrans. Neither is corrected.
- If the plasma covers only part of the electrode and the true Cdiel is not entered, Cgas and Qtrans read high and Ub reads low.
- The parallelogram model assumes a constant burning voltage. Strongly rounded or asymmetric loops need manual edge windows, and the values are then averages.
- A loop that an ellipse describes better than a parallelogram is reported as having no resolved discharge. A weak discharge near ignition can fall in this group.
- In Q–V mode the current is a smoothed derivative. Pulse peaks, Irms, S and P/S are underestimated when the discharge is filamentary. Power and phase are not affected.
- The second power estimate, from the third channel, is not corrected for skew.
- Pulsed records without regular zero crossings are cut at a constant period. Check that period.
- The uncertainty budget leaves out probe bandwidth, frequency-dependent gain and parasitic capacitance.
- The clipping check compares flat tops with those of a sine, so slight clipping of a coarse 8-bit record can go unnoticed.

## Source map

Start at `src/core/analysis.ts` (`prepare`, then `evaluate`). The physics in `src/core/` has no browser dependencies. `src/parsers/` holds one file per format, `src/workers/engine.ts` runs both off the main thread, `src/export/svg.ts` draws every X–Y chart on screen and in exports, `src/components/` is the interface, and `docs/` is the guide.

## References

- A. V. Pipa and R. Brandenburg, *Atoms* **7**, 14 (2019), [doi:10.3390/atoms7010014](https://doi.org/10.3390/atoms7010014). Equivalent circuit, Eqs. 7–9 and 19; partial discharging, Eqs. 28–29.
- F. J. J. Peeters and M. C. M. van de Sanden, *Plasma Sources Sci. Technol.* **24**, 015016 (2015), [doi:10.1088/0963-0252/24/1/015016](https://doi.org/10.1088/0963-0252/24/1/015016). Origin of the partial-discharging treatment; only the abstract was consulted.

## Credits

Specified by Aditya Anand. Code, tests and text written with Claude (Anthropic). MIT licence.
