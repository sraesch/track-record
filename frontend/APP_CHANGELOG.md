## Unreleased

### Charts and dashboards

- **Charts** in the side menu lists the saved charts. Create one, duplicate
  or delete it.
- **Chart editor:** build a chart as a graph of nodes. Add a source, then
  the steps that group, filter, reduce, match or combine its data, and end
  with a visualization. Each node has a form for its settings, and settings
  such as a metric, a run filter, a key or a unit can take one of the
  chart's variables. Problems are shown at the
  node and the setting they are about while you edit, and the selected
  node shows a preview of what it produces on the latest run of each
  source. The editor uses the whole window: node types on the left (click
  one, or drag it onto the canvas), the graph in the middle with the
  preview below it, and the settings of the node, the chart and its
  variables on the right, which collapses to a rail of icons like the side
  menu (an icon opens it on its tab). Drag nodes and connections on the canvas, or do
  everything with the keyboard in the list of nodes and the forms. If someone else saved
  the chart meanwhile, your changes stay and can be saved as a new chart.
  The spec can still be edited as JSON.
- **Frames of a source:** the output row of a source node shows how many
  frames it provides, one per sample its run filter selects. It counts
  again while you change the source, and says so when there is no metric
  yet. A sample the metric does not apply to gets no frame, so the number
  is the most it provides.
- The nodes on the canvas show their settings. Required settings are always
  visible, optional ones are grouped into sections that you open and
  close. Simple settings are edited right in the node; lists, expressions
  and the run filter show a short summary there and open in a dialog when
  you click them.
- Make a node on the canvas wider or narrower by dragging its right edge;
  the chart keeps the width. Double-click the edge to fit the node to its
  content again.
- Remove a node with the bin in its head on the canvas; you are asked
  before it goes.
- Disconnect an input with the plug button on its row in the node on the
  canvas. An extra input of a match is removed with it.
- Open a chart to see it. Its variables (a branch, a metric, a run filter,
  …) are in a form above it, and their values go into the link, so the
  link shows the same chart again. While a chart runs, you see how many
  samples it has read. A chart that cannot run says why, for example after
  a metric it uses was changed.
- Export the data of a chart as CSV, JSON or Parquet.
- **History:** every save of a chart or dashboard is kept. Look at an
  earlier revision and restore it.
- **Dashboards** put several charts on one page and pass their variables
  to them. Edit a dashboard to add and remove charts, drag and resize
  them, and choose which value each chart gets.
- **Trends**, **Compare** and **Series** in the side menu are built-in
  charts. A trend follows a metric across runs, over time or over SUT
  versions, marks where the SUT version, the shared environment or the
  device details change and lists the annotations. A comparison shows a
  metric side by side along runs, devices or parameters, one value per
  run, with the differences to a reference and marks where another SUT
  version or environment was used. The series view shows the median of
  each run with a band, or every sample. They are listed first under
  **Charts**; duplicate one to change it. Dashboards can show them too.
- Where a difference cannot be computed because a value is missing, the
  chart says "not computable", and tooltips show how many samples had a
  value.
- A metric or derived metric that saved charts or dashboards use cannot
  be deleted; its dialog links them. Renaming it says that they get a new
  revision with the new name.
- On lines with many points, a single point between two gaps is still
  drawn as a dot. Bar and heatmap tooltips also say "not computable".
- Bars with error bars stay in the chart: their legend only names the
  colors.
- In the chart editor, renaming an input of a match renames it in the
  expressions and settings below, and the JSON dialog refuses two nodes
  with the same id. Run filter fields follow the same rules as in the
  variable form.
- An export that cannot be made says why instead of breaking off.
- On dashboards, the keyboard moves through the charts in the order they
  are shown.
- **Expressions** (the metric of a source, derived metrics): the
  suggestions are grouped into series, metrics, derived metrics and
  functions, show the unit of each name and describe the selected one.
  A series is inserted with `series.`, so typing `fps` offers
  `series.fps`. They open when you click into an empty field, and
  pointing at a name or function says what it is. **Reference** next to
  the field lists everything an expression can use, searchable, and
  inserts an entry with a click. A series written without `series.` gets
  a button that fixes it. The DSL reference below the derived metric
  editor is replaced by this panel.

### Help

- **Help** in the title bar (the **?**) opens the help: a page about every
  node of the chart editor, pages about groups and levels, visualizations
  and variables, and a glossary, in a tree of topics. Search finds the
  section a word is in. Every page and section has its own link to share,
  and the **?** next to every node and the run filter in the chart editor
  opens the help about them. The screenshots in the help follow the color
  mode, light or dark. Diagrams in the help are drawn in the color mode too.
  and the **?** next to every node in the chart editor opens the help about
  it. The screenshots in the help follow the color mode, light or dark.
