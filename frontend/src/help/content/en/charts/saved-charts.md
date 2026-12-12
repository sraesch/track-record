---
order: 5
---

# Saved charts

**Charts** in the side menu lists every chart: the built-in charts
first, then the charts saved in the [chart editor](editor.md). Each chart
has a page of its own, which runs it on the latest results, takes values
for its variables, exports its data and keeps its history.

Everyone with access to the app sees the same charts. Charts that an AI
assistant saved [through MCP](../api-tokens.md#what-an-assistant-can-do)
are listed with the others.

## The list of charts

![The list of charts: Trends, Compare and Series, each marked Built-in, then the saved charts Load time per device, Frame rate per bandwidth and Transferred bytes per asset with their description, revision and when they were changed, and the buttons Duplicate and Delete in each row](images/saved-charts-list.png)

The list shows for each chart:

| Column | What it shows |
|---|---|
| **Title** | Leads to the chart's page. A built-in chart is marked **Built-in**. |
| **Description** | What the chart shows, as its author put it. |
| **Revision** | How often the chart was saved: every save adds a [revision](#history). Built-in charts have none. |
| **Changed** | When the current revision was saved. |

**Search charts** finds a chart by its title or description. The search
is kept in the address, so a link to the list shows the same charts.

At the end of each row:

- **Duplicate** opens a copy of the chart in the editor, titled
  `Copy of <title>`. Nothing is saved until you click **Save** there, so
  you can change the copy first. This is also how you start from a
  built-in chart.
- **Delete** asks first, then deletes the chart. See
  [Delete a chart](#delete-a-chart). Built-in charts cannot be deleted.

**New chart** at the top opens the editor with an empty graph:
[Build a chart](editor.md#build-a-chart) shows the steps.

## A chart's page

A chart's page shows, from the top:

- Its title and description, with **Edit**, **Duplicate**, **History**,
  **Export** and **Delete**.
- **Revision** and **Changed**, as in the list, and **Used by**: the
  dashboards that place the chart, each a link to it.
- The **Variables** form, if the chart has
  [variables](variables.md#choose-values-on-a-charts-page).
- The **Chart** itself.

![The page of the chart Load time per device: the buttons Edit, Duplicate, History, Export and Delete, revision 3, changed Nov 20, used by the dashboard Nightly streaming, the Variables form with bandwidth 20, and the bar chart of the mean load time per client device, with a bar each for draco and meshopt](images/saved-charts-page.png)

The page always runs the **current revision** of the chart on the
results as they are now: a new run that matches the chart's run filter
shows as soon as you open the page again.

### Run the chart

The chart runs when the page opens. While it reads the samples, the page
shows how far it is: `Read 120 of 480 samples…`. A chart that reads
many runs or long series takes a while; the progress keeps moving until
it is drawn.

Below the chart, a line tells what the sources left out, for example
`Source loads left out samples: 76 without the metric, 0 whose values did
not fit it.` Samples whose case does not measure the metric have no
frame; see [the source's run filter](nodes/source.md#run-filter) to pick
fewer runs.

A chart that cannot run says why instead of drawing:

- `The chart cannot run`, with the problems of its definition, for
  example after a metric it uses was changed or deleted. **Edit** the
  chart to fix them: the editor shows each problem at its node.
- `Values needed`: a variable without a default has no value yet. Enter
  one in the **Variables** form above and click **Apply**.
- `These values in the URL do not fit their variable: …`: a value in the
  address has the wrong type, for example text for a number. Correct it
  in the form.
- `The chart run failed`, with the node and the reason, for example a
  [match](nodes/match.md) that found two partners for a frame.

### Values in the address

The values you apply in the **Variables** form go into the address of
the page as `?v.<name>=`. Copy the address to send someone the chart
with the same values; a value equal to the default is left out. See
[Values in the address](variables.md#values-in-the-address).

### Export the data

**Export** saves the data that reaches the chart's visualization as a
file: one row per point, with its attributes and columns, for the values
the page shows.

![The dialog Export the data of Load time per device with the formats CSV, JSON (one object per line) and Parquet, and the buttons Cancel and Download](images/saved-charts-export.png)

Pick a **Format** and click **Download**:

| Format | File | Good for |
|---|---|---|
| **CSV** | `track-record-chart.csv` | Spreadsheets. |
| **JSON (one object per line)** | `track-record-chart.ndjson` | Scripts: one JSON object per point. |
| **Parquet** | `track-record-chart.parquet` | Data analysis tools such as pandas, Polars or DuckDB, with the types of the columns. |

The dialog shows how much has arrived while the server writes the file;
**Cancel** stops the download. **Export** is off while the chart cannot
run.

The export holds every point: a long series is not thinned out as it is
for drawing. Values are in the units of the chart's axes, and a value
with a unit gets a column `unit(<name>)` next to it, for example
`unit(mean)`. What else the file holds is in
[Export](../../../../../../docs/rest/charts.md#export).

## Change a chart

**Edit** opens the chart in the [editor](editor.md). Saving there adds a
new revision; the page and every dashboard that places the chart show it
at once.

**Duplicate** opens a copy in the editor instead, titled
`Copy of <title>`, which becomes a chart of its own when you save it. The
original and the dashboards that place it stay as they are.

A built-in chart cannot be edited. Its page offers **Duplicate** to start
an own chart from it; see
[Trends, Compare and Series](../built-in-charts/index.md#what-else-the-page-offers).

## History

**History** lists every revision of the chart, the newest first, with
when it was saved. Pick a revision to see its title, description and its
[spec](../../../../../../docs/rest/chart-spec.md), the graph as JSON.

![The History of Load time per device: revisions 3 (current), 2 and 1 on the left, revision 2 picked, with its title, description and spec on the right, and the button Restore revision 2](images/saved-charts-history.png)

**Restore revision …** saves the picked revision again as a new one, after
asking: `Save revision 2 again as revision 4? The revisions in between stay
in the history.` Nothing is lost by restoring: the history only grows.

Revisions are also added without the editor:

- Renaming a [metric](../metrics.md) or a
  [derived metric](../derived-metrics.md) that the chart uses saves a new
  revision with the new name, so the chart keeps working.
- An AI assistant with a **Write** token saves and restores revisions
  through MCP.

If someone saved a new revision while the history was open, restoring is
refused: `Someone else saved a new revision in the meantime. The history
now shows it; restore again to save from the latest one.`

## Delete a chart

**Delete** asks `Delete <title>?` and deletes the chart with all its
revisions. Results are not affected.

A chart that a dashboard places cannot be deleted: the dialog names the
dashboards. Remove the chart from them first; see
[Edit a dashboard](../dashboards.md#add-and-arrange-charts).

A [metric](../metrics.md) or derived metric that a saved chart uses cannot
be deleted either, as long as the chart uses it.

## Next steps

- [The chart editor](editor.md): build a new chart or change one.
- [Variables](variables.md): leave settings open, so one chart shows any
  device or metric.
- [Dashboards](../dashboards.md): put charts side by side.
- [Charts in the REST API](../../../../../../docs/rest/charts.md): run and
  export saved charts from scripts.
