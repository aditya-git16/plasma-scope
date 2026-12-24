// The one source of the guide. docs/README.md, the interactive page and the numbered screenshots
// are all made from this file. Text may hold $LaTeX$, **bold**, `code` and [links](#chapter-title).
// After a change to the app or to this file, run `npm run docs`.

/** A control or reading, and how to find it on screen (Playwright selectors; several are joined into one box). */
export interface Spot { name: string; at: string | string[]; text: string }
export interface Figure {
  id: string;
  title: string;
  /** What the picture shows, for screen readers and for search. */
  alt: string;
  /** Address of the same screen in the app, after the #. */
  open?: string;
  spots: Spot[];
}
export type Block =
  | string
  | { heading: string }
  | { list: string[] }
  | { steps: string[] }
  | { head: string[]; rows: string[][] }
  | { figure: Figure };
export interface Chapter { title: string; body: Block[] }

const L = 'aside[aria-label="Parameters"]', R = 'aside[aria-label="Results"]';
const field = (name: string, scope = L) => `${scope} .property:has(label:has-text("${name}"))`;
const titled = (title: string, scope: string) => `${scope} section:has(h3:text-is("${title}"))`;
const setting = (section: string, name: string) => field(name, titled(section, L));
const row = (section: string, name: string) => `${titled(section, R)} tr:has(:is(th, td):text-is("${name}"))`;
const fold = (name: string) => `${L} .fold:has(summary:text-is("${name}"))`;
const toggle = (name: string, scope = L) => `${scope} .toggle:has-text("${name}")`;
/** Row k of the settings below a heading in Channels and probes. */
const channel = (heading: string, k: number) => `${fold('Channels and probes')} h4:has-text("${heading}") + ${'* + '.repeat(k - 1)}:is(.property, .toggle)`;