- In the chart editor, every setting of a node has a **?** next to its
  name, in the form and in the dialog that a node on the canvas opens. It
  opens the help at the section about that setting in a new tab, so your
  chart stays open. **Variables** and a setting that uses a variable link
  to the help on variables.

### Fixes

- **Charts:** a chart with one line or bar set per panel no longer shows a
  legend that only says **#1**.
- **Chart editor:** nodes show their preview before the chart has a
  visualization, so you can check each step while you build it. Saving
  still needs the visualization.
- **Chart editor:** saving a chart without a title takes you to the
  title field (on the **Chart** tab) and says what is missing, instead of
  a greyed-out **Save** button.
- **Chart editor:** the preview shows all frames of a node, on all runs
  instead of the latest run of each source. Long lists fill in as you
  scroll, and the points of a frame load when you open it.
- **Chart editor:** the preview of a node is a tree of groups, frames,
  attributes and points that opens and closes by click or with the arrow
  keys. Frames are named by what sets them apart, and attributes that all
  frames share are shown once instead of in every frame.
- In the chart editor, **Select latest** and **Derive** no longer give an
  empty result without a word: a select latest after a merge across runs
  has a problem on **Target**, and a derive that no frame gets says why,
  for example that a parameter is missing in all frames.
- **Chart editor:** problems of choice fields (such as **Group levels** or
  an input) are shown as errors, not as help. A **Variable** switch without
  a fitting variable says how to add one. A variable in the run filter shows
  its problem once. Number fields say their range and show their default,
  such as 200 for the points of a resample.
- **Axes:** labels read "Unit of value", and category axes (a bar's
  category, x and y of a heatmap) no longer offer a log scale, which they
  ignored. A heatmap's group levels can only become panels.
- **Derive:** the expression suggests only numeric attributes, and the
  numeric parameters after `param.`.
- **Units:** `a / b.mean` of two values in seconds has no unit, not `s/s`,
  and `sqrt(param.w * param.w)` is in the unit of `param.w`.
- **Run filter:** an optional variable can stand for the filter or one of
  its fields; without a value it is left out, e.g. to read every branch.
- **Charts:** an axis after a combine of matched sources is named after
  its column, not "b of load_time". Names of single values and lines leave
  out a partner's attribute that equals the own one. Series values are
  shown as stored (43.7, not 43.7000007629395).

- Derived metrics can combine metrics in your own units with spaces or
  digits in their names, such as `render passes` or `1000 ops`: the unit
  of the result now stays that unit, instead of one that fits nothing
  else.
- An alias for a very large whole-number parameter value (beyond
  9,007,199,254,740,992) now applies only to that value, not to its
  neighbours. `10` and `10.0` are still the same value.
- A derived metric is checked again for each combination of units its
  inputs come in, also when a unit contains `|` or `;`; it no longer
  borrows the check of another result.

## 0.1.0 — 2026-11-23

The first version of Track Record: a place that keeps your benchmark
results and helps you analyze them.

### Runs

- Browse all runs, newest first, and filter them by suite, status, branch,
  device, tags, date, SUT version, scenario, metric, parameters and more.
  Invalid runs are hidden unless you ask for them.
- Open a run to see its details, tags, annotations, test cases and
  attachments.
- Mark a run as invalid with a reason, or valid again. Delete a run for
  good by typing its ID.
- Preview attachments right in the app: images, Markdown, JSON and text.
  Every file can also be downloaded or opened in its own tab.

### Test case results

- See the measurements of every sample, with warmup samples dimmed.
- Every series is drawn as a chart, with one line per sample.
- Derived metrics are calculated for each result, and the app shows when
  one has no value.
- Tag and annotate a test case; every result of that test case shows them.

### Definitions

- **Suites & scenarios:** see every version of a suite or scenario and what
  changed between them, so you know why a trend starts over.
- **Metrics:** edit, rename and delete metric definitions, and browse the
  catalogue of units.
- **Derived metrics:** write formulas over your metrics in an editor that
  checks them as you type, and try them on a result before saving. Derived
  metrics can be changed, renamed and deleted.
- **Aliases:** give devices and parameter values another name, so that
  results recorded under different names are treated as one.

### Administration

- Create API tokens for your benchmark harness and other tools, and revoke
  them. A token's secret is shown only once.
- An AI agent connected through MCP with a **Write** token can create,
  change, restore and delete charts and dashboards. Its saves appear in
  their history like yours.

### Everywhere

- Every page has its own link, filters included, so you can share exactly
  what you see.
- A new, denser look made for working with lots of data, in a dark and a
  light theme.
- Light and dark mode, following your system or set by you.
- The side menu can be collapsed to a rail of icons. On narrow screens it
  slides in over the page.
- This page: open **About** in the app bar to see what's new.
