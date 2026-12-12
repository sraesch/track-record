## 0.2.0 — 2026-12-12

### Attachments on charts

- Files of a sample, such as screenshots, can carry what the harness stored
  with them: when a screenshot was taken, how much had loaded, the camera.
  You see it under the file name and when you open the file.
- A file taken at a moment of a series sits on the series chart of its
  sample as a pin. Point at a pin to see the screenshot and what was
  stored with it; click it to open the file. Pointing at the chart also
  lists the files near that moment. The case execution page,
  **Series** with a line per sample and line charts and scatter plots with
  **Show attachments** show the pins, and list the files under the chart.

### Charts and dashboards

- **Charts** in the side menu lists the saved charts. Create one, duplicate
  or delete it.
- Open a chart to see it. Its variables (a branch, a metric, a run filter,
  …) are in a form above it, and their values go into the link, so the
  link shows the same chart again. While a chart runs, you see how many
  samples it has read. A chart that cannot run says why, for example after
  a metric it uses was changed.
- Charts show lines, scatter plots, bars with error bars, box plots,
  heatmaps, tables and single values, split into panels and colors. The
  values on an axis are shown in one unit. On lines with many points, a
  single point between two gaps is still drawn as a dot.
- Where a difference cannot be computed because a value is missing, the
  chart says "not computable", and tooltips show how many samples had a
  value.
- Select runs relative to now or to a marker: the runs of the last days,
  the latest runs, or every run since a tagged run or a SUT tag. A chart
  with such a filter keeps following new runs.
- Export the data of a chart as CSV, JSON or Parquet. An export that
  cannot be made says why.
- **History:** every save of a chart or dashboard is kept. Look at an
  earlier revision and restore it.
- **Dashboards** put several charts on one page and pass their variables
  to them. Edit a dashboard to add and remove charts, drag and resize
  them, and choose which value each chart gets. The keyboard moves through
  the charts in the order they are shown.
- **Trends**, **Compare** and **Series** in the side menu are built-in
  charts. A trend follows a metric across runs, over time or over SUT
  versions, marks where the SUT version, the shared environment or the
  device details change and lists the annotations. A comparison shows a
  metric side by side along runs, devices or parameters, one value per
  run, with the differences to a reference and marks where another SUT
  version or environment was used. The series view shows the median of
  each run with a band, or every sample. They are listed first under
  **Charts**; duplicate one to change it. Dashboards can show them too.
  The legend names each line by what sets it apart, such as its scenario
  version.
- A metric or derived metric that saved charts or dashboards use cannot
  be deleted; its dialog links them. Renaming it says that they get a new
  revision with the new name.

### Chart editor

- Build a chart as a graph of nodes. Add a source, then the steps that
  group, filter, reduce, match or combine its data, and end with a
  visualization. Each node has a form for its settings, and settings such
  as a metric, a run filter, a key or a unit can take one of the chart's
  variables. Drag nodes and connections on the canvas, or do everything
  with the keyboard in the list of nodes and the forms. The spec can still
  be edited as JSON.
- The editor uses the whole window: node types on the left (click one, or
  drag it onto the canvas), the graph in the middle with the preview below
  it, and the settings of the node, the chart and its variables on the
  right, which collapse to a rail of icons like the side menu (an icon
  opens them on its tab).
- The nodes on the canvas show their settings. Required settings are
  always visible, optional ones are grouped into sections that you open
  and close. Simple settings are edited right in the node; lists,
  expressions and the run filter show a short summary there and open in a
  dialog when you click them.
- On the canvas, click the name of a node to rename it, remove it with the
  bin in its head (you are asked first), and disconnect an input with the
  plug button on its row (an extra input of a match goes with it). Drag
  the right edge of a node to make it wider or narrower; double-click the
  edge to fit the node to its content again.
- The output row of a source shows how many frames it provides, one per
  sample its run filter selects that has what the metric reads, the same
  number as in the preview of the source. It counts again while you
  change the source, and says so when there is no metric yet.
- **Preview:** the selected node shows what it produces on all runs, as a
  tree of groups, frames, attributes and points that opens and closes by
  click or with the arrow keys. Frames are named by what sets them apart,
  attributes that all frames share are shown once, long lists fill in as
  you scroll, and the points of a frame load when you open it. Nodes show
  their preview before the chart has a visualization, so you can check
  each step while you build it.
- Problems are shown at the node and the setting they are about while you
  edit. A **Variable** switch without a fitting variable says how to add
  one. Number fields say their range and show their default, such as 200
  for the points of a resample. **Select latest** and **Derive** say why
  they would give an empty result, for example that a parameter is missing
  in all frames.
- Saving a chart without a title takes you to the title field (on the
  **Chart** tab) and says what is missing. If someone else saved the chart
  meanwhile, your changes stay and can be saved as a new chart.
- Renaming an input of a match renames it in the expressions and settings
  below, and the JSON dialog refuses two nodes with the same id.
- An optional variable can stand for the run filter or one of its fields;
  without a value it is left out, e.g. to read every branch.