export const chapters: Chapter[] = [
  {
    title: 'What PlasmaScope does',
    body: [
      'You drive a plasma reactor with high voltage and record two signals on an oscilloscope: the applied voltage, and either the current or the voltage across a monitor capacitor. PlasmaScope reads that file and tells you how much power the discharge takes, what the reactor looks like as an electrical circuit, how its microdischarges are distributed, and how far you can trust those numbers.',
      'It is made for dielectric barrier discharges (DBDs), plasma jets, plasma catalysis reactors and pulsed discharges.',
      'It runs entirely in your browser. There is no account and no server, and your files never leave your computer.',
      { heading: 'What you need' },
      { head: ['You recorded', 'Choose', 'You get'], rows: [
        ['Voltage and current (current probe or shunt resistor)', 'Current, V–I', 'Power, phase, microdischarges. Also the loop, from the integrated current'],
        ['Voltage and monitor-capacitor voltage', 'Charge, Q–V', 'Power that is less sensitive to fast current pulses, and the reactor capacitances'],
        ['All three', 'Either', 'Both powers, side by side, as a cross-check'],
      ] },
      'Record at least three full periods, use most of the vertical range without clipping, and write down the probe attenuation, the current-probe factor and the monitor capacitance. The file usually does not contain them.',
    ],
  },
  {
    title: 'First five minutes',
    body: [
      'This walk uses a simulated record that comes with the app, so you know the right answer in advance.',
      { steps: [
        'Open the app. It starts with a simulated barrier discharge. The large number at the top right is the discharge power.',
        'Click the record name in the top bar and choose **Nearly capacitive load, V–I**. This load was built to take exactly 1.745 W.',
        'Open **Skew and uncertainty**. The curve shows the power you would report for every possible timing error between the two probes.',
        'Drag the **Timing skew** slider to 100 ns. The power falls to 0.49 W. Nothing about the plasma changed: a tenth of a microsecond of cable delay did this.',
        'Set the slider back to 0. Look at the uncertainty budget on the right: timing is by far the largest term.',
        'Choose **Barrier discharge, Q–V** and open **Lissajous** to see the charge–voltage loop and the circuit values read from it.',
      ] },
    ],
  },
  {
    title: 'The window',
    body: [
      'Settings are on the left, charts in the middle, numbers on the right. Every change takes effect at once. There is no Calculate button.',
      { figure: {
        id: 'window', title: 'The whole window', alt: 'The PlasmaScope window with parameters on the left, three waveform charts in the centre and results on the right', open: 'view=overview&sample=lissajous',
        spots: [
          { name: 'Record menu', at: '.records .control', text: 'Shows the open record. Click it to open your own files or one of the simulated records. **Simulated** or **File** in front of the name tells you which kind is open.' },
          { name: 'Theory', at: 'header button:text-is("Theory")', text: 'Every equation the app evaluates, with its assumptions and references. Press Escape to come back.' },
          { name: 'Guide', at: 'header a:text-is("Guide")', text: 'Opens this guide.' },
          { name: 'Export', at: '.exports > .control', text: 'Saves charts, numbers, settings and a Python script that repeats the analysis. See [Export](#export).' },
          { name: 'Defaults', at: `${L} h2 button:text-is("Defaults")`, text: 'Puts skew, tolerances, averaging, fit windows and pulse settings back to their starting values. It keeps your channels, probe factors, power mode, window and frequency.' },
          { name: 'Hide', at: `${L} h2 button:text-is("Hide")`, text: 'Folds the left panel into a narrow strip so the charts get more room. Click the strip to bring it back.' },
          { name: 'Parameters', at: `${L} section >> nth=1`, text: 'The settings. The panel changes with the view: tolerances appear in Skew and uncertainty, pulse settings in Microdischarges. See [Parameters](#parameters).' },
          { name: 'Views', at: '.viewbar', text: 'Five ways to look at the same record. The settings and the power stay the same when you switch.' },
          { name: 'Charts', at: '.view', text: 'Zoomable charts of the current view. See [Moving around a chart](#moving-around-a-chart).' },
          { name: 'Show', at: ['.statusbar .label', '.statusbar button:text-is("Full record")'], text: 'Jumps to the first cycle, the first four cycles or the full record. It changes only what you see, never the result.' },
          { name: 'Harmonics', at: '.statusbar button:has-text("Harmonics")', text: 'Opens a chart of the harmonics below the waveforms. Only in Waveforms.' },
          { name: 'Record size', at: '.counts', text: 'Whole cycles used in the result, samples in the file and sampling rate.' },
          { name: 'Review count', at: `${R} .tally`, text: 'How many data checks need your attention. "Checks passed" means none of the six found a problem.' },
          { name: 'Discharge power', at: `${R} .headline`, text: 'The main result: average power and its standard uncertainty. The ± is only as good as the tolerances you enter.' },
          { name: 'Data checks', at: titled('Data checks', R), text: 'Six automatic tests of the recording. Click one to read what it found. See [Data checks](#data-checks).' },
        ],
      } },
    ],
  },
  {
    title: 'Moving around a chart',
    body: [
      { head: ['Action', 'Waveform charts', 'All other charts'], rows: [
        ['Scroll', 'Zoom in time at the cursor', 'Zoom both axes at the cursor'],
        ['Drag', 'Select a time range to zoom into', 'Move the chart'],
        ['Shift and drag, or scroll sideways', 'Move along the record', '–'],
        ['Double-click', 'Back to the full record', 'Undo the zoom, like **Reset zoom**'],
        ['Hover', 'Read all stacked charts at the same time', 'Read the nearest point'],
      ] },
      'White circles are handles. Drag one, or select it with Tab and use the arrow keys.',
      'Grey areas at the ends of a waveform are parts of incomplete cycles. They are not used in the result. Thin vertical lines mark where each cycle starts.',
    ],
  },
  {
    title: 'Open your data',
    body: [
      'Drop a CSV file anywhere on the window, or click **Drop CSV files, or browse**. The format is recognised from the content.',
      { list: [
        '**Formats:** Tektronix, Rigol, Keysight and PicoScope exports, and any comma-, semicolon- or tab-separated table of numbers. Decimal commas work.',
        '**One file per channel:** many oscilloscopes save each channel separately. Select or drop those files together. They are joined on their time stamps.',
        '**Several runs:** to compare complete records, use [Compare runs](#compare-runs) instead.',
      ] },
      { figure: {
        id: 'open', title: 'The record menu', alt: 'The open record menu with a button to open CSV files and three simulated records',
        spots: [
          { name: 'Open CSV files', at: '.sheet .row >> nth=0', text: 'Choose one file, or several files that each hold one channel of the same record.' },
          { name: 'Barrier discharge, Q–V', at: '.sheet .row >> nth=1', text: 'Simulated DBD with a 100 nF monitor capacitor. The true circuit values are printed, so you can see how well the fit finds them.' },
          { name: 'Nearly capacitive load, V–I', at: '.sheet .row >> nth=2', text: 'Simulated sine pair at a phase of 89°. The hardest case for V–I power, because a small timing error changes the result a lot.' },
          { name: 'Filamentary discharge, V–I', at: '.sheet .row >> nth=3', text: 'Simulated current with nanosecond pulses. Use it to learn the Microdischarges view.' },
        ],
      } },
      { heading: 'The orange list above the charts' },
      'A file rarely says which capacitor or probe you used. PlasmaScope then starts from a guess and lists every guess here. **Check this list first:** a wrong monitor capacitance or probe factor scales the power directly.',
      { figure: {
        id: 'assumed', title: 'Values the file does not state', alt: 'An orange notice listing the assumed probe factor, monitor capacitance and tolerances',
        spots: [
          { name: 'List of guesses', at: '.assumed ul', text: 'An entry disappears as soon as you set the real value on the left. Entries still open are also written into the exported settings and results.' },
          { name: 'These are correct', at: '.assumed button', text: 'Click only if every listed value really matches your setup. It clears the list without changing anything.' },
        ],
      } },
    ],
  },
  {
    title: 'Channels and probes',
    body: [
      'This fold tells PlasmaScope which column is which signal and how to turn the recorded numbers into volts, amperes and coulombs. It opens by itself for your own files. The columns are guessed from their names and units, so check them once per setup.',
      'If the next file has the same columns, your entries are kept. A file with different columns starts fresh.',
      { figure: {
        id: 'channels', title: 'Channels and probes', alt: 'The channel settings for time, applied voltage, current and monitor capacitor',
        spots: [
          { name: 'Time: column', at: channel('Time', 1), text: 'The time axis. Choose **Fixed interval** if the file has none.' },
          { name: 'Time: unit', at: channel('Time', 2), text: 'Unit of the time column. With a fixed interval, this becomes the time between samples in ns.' },
          { name: 'Voltage: column', at: channel('Applied voltage', 1), text: 'The high voltage across the reactor.' },
          { name: 'Voltage: unit', at: channel('Applied voltage', 2), text: 'Unit of the recorded numbers.' },
          { name: 'Voltage: attenuation', at: channel('Applied voltage', 3), text: 'Multiplies the recorded voltage. Use 1 if the oscilloscope already applied the probe factor, and 1000 for a 1000:1 probe it did not know about.' },
          { name: 'Voltage: invert', at: channel('Applied voltage', 4), text: 'Flips the sign, for a probe connected the wrong way round.' },
          { name: 'Current: column', at: channel('Current', 1), text: 'The current signal, or **Not recorded**.' },
          { name: 'Current: unit', at: channel('Current', 2), text: 'If the file is already in amperes, choose A or mA and no probe factor is needed. If it is in volts, choose V or mV and set the sensor.' },
          { name: 'Current: sensor', at: channel('Current', 3), text: '**Current probe** converts with a factor in A/V. **Shunt resistor** converts with $I=V/R_s$.' },
          { name: 'Current: probe factor', at: channel('Current', 4), text: 'Amperes per recorded volt. A monitor labelled 0.1 V/A needs 10. For a shunt, enter its resistance in ohms instead.' },
          { name: 'Current: invert', at: channel('Current', 5), text: 'Flips the current. Use it if the Polarity check fails and timing is not the cause.' },
          { name: 'Monitor: column', at: channel('Monitor capacitor', 1), text: 'The voltage across the monitor capacitor, or **Not recorded**. The capacitance itself is set under Measurement.' },
          { name: 'Monitor: unit', at: channel('Monitor capacitor', 2), text: 'Unit of the recorded numbers.' },
          { name: 'Monitor: attenuation', at: channel('Monitor capacitor', 3), text: 'Probe factor of this channel. 1 if the oscilloscope already applied it.' },
          { name: 'Monitor: invert', at: channel('Monitor capacitor', 4), text: 'Flips the charge signal.' },
        ],
      } },
    ],
  },
  {
    title: 'Parameters',
    body: [
      'These settings appear in most views. Settings that belong to one view are explained with that view. Grey text inside an empty box is the automatic value. Clear a box to return to it.',
      { figure: {
        id: 'parameters', title: 'The left panel, with Advanced and Source file open', alt: 'The parameters panel with measurement, averaging, advanced and source file settings',
        spots: [
          { name: 'Drop CSV files, or browse', at: `${L} button.open`, text: 'Opens the file dialog. You can also drop files on it, or anywhere else on the window.' },
          { name: 'Power from', at: setting('Measurement', 'Power from'), text: 'Which second signal gives the power. **Current, V–I** integrates $V\\cdot I$. **Charge, Q–V** takes the area of the charge–voltage loop. An option is grey if that channel is not assigned.' },
          { name: 'Capacitance $C_m$', at: setting('Measurement', 'Capacitance'), text: 'Your monitor capacitor. The charge is $Q=C_m V_m$, so a 5 % error here is a 5 % error in the power. Shown only if a monitor channel is assigned.' },
          { name: 'Timing skew $\\Delta t$', at: setting('Measurement', 'Timing skew'), text: 'How much later the second channel arrives than the voltage. That delay is removed. If the current reaches the screen 12 ns late, enter 12. Type a value or drag the slider.' },
          { name: 'First and last cycle', at: [setting('Averaging', 'First cycle'), setting('Averaging', 'Last cycle')], text: 'Average only this range of cycles, for example to skip ignition. Empty uses all whole cycles.' },
          { name: 'Subtract mean', at: toggle('Subtract mean'), text: 'Removes the constant offset from both signals before integrating. Off by default, because an offset can be real. The difference it makes is always part of the uncertainty.' },
          { name: 'Channels and probes', at: `${fold('Channels and probes')} > summary`, text: 'Columns, units and probe factors. See [Channels and probes](#channels-and-probes).' },
          { name: 'Advanced', at: `${fold('Advanced')} > summary`, text: 'Opens the less common settings below. Most records need none of them.' },
          { name: 'Window', at: field('Window'), text: '**Whole cycles** suits any repeating signal. **Full record** treats the whole file as one event. Use it for a single pulse.' },
          { name: 'Frequency hint', at: field('Frequency hint'), text: 'Empty finds the frequency automatically. Enter a value if the automatic one is wrong. With Full record this becomes the repetition rate, which turns energy per pulse into power.' },
          { name: 'Skew range', at: field('Skew range'), text: 'End points of the skew slider and of the power curve.' },
          { name: 'Smooth $dV/dt$', at: field('Smooth') + ' >> nth=0', text: 'Averaging width before the voltage is differentiated for the displacement current. Raise it if that line is noisy.' },
          { name: 'Smooth $dQ/dt$', at: field('Smooth') + ' >> nth=1', text: 'The same for the current derived from the charge. Q–V only. It does not affect the power.' },
          { name: 'Source file', at: fold('Source file'), text: 'First lines of the file as recorded, to compare with what was understood. For your own files a **Format** menu above it lets you override the detected format.' },
        ],
      } },
    ],
  },
  {
    title: 'Waveforms',
    body: [
      'Start here. Look for clipped tops, noise and missing cycles before you trust any number.',
      { figure: {
        id: 'waveforms', title: 'Waveforms with the harmonics open', alt: 'Voltage, current and instantaneous power against time, with a harmonics bar chart below', open: 'view=overview&sample=filament',
        spots: [
          { name: 'Applied voltage', at: '.wave-panel >> nth=0', text: '$V(t)$ after probe factors, in kV. The value under the cursor appears beside the title.' },
          { name: 'Current', at: '.wave-panel >> nth=1', text: '$I(t)$ after skew correction. In Q–V mode it is the slope of the charge, $dQ/dt$, and fast pulses look smaller than they are.' },
          { name: 'Instantaneous power', at: '.wave-panel >> nth=2', text: '$P(t)=V(t)\\,I(t)$. It swings below zero because the reactor stores energy and gives it back. The dashed line is the average, which is the discharge power.' },
          { name: 'Harmonics', at: '.lower .chart', text: 'Strength of each multiple of the drive frequency, in percent of the fundamental, on a logarithmic scale. A clean sine shows only the first bar. Discharges add current harmonics.' },
        ],
      } },
      { figure: {
        id: 'results', title: 'Results beside the waveforms', alt: 'The results panel with power, voltage, current, data checks and cycle statistics',
        spots: [
          { name: 'Discharge power $P$', at: `${R} .headline`, text: 'Energy per cycle times frequency, averaged over the whole cycles, with its standard uncertainty.' },
          { name: 'Energy per cycle $E$', at: row('Discharge power', 'Energy per cycle'), text: 'Energy the discharge takes in one period.' },
          { name: 'Apparent power $S$', at: row('Discharge power', 'Apparent power'), text: '$V_\\mathrm{rms}\\,I_\\mathrm{rms}$: what the supply must be rated for. Usually much larger than $P$.' },
          { name: 'Phase $\\varphi$', at: row('Discharge power', 'Phase'), text: 'How far the current leads the voltage at the drive frequency. 90° is a pure capacitor that takes no power.' },
          { name: 'Phase factor $\\cos\\varphi$', at: row('Discharge power', 'Phase factor'), text: 'Equals the power factor only for pure sine waves.' },
          { name: 'Power factor $P/S$', at: row('Discharge power', 'Power factor'), text: 'Share of the apparent power that is really used. Current pulses push it below $\\cos\\varphi$.' },
          { name: 'Second power', at: `${titled('Discharge power', R)} tr:has-text("From charge")`, text: 'Shown when the file holds both current and monitor voltage: the power from the other signal. The two should agree. This one is not corrected for skew.' },
          { name: 'Applied voltage', at: titled('Applied voltage', R), text: 'Frequency and period, then peak, peak-to-peak, root-mean-square and mean voltage over the cycles used.' },
          { name: 'Current', at: titled('Current', R), text: 'Peak, root-mean-square and mean current. The mean of a barrier discharge should be close to zero, so a large value points to an offset.' },
          { name: 'Data checks', at: titled('Data checks', R), text: 'Tests that need attention come first. Click a line to read the finding. See [Data checks](#data-checks).' },
          { name: 'Cycle statistics', at: `${R} .fold`, text: 'Mean and standard deviation from cycle to cycle. A large spread means the discharge or the trigger is unstable.' },
        ],
      } },
    ],
  },
  {
    title: 'Data checks',
    body: [
      'Six tests run on every record. A coloured line marks one to review. They do not block anything, because sometimes you know better.',
      { head: ['Check', 'Asks', 'Raised when', 'What to do'], rows: [
        ['ADC clipping', 'Was the signal cut off at the top or bottom?', 'The extreme value is held longer than a clean sine would hold it, or the file marks over-range samples', 'Record again with a larger vertical range. The numbers cannot be repaired'],
        ['Capacitive phase', 'Is the load so capacitive that timing dominates?', '$|\\varphi|$ is above 85°', 'Measure the delay between your probes and enter it as timing skew'],
        ['Polarity', 'Does the discharge take energy?', 'The energy per cycle is negative', 'Near 90° check the skew first. Otherwise invert the current or the monitor channel'],
        ['Integer cycles', 'Would incomplete cycles have changed the answer?', 'Using the whole record would change the power by more than 2 %', 'Nothing. Only whole cycles are used. It warns you about averages made elsewhere'],
        ['DC offset', 'Is a signal shifted?', 'A mean is above 2 % of the rms value', 'Zero the probe. Compare the power with **Subtract mean** on and off'],
        ['Lissajous capacitances', 'Can the circuit values be trusted?', 'An edge fit has $R^2$ below 0.98, no parallelogram is found, or the slopes are not physical', 'Move the fit windows onto straight parts of the loop, or do not quote circuit values'],
      ] },
    ],
  },
  {
    title: 'Lissajous',
    body: [
      'Plotting charge against voltage gives a closed loop. Its area is the energy per cycle. For a barrier discharge the loop is close to a parallelogram, and its slopes are capacitances.',
      'The flatter edges belong to the time when the plasma is off, and the steeper edges to the time when it is on.',
      { figure: {
        id: 'lissajous', title: 'The loop and its fit', alt: 'A parallelogram-shaped charge–voltage loop with eight drag handles, and the fit settings on the left', open: 'view=lissajous&sample=lissajous',
        spots: [
          { name: 'Loop', at: '.stack .chart', text: 'Thin grey lines are single cycles, the dark line is their mean and the dashed green line is the fitted parallelogram. If green and dark lie on top of each other, the circuit model fits.' },
          { name: 'Fit handles', at: '.handle >> nth=2', text: 'Each edge has two white circles that mark the part used for its straight-line fit. Drag them off curved corners. The results follow while you drag.' },
          { name: 'Known value $C_\\mathrm{diel}$', at: field('Known value'), text: 'Capacitance of the dielectric barrier, if you know it from geometry or an LCR meter. It allows a correction for plasma that covers only part of the electrode. Leave empty otherwise.' },
          { name: 'Edge windows', at: [`${fold('Edge windows')} > summary`, `${fold('Edge windows')} .window >> nth=3`], text: 'The same fit ranges as numbers, in kV. Use them to apply identical windows to several records.' },
          { name: 'Fit automatically', at: `${fold('Edge windows')} .link`, text: 'Discards your windows and finds straight sections again. Grey while the automatic fit is active.' },
        ],
      } },
      { figure: {
        id: 'circuit', title: 'Results beside the loop', alt: 'Equivalent circuit values, partial discharging, fitted edges and power comparison',
        spots: [
          { name: 'Cell $C_\\mathrm{cell}$', at: row('Equivalent circuit', 'Cell'), text: 'Capacitance of the whole reactor with the plasma off: gap and dielectric in series.' },
          { name: 'Dielectric, effective $\\zeta_\\mathrm{diel}$', at: row('Equivalent circuit', 'Dielectric, effective'), text: 'Slope with the plasma on. It equals the dielectric capacitance only if the plasma covers the whole electrode.' },
          { name: 'Gas gap $C_\\mathrm{gas}$', at: row('Equivalent circuit', 'Gas gap'), text: 'Capacitance of the gas gap, worked out from the two slopes.' },
          { name: 'Burning voltage $U_b$', at: row('Equivalent circuit', 'Burning voltage'), text: 'Voltage across the gas while the plasma is on.' },
          { name: 'Minimum voltage $U_\\mathrm{min}$', at: row('Equivalent circuit', 'Minimum voltage'), text: 'Smallest applied voltage amplitude that keeps the discharge going.' },
          { name: 'Transferred charge $Q_\\mathrm{tr}$', at: row('Equivalent circuit', 'Transferred charge'), text: 'Charge that crosses the gas in each half-cycle.' },
          { name: 'Total charge $\\Delta Q$', at: row('Equivalent circuit', 'Total charge'), text: 'Full height of the loop, including the charge that only flows in and out of the capacitances.' },
          { name: 'Partial surface discharging', at: titled('Partial surface discharging', R), text: 'Appears when you enter a known $C_\\mathrm{diel}$. $\\alpha$ is the share of the electrode without plasma and $\\beta$ the share with plasma. The burning voltage, gap capacitance and transferred charge below them are corrected. Quote these instead of the ones above.' },
          { name: 'Fitted edges', at: titled('Fitted edges', R), text: 'Slope and straightness of each edge. $R^2$ close to 1 is good. Below 0.98 the line turns orange. Rising and falling edges should give similar slopes.' },
          { name: 'Power comparison', at: titled('Power comparison', R), text: 'The same power three ways: cycle by cycle, from the averaged loop, and from the fitted parallelogram. If the last one differs, the circuit model is a poor match.' },
        ],
      } },
      'Dashes instead of numbers mean the loop is not a discharge parallelogram. The app withholds the values rather than showing meaningless ones.',
    ],
  },
  {
    title: 'Skew and uncertainty',
    body: [
      'Two probes with different cables never arrive at exactly the same time. For a capacitive load, nanoseconds of delay can change the power by a large fraction. This view shows how much is at stake for your record.',
      { heading: 'Finding your real skew' },
      { steps: [
        'Connect both probes to the same fast signal, such as a pulse generator or a resistor in place of the reactor.',
        'Measure how much later the second channel rises than the voltage channel.',
        'Enter that time as **Timing skew**, and how well you know it as the **Timing** tolerance.',
      ] },
      'Do not move the slider until the power looks right. That only hides the error.',
      { figure: {
        id: 'skew', title: 'Power against skew', alt: 'A curve of power against timing skew, the live loop, instantaneous power, and tolerance settings', open: 'view=skew&sample=capacitive',
        spots: [
          { name: 'Power curve', at: '.skew-view > .chart >> nth=0', text: 'The power you would get for each skew, computed from your waveforms. A steep line means the result depends strongly on timing. The green dot marks zero skew. Where the power crosses zero, an orange line appears.' },
          { name: 'Skew handle', at: '.skew-view .handle', text: 'The skew now applied. Drag it along the curve, or use the slider on the left.' },
          { name: 'Live loop', at: '.skew-view > .chart >> nth=1', text: 'The charge–voltage loop at this skew. Watch it open and close as you move the slider.' },
          { name: 'Power in time', at: '.skew-view .wave-box', text: 'Instantaneous power at this skew.' },
          { name: 'Timing skew', at: setting('Measurement', 'Timing skew'), text: 'The delay to remove from the second channel.' },
          { name: 'Timing $\\sigma_{\\Delta t}$', at: setting('Tolerances, one standard deviation', 'Timing'), text: 'How well you know the skew. 10 ns to start with. Replace it with your own value.' },
          { name: 'Voltage probe $\\delta_V$', at: setting('Tolerances, one standard deviation', 'Voltage probe'), text: 'Accuracy of the high-voltage probe, from its datasheet or calibration. 3 % to start with.' },
          { name: 'Current probe $\\delta_I$', at: setting('Tolerances, one standard deviation', 'Current probe'), text: 'Accuracy of the current probe. In Q–V mode this is the monitor capacitor and its probe together. 1 % to start with.' },
        ],
      } },
      'All three tolerances mean one standard deviation. If a datasheet gives a limit instead, divide it by $\\sqrt3$.',
      { figure: {
        id: 'budget', title: 'Sensitivity and uncertainty budget', alt: 'The sensitivity to skew and a table of uncertainty sources with their shares',
        spots: [
          { name: 'Slope, per 10 ns', at: row('Sensitivity to skew', 'Slope, per 10 ns'), text: 'Change in power for each 10 ns of timing error, in watts.' },
          { name: 'Relative, per 10 ns', at: row('Sensitivity to skew', 'Relative, per 10 ns'), text: 'The same in percent of the power. Above a few percent, measure your skew before you publish.' },
          { name: 'At zero skew $P(0)$', at: row('Sensitivity to skew', 'At zero skew'), text: 'The power you would report without any correction.' },
          { name: 'Zero crossing $\\Delta t_0$', at: row('Sensitivity to skew', 'Zero crossing'), text: 'The nearest skew at which the power would vanish. If it is only a few tens of ns away, the measurement is fragile.' },
          { name: 'Repeatability', at: row('Uncertainty budget', 'Repeatability'), text: 'Random spread from cycle to cycle. The only term that gets smaller with more cycles.' },
          { name: 'Timing skew', at: row('Uncertainty budget', 'Timing skew'), text: 'Effect of your timing tolerance on the power.' },
          { name: 'Voltage probe', at: row('Uncertainty budget', 'Voltage probe'), text: 'Effect of the voltage-probe tolerance.' },
          { name: 'Current probe', at: row('Uncertainty budget', 'Current probe'), text: 'Effect of the current-probe tolerance. In Q–V mode, of the capacitor and its probe.' },
          { name: 'DC baseline', at: row('Uncertainty budget', 'DC baseline'), text: 'How much the power changes if the mean is subtracted or not.' },
          { name: 'Combined $\\sigma_P$', at: `${R} .budget tfoot`, text: 'All terms added in quadrature. This is the ± beside the power. The **Share** column shows which term to improve first.' },
        ],
      } },
    ],
  },
  {
    title: 'Microdischarges',
    body: [
      'A filamentary discharge is made of many short current pulses. This view removes the current that only charges the reactor and finds the pulses that remain. Use a V–I record with a fast probe. In Q–V mode the pulses are flattened.',
      { figure: {
        id: 'pulses', title: 'Pulses in time, phase and size', alt: 'Current with displacement current, conduction current with marked pulses, a phase map and a histogram', open: 'view=pulses&sample=filament',
        spots: [
          { name: 'Current', at: '.wave-panel >> nth=0', text: 'The measured current in red, and the displacement current $C_\\mathrm{cell}\\,dV/dt$ dashed. Between pulses the two should lie on each other.' },
          { name: 'Conduction current', at: '.wave-panel >> nth=1', text: 'The difference between the two. Small triangles mark detected pulses. Dashed lines are the detection threshold.' },
          { name: 'Pulse phase', at: '.lower .chart >> nth=0', text: 'When in the voltage cycle each pulse occurs and how strong it is. 0° is the rising zero crossing of the voltage, drawn as a grey sine.' },
          { name: 'Pulse peaks', at: '.lower .chart >> nth=1', text: 'How many pulses have each peak height, separately for positive and negative current.' },
          { name: 'Threshold $k$', at: field('Threshold'), text: 'How far above the noise a pulse must rise, in units of the median absolute deviation (MAD). Raise it if noise is counted, lower it if clear pulses are missed.' },
          { name: 'Separation $\\tau$', at: field('Separation'), text: 'Two pulses of the same sign closer than this count as one.' },
          { name: 'Capacitance $C_\\mathrm{cell}$', at: setting('Pulse detection', 'Capacitance'), text: 'Used for the displacement current. Empty takes the value from the loop. Enter one if the dashed line does not follow the current between pulses.' },
        ],
      } },
      { figure: {
        id: 'pulse-results', title: 'Pulse statistics', alt: 'A table of pulse counts, peaks and charges for positive and negative polarity',
        spots: [
          { name: 'Per cycle $n$', at: `${R} .pulses tbody tr >> nth=0`, text: 'Average number of pulses in one period.' },
          { name: 'Mean peak $I_p$', at: `${R} .pulses tbody tr >> nth=1`, text: 'Average height above the background.' },
          { name: 'Mean charge $q$', at: `${R} .pulses tbody tr >> nth=2`, text: 'Average charge of one pulse in the external circuit. The charge that crosses the gas is larger.' },
          { name: 'Charge per cycle $Q$', at: `${R} .pulses tbody tr >> nth=3`, text: 'All pulses of one polarity added up over a period.' },
          { name: 'Detection', at: titled('Detection', R), text: 'The threshold and noise in mA, and the capacitance used, with a note on where it came from.' },
        ],
      } },
    ],
  },
  {
    title: 'Compare runs',
    body: [
      'Analyse 2 to 25 files with one probe setup, for example a voltage scan. First open one of the files and set its channels, probes, skew and tolerances. Every other file is then read the same way, so all files need the same columns.',
      { figure: {
        id: 'compare', title: 'A simulated voltage series', alt: 'A table of six runs with a chart of their loops and a chart of power against voltage', open: 'view=batch&sample=lissajous',
        spots: [
          { name: 'Add files', at: '.batch-bar .open', text: 'Drop your files on this box. Dropping them elsewhere on the window opens a single record instead.' },
          { name: 'Simulated voltage series', at: '.batch-bar button:text-is("Simulated voltage series")', text: 'Loads six simulated runs from 4.5 to 8.25 kV to try the view.' },
          { name: 'Save table', at: '.batch-bar button:text-is("Save table")', text: 'Saves all rows as a CSV file, with the reasons for each flag.' },
          { name: 'Clear', at: '.batch-bar button:text-is("Clear")', text: 'Removes the runs from this view. Your files are not touched.' },
          { name: 'Table of runs', at: '.batch-table', text: 'One row per file: voltage, frequency, power with uncertainty, energy per cycle and circuit values. A file that cannot be read shows the reason in its row.' },
          { name: 'To review', at: ['.batch-table th:text-is("To review")', '.batch-table tbody tr:last-child td:last-child'], text: 'How many data checks were raised, and which. Hover to read why.' },
          { name: 'Averaged loops', at: '.batch-charts .chart >> nth=0', text: 'All loops together, from light at the lowest voltage to dark at the highest.' },
          { name: 'Power against voltage', at: '.batch-charts .chart >> nth=1', text: 'Power of each run with its uncertainty.' },
        ],
      } },
    ],
  },
  {
    title: 'Export',
    body: [
      { figure: {
        id: 'export', title: 'The Export menu', alt: 'The export menu with chart formats, results, Python script, settings and restore',
        spots: [
          { name: 'Charts', at: ['.sheet .pair-row >> nth=0', '.sheet .pair-row >> nth=-1'], text: 'Every chart now on screen, with its current zoom. **SVG** stays sharp at any size and can be edited. **PNG** is a large image for slides.' },
          { name: 'Results, CSV', at: '.sheet .row:has-text("Results, CSV")', text: 'All numbers in SI units, the data checks and one line per cycle. In Compare runs this is the table of runs.' },
          { name: 'Python script', at: '.sheet .row:has-text("Python script")', text: 'A script that repeats the whole analysis from your raw file with only numpy, and compares each number with the app. Keep it with your data, or give it to a reviewer.' },
          { name: 'Settings, JSON', at: '.sheet .row:has-text("Settings, JSON")', text: 'Every setting, the results and the guesses still unconfirmed. Load it again later to continue.' },
          { name: 'Simulated record, CSV', at: '.sheet .row:has-text("Simulated record")', text: 'The data behind a simulated record. If you opened one file per channel, this saves the joined record instead, which the Python script needs.' },
          { name: 'Apply saved settings to this record', at: '.sheet .row:has-text("Apply saved settings")', text: 'Loads a settings file onto the open record. The record must have the same columns.' },
        ],
      } },
      { heading: 'Running the Python script' },
      { steps: [
        'Export the script and put it in the same folder as your data file.',
        'Install numpy 2 or newer if needed: `pip install numpy`.',
        'Run `python3 yourfile_reproduce.py yourfile.csv`. The last line gives the largest difference from the app.',
      ] },
    ],
  },
  {
    title: 'Messages and what to do',
    body: [
      { head: ['Message', 'Meaning', 'What to do'], rows: [
        ['This file holds one channel', 'The oscilloscope saved each channel in its own file', 'Select or drop both files together'],
        ['… holds 2 channels. Only files with one channel each can be joined', 'You dropped several complete records', 'Use [Compare runs](#compare-runs)'],
        ['The files do not cover the same time span', 'The files are not from the same trigger', 'Check that you picked matching files'],
        ['Zero crossings are irregular', 'Normal for pulsed signals. Cycles were cut at a constant period', 'Check the period in the message. If it is wrong, enter a frequency hint'],
        ['The record is too short to time whole periods', 'Fewer than two or three periods were recorded', 'Record more periods. For a single pulse choose the Full record window'],
        ['The record contains less than one period', 'No whole cycle to average', 'Choose the Full record window, or record longer'],
        ['The time column does not increase', 'The wrong column is used as time', 'Choose another column, or a fixed interval'],
        ['The recipe refers to columns that the open file does not have', 'The settings file belongs to another file layout', 'Open a record with the same columns first'],
      ] },
    ],
  },
  {
    title: 'Symbols',
    body: [
      { head: ['Symbol', 'Meaning', 'Unit'], rows: [
        ['$V$, $I$, $Q$', 'Applied voltage, current, charge', 'kV, mA, nC'],
        ['$V_m$, $C_m$', 'Voltage across the monitor capacitor, and its capacitance', 'V, nF'],
        ['$P$, $E$, $S$', 'Discharge power, energy per cycle, apparent power', 'W, mJ, VA'],
        ['$f$, $T$', 'Frequency, period', 'kHz, µs'],
        ['$\\varphi$', 'Phase of the current ahead of the voltage', '°'],
        ['$\\Delta t$', 'Delay of the second channel', 'ns'],
        ['$C_\\mathrm{cell}$, $C_\\mathrm{diel}$, $C_\\mathrm{gas}$', 'Capacitance of the whole cell, the dielectric and the gas gap', 'pF'],
        ['$\\zeta_\\mathrm{diel}$', 'Measured plasma-on slope, an effective dielectric capacitance', 'pF'],
        ['$U_b$, $U_\\mathrm{min}$', 'Burning voltage, minimum voltage amplitude', 'kV'],
        ['$\\alpha$, $\\beta$', 'Share of the electrode without and with plasma', '–'],
        ['$\\sigma_P$', 'Standard uncertainty of the power', 'W'],
      ] },
      'The **Theory** page in the app derives how each one is computed.',
    ],
  },
  {
    title: 'What it cannot tell you',
    body: [
      { list: [
        'No absolute power from this app has yet been compared with a published or calorimetric value. The calculations are tested; your probes and the circuit model are not.',
        'Only the power has an uncertainty. The capacitances and voltages do not.',
        'Probe bandwidth, frequency-dependent gain and stray capacitance are not corrected.',
        'If your voltage probe also spans the monitor capacitor, each fitted capacitance $C$ reads low by about $C/C_m$. Use a monitor capacitor at least a hundred times larger than the dielectric capacitance.',
        'The circuit model assumes a constant burning voltage. Rounded or lopsided loops fit it poorly.',
      ] },
      'The project README lists every known limit and how the calculations were verified.',
    ],
  },
];

export const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-');
export const figures = chapters.flatMap((c) => c.body.flatMap((b) => (typeof b === 'object' && 'figure' in b ? [b.figure] : [])));
