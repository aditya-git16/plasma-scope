<!-- Made from docs/content.ts by `npm run docs`. Edit that file, not this one. -->

# PlasmaScope guide

Every button, setting and number in PlasmaScope, and what to do with it.

> **[Open the interactive guide](https://aditya-git16.github.io/plasma-scope/docs/)** to hover any part of a picture and see what it does, or to switch a picture to the live app. **[Open the app](https://aditya-git16.github.io/plasma-scope/)** to start measuring.

![Dragging the timing skew changes the power of a nearly capacitive load](images/skew-demo.webp)

## Contents

1. [What PlasmaScope does](#what-plasmascope-does)
2. [First five minutes](#first-five-minutes)
3. [The window](#the-window)
4. [Moving around a chart](#moving-around-a-chart)
5. [Open your data](#open-your-data)
6. [Channels and probes](#channels-and-probes)
7. [Parameters](#parameters)
8. [Waveforms](#waveforms)
9. [Data checks](#data-checks)
10. [Lissajous](#lissajous)
11. [Skew and uncertainty](#skew-and-uncertainty)
12. [Microdischarges](#microdischarges)
13. [Compare runs](#compare-runs)
14. [Export](#export)
15. [Messages and what to do](#messages-and-what-to-do)
16. [Symbols](#symbols)
17. [What it cannot tell you](#what-it-cannot-tell-you)

## What PlasmaScope does

You drive a plasma reactor with high voltage and record two signals on an oscilloscope: the applied voltage, and either the current or the voltage across a monitor capacitor. PlasmaScope reads that file and tells you how much power the discharge takes, what the reactor looks like as an electrical circuit, how its microdischarges are distributed, and how far you can trust those numbers.

It is made for dielectric barrier discharges (DBDs), plasma jets, plasma catalysis reactors and pulsed discharges.

It runs entirely in your browser. There is no account and no server, and your files never leave your computer.

### What you need

| You recorded | Choose | You get |
| --- | --- | --- |
| Voltage and current (current probe or shunt resistor) | Current, V–I | Power, phase, microdischarges. Also the loop, from the integrated current |
| Voltage and monitor-capacitor voltage | Charge, Q–V | Power that is less sensitive to fast current pulses, and the reactor capacitances |
| All three | Either | Both powers, side by side, as a cross-check |

Record at least three full periods, use most of the vertical range without clipping, and write down the probe attenuation, the current-probe factor and the monitor capacitance. The file usually does not contain them.

## First five minutes

This walk uses a simulated record that comes with the app, so you know the right answer in advance.

1. Open the app. It starts with a simulated barrier discharge. The large number at the top right is the discharge power.
2. Click the record name in the top bar and choose **Nearly capacitive load, V–I**. This load was built to take exactly 1.745 W.
3. Open **Skew and uncertainty**. The curve shows the power you would report for every possible timing error between the two probes.
4. Drag the **Timing skew** slider to 100 ns. The power falls to 0.49 W. Nothing about the plasma changed: a tenth of a microsecond of cable delay did this.
5. Set the slider back to 0. Look at the uncertainty budget on the right: timing is by far the largest term.
6. Choose **Barrier discharge, Q–V** and open **Lissajous** to see the charge–voltage loop and the circuit values read from it.

## The window

Settings are on the left, charts in the middle, numbers on the right. Every change takes effect at once. There is no Calculate button.

**The whole window**

<img src="images/window-numbered.webp" alt="The PlasmaScope window with parameters on the left, three waveform charts in the centre and results on the right. Numbers match the table below." width="100%">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Record menu** | Shows the open record. Click it to open your own files or one of the simulated records. **Simulated** or **File** in front of the name tells you which kind is open. |
| 2 | **Theory** | Every equation the app evaluates, with its assumptions and references. Press Escape to come back. |
| 3 | **Guide** | Opens this guide. |
| 4 | **Export** | Saves charts, numbers, settings and a Python script that repeats the analysis. See [Export](#export). |
| 5 | **Defaults** | Puts skew, tolerances, averaging, fit windows and pulse settings back to their starting values. It keeps your channels, probe factors, power mode, window and frequency. |
| 6 | **Hide** | Folds the left panel into a narrow strip so the charts get more room. Click the strip to bring it back. |
| 7 | **Parameters** | The settings. The panel changes with the view: tolerances appear in Skew and uncertainty, pulse settings in Microdischarges. See [Parameters](#parameters). |
| 8 | **Views** | Five ways to look at the same record. The settings and the power stay the same when you switch. |
| 9 | **Charts** | Zoomable charts of the current view. See [Moving around a chart](#moving-around-a-chart). |
| 10 | **Show** | Jumps to the first cycle, the first four cycles or the full record. It changes only what you see, never the result. |
| 11 | **Harmonics** | Opens a chart of the harmonics below the waveforms. Only in Waveforms. |
| 12 | **Record size** | Whole cycles used in the result, samples in the file and sampling rate. |
| 13 | **Review count** | How many data checks need your attention. "Checks passed" means none of the six found a problem. |
| 14 | **Discharge power** | The main result: average power and its standard uncertainty. The ± is only as good as the tolerances you enter. |
| 15 | **Data checks** | Six automatic tests of the recording. Click one to read what it found. See [Data checks](#data-checks). |

## Moving around a chart

| Action | Waveform charts | All other charts |
| --- | --- | --- |
| Scroll | Zoom in time at the cursor | Zoom both axes at the cursor |
| Drag | Select a time range to zoom into | Move the chart |
| Shift and drag, or scroll sideways | Move along the record | – |
| Double-click | Back to the full record | Undo the zoom, like **Reset zoom** |
| Hover | Read all stacked charts at the same time | Read the nearest point |

White circles are handles. Drag one, or select it with Tab and use the arrow keys.

Grey areas at the ends of a waveform are parts of incomplete cycles. They are not used in the result. Thin vertical lines mark where each cycle starts.

## Open your data

Drop a CSV file anywhere on the window, or click **Drop CSV files, or browse**. The format is recognised from the content.

- **Formats:** Tektronix, Rigol, Keysight and PicoScope exports, and any comma-, semicolon- or tab-separated table of numbers. Decimal commas work.
- **One file per channel:** many oscilloscopes save each channel separately. Select or drop those files together. They are joined on their time stamps.
- **Several runs:** to compare complete records, use [Compare runs](#compare-runs) instead.

**The record menu**

<img src="images/open-numbered.webp" alt="The open record menu with a button to open CSV files and three simulated records. Numbers match the table below." width="468">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Open CSV files** | Choose one file, or several files that each hold one channel of the same record. |
| 2 | **Barrier discharge, Q–V** | Simulated DBD with a 100 nF monitor capacitor. The true circuit values are printed, so you can see how well the fit finds them. |
| 3 | **Nearly capacitive load, V–I** | Simulated sine pair at a phase of 89°. The hardest case for V–I power, because a small timing error changes the result a lot. |
| 4 | **Filamentary discharge, V–I** | Simulated current with nanosecond pulses. Use it to learn the Microdischarges view. |

### The orange list above the charts

A file rarely says which capacitor or probe you used. PlasmaScope then starts from a guess and lists every guess here. **Check this list first:** a wrong monitor capacitance or probe factor scales the power directly.

**Values the file does not state**

<img src="images/assumed-numbered.webp" alt="An orange notice listing the assumed probe factor, monitor capacitance and tolerances. Numbers match the table below." width="100%">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **List of guesses** | An entry disappears as soon as you set the real value on the left. Entries still open are also written into the exported settings and results. |
| 2 | **These are correct** | Click only if every listed value really matches your setup. It clears the list without changing anything. |

## Channels and probes

This fold tells PlasmaScope which column is which signal and how to turn the recorded numbers into volts, amperes and coulombs. It opens by itself for your own files. The columns are guessed from their names and units, so check them once per setup.

If the next file has the same columns, your entries are kept. A file with different columns starts fresh.

**Channels and probes**

<img src="images/channels-numbered.webp" alt="The channel settings for time, applied voltage, current and monitor capacitor. Numbers match the table below." width="275">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Time: column** | The time axis. Choose **Fixed interval** if the file has none. |
| 2 | **Time: unit** | Unit of the time column. With a fixed interval, this becomes the time between samples in ns. |
| 3 | **Voltage: column** | The high voltage across the reactor. |
| 4 | **Voltage: unit** | Unit of the recorded numbers. |
| 5 | **Voltage: attenuation** | Multiplies the recorded voltage. Use 1 if the oscilloscope already applied the probe factor, and 1000 for a 1000:1 probe it did not know about. |
| 6 | **Voltage: invert** | Flips the sign, for a probe connected the wrong way round. |
| 7 | **Current: column** | The current signal, or **Not recorded**. |
| 8 | **Current: unit** | If the file is already in amperes, choose A or mA and no probe factor is needed. If it is in volts, choose V or mV and set the sensor. |
| 9 | **Current: sensor** | **Current probe** converts with a factor in A/V. **Shunt resistor** converts with $`I=V/R_s`$. |
| 10 | **Current: probe factor** | Amperes per recorded volt. A monitor labelled 0.1 V/A needs 10. For a shunt, enter its resistance in ohms instead. |
| 11 | **Current: invert** | Flips the current. Use it if the Polarity check fails and timing is not the cause. |
| 12 | **Monitor: column** | The voltage across the monitor capacitor, or **Not recorded**. The capacitance itself is set under Measurement. |
| 13 | **Monitor: unit** | Unit of the recorded numbers. |
| 14 | **Monitor: attenuation** | Probe factor of this channel. 1 if the oscilloscope already applied it. |
| 15 | **Monitor: invert** | Flips the charge signal. |

## Parameters

These settings appear in most views. Settings that belong to one view are explained with that view. Grey text inside an empty box is the automatic value. Clear a box to return to it.

**The left panel, with Advanced and Source file open**

<img src="images/parameters-numbered.webp" alt="The parameters panel with measurement, averaging, advanced and source file settings. Numbers match the table below." width="275">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Drop CSV files, or browse** | Opens the file dialog. You can also drop files on it, or anywhere else on the window. |
| 2 | **Power from** | Which second signal gives the power. **Current, V–I** integrates $`V\cdot I`$. **Charge, Q–V** takes the area of the charge–voltage loop. An option is grey if that channel is not assigned. |
| 3 | **Capacitance $`C_m`$** | Your monitor capacitor. The charge is $`Q=C_m V_m`$, so a 5 % error here is a 5 % error in the power. Shown only if a monitor channel is assigned. |
| 4 | **Timing skew $`\Delta t`$** | How much later the second channel arrives than the voltage. That delay is removed. If the current reaches the screen 12 ns late, enter 12. Type a value or drag the slider. |
| 5 | **First and last cycle** | Average only this range of cycles, for example to skip ignition. Empty uses all whole cycles. |
| 6 | **Subtract mean** | Removes the constant offset from both signals before integrating. Off by default, because an offset can be real. The difference it makes is always part of the uncertainty. |
| 7 | **Channels and probes** | Columns, units and probe factors. See [Channels and probes](#channels-and-probes). |
| 8 | **Advanced** | Opens the less common settings below. Most records need none of them. |
| 9 | **Window** | **Whole cycles** suits any repeating signal. **Full record** treats the whole file as one event. Use it for a single pulse. |
| 10 | **Frequency hint** | Empty finds the frequency automatically. Enter a value if the automatic one is wrong. With Full record this becomes the repetition rate, which turns energy per pulse into power. |
| 11 | **Skew range** | End points of the skew slider and of the power curve. |
| 12 | **Smooth $`dV/dt`$** | Averaging width before the voltage is differentiated for the displacement current. Raise it if that line is noisy. |
| 13 | **Smooth $`dQ/dt`$** | The same for the current derived from the charge. Q–V only. It does not affect the power. |
| 14 | **Source file** | First lines of the file as recorded, to compare with what was understood. For your own files a **Format** menu above it lets you override the detected format. |

## Waveforms

Start here. Look for clipped tops, noise and missing cycles before you trust any number.

**Waveforms with the harmonics open**

<img src="images/waveforms-numbered.webp" alt="Voltage, current and instantaneous power against time, with a harmonics bar chart below. Numbers match the table below." width="100%">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Applied voltage** | $`V(t)`$ after probe factors, in kV. The value under the cursor appears beside the title. |
| 2 | **Current** | $`I(t)`$ after skew correction. In Q–V mode it is the slope of the charge, $`dQ/dt`$, and fast pulses look smaller than they are. |
| 3 | **Instantaneous power** | $`P(t)=V(t)\,I(t)`$. It swings below zero because the reactor stores energy and gives it back. The dashed line is the average, which is the discharge power. |
| 4 | **Harmonics** | Strength of each multiple of the drive frequency, in percent of the fundamental, on a logarithmic scale. A clean sine shows only the first bar. Discharges add current harmonics. |

**Results beside the waveforms**

<img src="images/results-numbered.webp" alt="The results panel with power, voltage, current, data checks and cycle statistics. Numbers match the table below." width="315">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Discharge power $`P`$** | Energy per cycle times frequency, averaged over the whole cycles, with its standard uncertainty. |
| 2 | **Energy per cycle $`E`$** | Energy the discharge takes in one period. |
| 3 | **Apparent power $`S`$** | $`V_\mathrm{rms}\,I_\mathrm{rms}`$: what the supply must be rated for. Usually much larger than $`P`$. |
| 4 | **Phase $`\varphi`$** | How far the current leads the voltage at the drive frequency. 90° is a pure capacitor that takes no power. |
| 5 | **Phase factor $`\cos\varphi`$** | Equals the power factor only for pure sine waves. |
| 6 | **Power factor $`P/S`$** | Share of the apparent power that is really used. Current pulses push it below $`\cos\varphi`$. |
| 7 | **Second power** | Shown when the file holds both current and monitor voltage: the power from the other signal. The two should agree. This one is not corrected for skew. |
| 8 | **Applied voltage** | Frequency and period, then peak, peak-to-peak, root-mean-square and mean voltage over the cycles used. |
| 9 | **Current** | Peak, root-mean-square and mean current. The mean of a barrier discharge should be close to zero, so a large value points to an offset. |
| 10 | **Data checks** | Tests that need attention come first. Click a line to read the finding. See [Data checks](#data-checks). |
| 11 | **Cycle statistics** | Mean and standard deviation from cycle to cycle. A large spread means the discharge or the trigger is unstable. |

## Data checks

Six tests run on every record. A coloured line marks one to review. They do not block anything, because sometimes you know better.

| Check | Asks | Raised when | What to do |
| --- | --- | --- | --- |
| ADC clipping | Was the signal cut off at the top or bottom? | The extreme value is held longer than a clean sine would hold it, or the file marks over-range samples | Record again with a larger vertical range. The numbers cannot be repaired |
| Capacitive phase | Is the load so capacitive that timing dominates? | $`\|\varphi\|`$ is above 85° | Measure the delay between your probes and enter it as timing skew |
| Polarity | Does the discharge take energy? | The energy per cycle is negative | Near 90° check the skew first. Otherwise invert the current or the monitor channel |
| Integer cycles | Would incomplete cycles have changed the answer? | Using the whole record would change the power by more than 2 % | Nothing. Only whole cycles are used. It warns you about averages made elsewhere |
| DC offset | Is a signal shifted? | A mean is above 2 % of the rms value | Zero the probe. Compare the power with **Subtract mean** on and off |
| Lissajous capacitances | Can the circuit values be trusted? | An edge fit has $`R^2`$ below 0.98, no parallelogram is found, or the slopes are not physical | Move the fit windows onto straight parts of the loop, or do not quote circuit values |

## Lissajous

Plotting charge against voltage gives a closed loop. Its area is the energy per cycle. For a barrier discharge the loop is close to a parallelogram, and its slopes are capacitances.

The flatter edges belong to the time when the plasma is off, and the steeper edges to the time when it is on.

**The loop and its fit**

<img src="images/lissajous-numbered.webp" alt="A parallelogram-shaped charge–voltage loop with eight drag handles, and the fit settings on the left. Numbers match the table below." width="100%">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Loop** | Thin grey lines are single cycles, the dark line is their mean and the dashed green line is the fitted parallelogram. If green and dark lie on top of each other, the circuit model fits. |
| 2 | **Fit handles** | Each edge has two white circles that mark the part used for its straight-line fit. Drag them off curved corners. The results follow while you drag. |
| 3 | **Known value $`C_\mathrm{diel}`$** | Capacitance of the dielectric barrier, if you know it from geometry or an LCR meter. It allows a correction for plasma that covers only part of the electrode. Leave empty otherwise. |
| 4 | **Edge windows** | The same fit ranges as numbers, in kV. Use them to apply identical windows to several records. |
| 5 | **Fit automatically** | Discards your windows and finds straight sections again. Grey while the automatic fit is active. |

**Results beside the loop**

<img src="images/circuit-numbered.webp" alt="Equivalent circuit values, partial discharging, fitted edges and power comparison. Numbers match the table below." width="315">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Cell $`C_\mathrm{cell}`$** | Capacitance of the whole reactor with the plasma off: gap and dielectric in series. |
| 2 | **Dielectric, effective $`\zeta_\mathrm{diel}`$** | Slope with the plasma on. It equals the dielectric capacitance only if the plasma covers the whole electrode. |
| 3 | **Gas gap $`C_\mathrm{gas}`$** | Capacitance of the gas gap, worked out from the two slopes. |
| 4 | **Burning voltage $`U_b`$** | Voltage across the gas while the plasma is on. |
| 5 | **Minimum voltage $`U_\mathrm{min}`$** | Smallest applied voltage amplitude that keeps the discharge going. |
| 6 | **Transferred charge $`Q_\mathrm{tr}`$** | Charge that crosses the gas in each half-cycle. |
| 7 | **Total charge $`\Delta Q`$** | Full height of the loop, including the charge that only flows in and out of the capacitances. |
| 8 | **Partial surface discharging** | Appears when you enter a known $`C_\mathrm{diel}`$. $`\alpha`$ is the share of the electrode without plasma and $`\beta`$ the share with plasma. The burning voltage, gap capacitance and transferred charge below them are corrected. Quote these instead of the ones above. |
| 9 | **Fitted edges** | Slope and straightness of each edge. $`R^2`$ close to 1 is good. Below 0.98 the line turns orange. Rising and falling edges should give similar slopes. |
| 10 | **Power comparison** | The same power three ways: cycle by cycle, from the averaged loop, and from the fitted parallelogram. If the last one differs, the circuit model is a poor match. |

Dashes instead of numbers mean the loop is not a discharge parallelogram. The app withholds the values rather than showing meaningless ones.

## Skew and uncertainty

Two probes with different cables never arrive at exactly the same time. For a capacitive load, nanoseconds of delay can change the power by a large fraction. This view shows how much is at stake for your record.

### Finding your real skew

1. Connect both probes to the same fast signal, such as a pulse generator or a resistor in place of the reactor.
2. Measure how much later the second channel rises than the voltage channel.
3. Enter that time as **Timing skew**, and how well you know it as the **Timing** tolerance.

Do not move the slider until the power looks right. That only hides the error.

**Power against skew**

<img src="images/skew-numbered.webp" alt="A curve of power against timing skew, the live loop, instantaneous power, and tolerance settings. Numbers match the table below." width="100%">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Power curve** | The power you would get for each skew, computed from your waveforms. A steep line means the result depends strongly on timing. The green dot marks zero skew. Where the power crosses zero, an orange line appears. |
| 2 | **Skew handle** | The skew now applied. Drag it along the curve, or use the slider on the left. |
| 3 | **Live loop** | The charge–voltage loop at this skew. Watch it open and close as you move the slider. |
| 4 | **Power in time** | Instantaneous power at this skew. |
| 5 | **Timing skew** | The delay to remove from the second channel. |
| 6 | **Timing $`\sigma_{\Delta t}`$** | How well you know the skew. 10 ns to start with. Replace it with your own value. |
| 7 | **Voltage probe $`\delta_V`$** | Accuracy of the high-voltage probe, from its datasheet or calibration. 3 % to start with. |
| 8 | **Current probe $`\delta_I`$** | Accuracy of the current probe. In Q–V mode this is the monitor capacitor and its probe together. 1 % to start with. |

All three tolerances mean one standard deviation. If a datasheet gives a limit instead, divide it by $`\sqrt3`$.

**Sensitivity and uncertainty budget**

<img src="images/budget-numbered.webp" alt="The sensitivity to skew and a table of uncertainty sources with their shares. Numbers match the table below." width="315">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Slope, per 10 ns** | Change in power for each 10 ns of timing error, in watts. |
| 2 | **Relative, per 10 ns** | The same in percent of the power. Above a few percent, measure your skew before you publish. |
| 3 | **At zero skew $`P(0)`$** | The power you would report without any correction. |
| 4 | **Zero crossing $`\Delta t_0`$** | The nearest skew at which the power would vanish. If it is only a few tens of ns away, the measurement is fragile. |
| 5 | **Repeatability** | Random spread from cycle to cycle. The only term that gets smaller with more cycles. |
| 6 | **Timing skew** | Effect of your timing tolerance on the power. |
| 7 | **Voltage probe** | Effect of the voltage-probe tolerance. |
| 8 | **Current probe** | Effect of the current-probe tolerance. In Q–V mode, of the capacitor and its probe. |
| 9 | **DC baseline** | How much the power changes if the mean is subtracted or not. |
| 10 | **Combined $`\sigma_P`$** | All terms added in quadrature. This is the ± beside the power. The **Share** column shows which term to improve first. |

## Microdischarges

A filamentary discharge is made of many short current pulses. This view removes the current that only charges the reactor and finds the pulses that remain. Use a V–I record with a fast probe. In Q–V mode the pulses are flattened.

**Pulses in time, phase and size**

<img src="images/pulses-numbered.webp" alt="Current with displacement current, conduction current with marked pulses, a phase map and a histogram. Numbers match the table below." width="100%">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Current** | The measured current in red, and the displacement current $`C_\mathrm{cell}\,dV/dt`$ dashed. Between pulses the two should lie on each other. |
| 2 | **Conduction current** | The difference between the two. Small triangles mark detected pulses. Dashed lines are the detection threshold. |
| 3 | **Pulse phase** | When in the voltage cycle each pulse occurs and how strong it is. 0° is the rising zero crossing of the voltage, drawn as a grey sine. |
| 4 | **Pulse peaks** | How many pulses have each peak height, separately for positive and negative current. |
| 5 | **Threshold $`k`$** | How far above the noise a pulse must rise, in units of the median absolute deviation (MAD). Raise it if noise is counted, lower it if clear pulses are missed. |
| 6 | **Separation $`\tau`$** | Two pulses of the same sign closer than this count as one. |
| 7 | **Capacitance $`C_\mathrm{cell}`$** | Used for the displacement current. Empty takes the value from the loop. Enter one if the dashed line does not follow the current between pulses. |

**Pulse statistics**

<img src="images/pulse-results-numbered.webp" alt="A table of pulse counts, peaks and charges for positive and negative polarity. Numbers match the table below." width="315">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Per cycle $`n`$** | Average number of pulses in one period. |
| 2 | **Mean peak $`I_p`$** | Average height above the background. |
| 3 | **Mean charge $`q`$** | Average charge of one pulse in the external circuit. The charge that crosses the gas is larger. |
| 4 | **Charge per cycle $`Q`$** | All pulses of one polarity added up over a period. |
| 5 | **Detection** | The threshold and noise in mA, and the capacitance used, with a note on where it came from. |

## Compare runs

Analyse 2 to 25 files with one probe setup, for example a voltage scan. First open one of the files and set its channels, probes, skew and tolerances. Every other file is then read the same way, so all files need the same columns.

**A simulated voltage series**

<img src="images/compare-numbered.webp" alt="A table of six runs with a chart of their loops and a chart of power against voltage. Numbers match the table below." width="100%">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Add files** | Drop your files on this box. Dropping them elsewhere on the window opens a single record instead. |
| 2 | **Simulated voltage series** | Loads six simulated runs from 4.5 to 8.25 kV to try the view. |
| 3 | **Save table** | Saves all rows as a CSV file, with the reasons for each flag. |
| 4 | **Clear** | Removes the runs from this view. Your files are not touched. |
| 5 | **Table of runs** | One row per file: voltage, frequency, power with uncertainty, energy per cycle and circuit values. A file that cannot be read shows the reason in its row. |
| 6 | **To review** | How many data checks were raised, and which. Hover to read why. |
| 7 | **Averaged loops** | All loops together, from light at the lowest voltage to dark at the highest. |
| 8 | **Power against voltage** | Power of each run with its uncertainty. |

## Export

**The Export menu**

<img src="images/export-numbered.webp" alt="The export menu with chart formats, results, Python script, settings and restore. Numbers match the table below." width="350">

|  | Item | What it is and does |
| --- | --- | --- |
| 1 | **Charts** | Every chart now on screen, with its current zoom. **SVG** stays sharp at any size and can be edited. **PNG** is a large image for slides. |
| 2 | **Results, CSV** | All numbers in SI units, the data checks and one line per cycle. In Compare runs this is the table of runs. |
| 3 | **Python script** | A script that repeats the whole analysis from your raw file with only numpy, and compares each number with the app. Keep it with your data, or give it to a reviewer. |
| 4 | **Settings, JSON** | Every setting, the results and the guesses still unconfirmed. Load it again later to continue. |
| 5 | **Simulated record, CSV** | The data behind a simulated record. If you opened one file per channel, this saves the joined record instead, which the Python script needs. |
| 6 | **Apply saved settings to this record** | Loads a settings file onto the open record. The record must have the same columns. |

### Running the Python script

1. Export the script and put it in the same folder as your data file.
2. Install numpy 2 or newer if needed: `pip install numpy`.
3. Run `python3 yourfile_reproduce.py yourfile.csv`. The last line gives the largest difference from the app.

## Messages and what to do

| Message | Meaning | What to do |
| --- | --- | --- |
| This file holds one channel | The oscilloscope saved each channel in its own file | Select or drop both files together |
| … holds 2 channels. Only files with one channel each can be joined | You dropped several complete records | Use [Compare runs](#compare-runs) |
| The files do not cover the same time span | The files are not from the same trigger | Check that you picked matching files |
| Zero crossings are irregular | Normal for pulsed signals. Cycles were cut at a constant period | Check the period in the message. If it is wrong, enter a frequency hint |
| The record is too short to time whole periods | Fewer than two or three periods were recorded | Record more periods. For a single pulse choose the Full record window |
| The record contains less than one period | No whole cycle to average | Choose the Full record window, or record longer |
| The time column does not increase | The wrong column is used as time | Choose another column, or a fixed interval |
| The recipe refers to columns that the open file does not have | The settings file belongs to another file layout | Open a record with the same columns first |

## Symbols

| Symbol | Meaning | Unit |
| --- | --- | --- |
| $`V`$, $`I`$, $`Q`$ | Applied voltage, current, charge | kV, mA, nC |
| $`V_m`$, $`C_m`$ | Voltage across the monitor capacitor, and its capacitance | V, nF |
| $`P`$, $`E`$, $`S`$ | Discharge power, energy per cycle, apparent power | W, mJ, VA |
| $`f`$, $`T`$ | Frequency, period | kHz, µs |
| $`\varphi`$ | Phase of the current ahead of the voltage | ° |
| $`\Delta t`$ | Delay of the second channel | ns |
| $`C_\mathrm{cell}`$, $`C_\mathrm{diel}`$, $`C_\mathrm{gas}`$ | Capacitance of the whole cell, the dielectric and the gas gap | pF |
| $`\zeta_\mathrm{diel}`$ | Measured plasma-on slope, an effective dielectric capacitance | pF |
| $`U_b`$, $`U_\mathrm{min}`$ | Burning voltage, minimum voltage amplitude | kV |
| $`\alpha`$, $`\beta`$ | Share of the electrode without and with plasma | – |
| $`\sigma_P`$ | Standard uncertainty of the power | W |

The **Theory** page in the app derives how each one is computed.

## What it cannot tell you

- No absolute power from this app has yet been compared with a published or calorimetric value. The calculations are tested; your probes and the circuit model are not.
- Only the power has an uncertainty. The capacitances and voltages do not.
- Probe bandwidth, frequency-dependent gain and stray capacitance are not corrected.
- If your voltage probe also spans the monitor capacitor, each fitted capacitance $`C`$ reads low by about $`C/C_m`$. Use a monitor capacitor at least a hundred times larger than the dielectric capacitance.
- The circuit model assumes a constant burning voltage. Rounded or lopsided loops fit it poorly.

The project README lists every known limit and how the calculations were verified.