- Axes and names: an axis after a combine of matched sources is named
  after its column, names of single values and lines leave out a
  partner's attribute that equals their own, and series values are shown
  as stored (43.7, not 43.7000007629395). Category axes have no log scale.

### Expressions

- In the metric of a source, in derive and in derived metrics, the
  suggestions are grouped into series, metrics, derived metrics and
  functions, show the unit of each name and describe the selected one. A
  series is inserted with `series.`, so typing `fps` offers `series.fps`.
  They open when you click into an empty field, and pointing at a name or
  function says what it is. In derive, only numeric attributes and
  parameters are offered.
- **Reference** next to the field lists everything an expression can use,
  searchable, and inserts an entry with a click. It replaces the DSL
  reference below the derived metric editor.
- A series written without `series.` gets a button that fixes it.

### Help

- **Help** in the title bar (the **?**) opens the help: a page about every
  node of the chart editor, pages about groups and levels, visualizations
  and variables, and a glossary, in a tree of topics. Search finds the
  section a word is in, and every page and section has its own link to
  share. Screenshots and diagrams follow the color mode, light or dark.
- In the chart editor, every node, the run filter and every setting has a
  **?** next to its name, in the form and in the dialog that a node on the
  canvas opens. It opens the help at the section about it in a new tab, so
  your chart stays open. **Variables** and a setting that uses a variable
  link to the help on variables.
- The **?** next to the title of **Charts** and of a chart opens the help
  on charts.
- A help page on **dashboards**: creating one, choosing its values,
  placing and arranging charts and deciding where each chart takes its
  values from. The **?** on the dashboards, on a dashboard and while
  editing one opens it.
- A help page on **API tokens and MCP**: which scope to choose, creating
  and revoking tokens, and connecting the harness, scripts and AI
  assistants such as Claude Code. The **?** on the API tokens page and in
  the dialog that shows a new token opens it.
- A help page on **aliases**: renaming and merging client devices and
  parameter values, and what changes in runs, filters, trends and charts.
  The **?** on the Aliases page opens it.
- Help pages on **derived metrics** and the **expression language**:
  creating, trying, changing, renaming and deleting derived metrics, no
  value and missing values, and every function with examples. The **?** on
  the Derived metrics page and in the **Reference** beside an expression
  opens them.
- A help page on **metrics** and the **unit catalogue**: where metrics
  come from, what changing a unit does to stored values, renaming and
  deleting a metric, and which units convert into each other. The **?**
  on the Metrics page opens it.
- A help page on **suites and scenarios**: what a version is, why a
  changed scenario starts its trends over, what each version changed, and
  tagging and annotating test cases. The **?** on the Suites & scenarios
  page opens it.
- Help pages on **runs**: the run list and all its filters, what the
  statuses mean, invalid runs, the page of a run with its case
  executions and corrections, deleting a run, the measurements and series
  of a case execution, and which attachments can be shown. The **?** on
  the Runs page, on a run, on a case execution and on an attachment
  opens them.
- Help pages on **Trends**, **Compare** and **Series**: choosing runs and
  a metric, the rules that keep their numbers trustworthy, a trend over
  SUT versions or relative to a reference run, reading the comparison
  table and its marks, and the grid of a series. The **?** on each of the
  three opens its page.
- Help pages on **saved charts** and the **chart editor**: the list of
  charts, a chart's page with export and history, and the editor's
  workspace with a first chart step by step, connecting nodes, problems,
  the preview and saving. The **?** in the editor opens its page in a new
  tab, so your work stays.
- A **Getting started** page in the help: how results get into Track
  Record, how to connect the benchmark harness, and a first tour of the
  app. While there are no runs yet, the run list links to it.
- A **Troubleshooting** page in the help: what to check when a run is
  missing, the harness's uploads are refused, a trend splits into two
  lines or a chart does not run.
- The **REST API** documentation is part of the help: every endpoint,
  the expression language of derived metrics and the format of charts.
  The help on charts links to it where it explains the JSON of a node,
  and the **?** in **Edit as JSON** opens the chart format.

### Administration

- An AI agent connected through MCP with a **Write** token can create,
  change, restore and delete charts and dashboards. Its saves appear in
  their history like yours.
- New token scope **Delete**: scripts and AI agents with such a token can
  mark runs invalid or valid again and delete runs, as you can in the run
  detail. Deleting still needs the run ID repeated, and no other token can
  do it.

### Fixes

- The name field of a new derived metric no longer says that the name
  cannot be changed later: **Rename** changes it.
- **Units:** dividing two values in seconds gives no unit instead of
  `s/s`, and the square root of a squared value is in the unit of the
  value.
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
- **Metrics:** a unit made of units of the catalogue, such as `kB/ms`, is
  no longer marked **Custom**: it converts like its parts. Point at it to
  see what it measures, such as a data rate; the unit catalogue lists such
  units under **Combined units**.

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

### Everywhere

- Every page has its own link, filters included, so you can share exactly
  what you see.
- A new, denser look made for working with lots of data, in a dark and a
  light theme.
- Light and dark mode, following your system or set by you.
- The side menu can be collapsed to a rail of icons. On narrow screens it
  slides in over the page.
- This page: open **About** in the app bar to see what's new.
