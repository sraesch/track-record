---
order: 20
---

# Dashboards

A dashboard puts several charts on one page, side by side on a grid, and
gives them values from one form at the top. Change the run filter once,
click **Apply**, and every chart on the dashboard shows the new runs.

A dashboard places charts; it does not copy them. It shows each chart as
it is saved now, so a change to a chart shows on every dashboard that
places it. The same chart can be placed more than once, with other
values, for example to show two devices next to each other.

![The dashboard Nightly streaming: its Variables form with a run filter (Latest runs 10, Suite streaming-nightly, Triggered by Nightly, Client device pixel-8-lab-1) and the metric load_time, then the charts Trends and Series side by side](images/dashboards-view.png)

## The list of dashboards

**Dashboards** in the side menu lists every saved dashboard with its
description, its revision and when it was last saved. Everyone with
access to the app sees the same dashboards. **Search dashboards** finds
one by its title or description; the search is kept in the address.

Next to each dashboard:

- **Duplicate** saves a copy named `Copy of <title>`, with the same
  variables and charts, and opens it.
- **Delete** asks first, then deletes the dashboard and all its
  revisions. The charts it places stay.

## Create a dashboard

1. Click **New dashboard**.
2. Enter a **Title** and, if you like, a **Description**, and click
   **Create**.
3. The new dashboard opens for editing. Add charts and variables as
   described in [Edit a dashboard](#edit-a-dashboard), then click
   **Save**.

## View a dashboard

A dashboard shows, from the top:

- Its title and description, with **Edit**, **History** and **Delete**.
- The **Variables** form, if the dashboard has variables. It works like
  the form of a [chart's page](charts/variables.md#choose-values-on-a-charts-page):
  change the values and click **Apply** to run every chart again with
  them. **Reset to defaults** appears once a value was applied.
- The charts, each in a frame with its title. The **title links to the
  [chart's own page](charts/saved-charts.md#a-charts-page)** with the
  values it gets on the dashboard, so you can
  open one chart with the same choice, export it or look at it larger.

Each chart runs on its own and shows its progress while it reads samples.
A chart that cannot run says why in its frame, for example which value it
is missing.

On a narrow window the charts are shown one below the other, in the order
of the grid from left to right and top to bottom.

### Values in the address

The values you apply are kept in the address of the dashboard as
`?v.<name>=`, as for a chart: the link shows the dashboard with the same
values. A value equal to the default is left out. How each type of value
is written is in [Values in the address](charts/variables.md#values-in-the-address).

## Edit a dashboard

Click **Edit**. The page then shows the dashboard's settings in three
sections, with **Cancel** and **Save** at the top.

### Title and description

The **Title** is required; the **Description** is shown below it on the
dashboard and in the list.

### Variables

A dashboard has [variables](glossary.md#variable) of its own. Their values
are chosen in the form above the dashboard and passed to the charts it
places.

![The Variables section while editing: filter, a run filter with the default Latest runs 10, Suite streaming-nightly, Triggered by Nightly and Client device pixel-8-lab-1, and metric, a metric with the default load_time, then Add variable](images/dashboards-variables.png)

Click **Add variable** to add one. Each variable has:

| Field | What it does |
|---|---|
| **Name** | How the charts and the address refer to it. Letters, digits, `_` and `-` only. |
| **Type** | Text, number, yes or no, time, metric, run filter or attribute, as for [the variables of a chart](charts/variables.md#types). |
| **List** | The variable holds a list of values of its type. |
| **Default** | Turn it on to give the variable a **Default value**, which the dashboard uses until someone applies another one. |

The **×** at the end of a row removes the variable.

Unlike a chart's variables, a dashboard variable cannot be optional.
Without a default, the charts that take its value wait until a value is
applied in the form.

Give a dashboard variable **the same name as the variables of the
charts** it should feed, such as `filter` and `metric` for the built-in
charts: charts take the value of a dashboard variable of the same name
without any further setup.

### Add and arrange charts

In the **Charts** section, pick a chart under **Pick a chart…** and click
**Add**. The list has the built-in charts first, then the saved charts.
A new chart is half the width of the dashboard and goes to the first free
place.

The grid has 12 columns. Arrange the charts with the mouse:

- **Drag a chart by its title** to move it. The charts in the way move
  aside.
- **Drag its lower right corner** to resize it.

Charts always move up as far as they can, so the dashboard has no gaps.
While you edit, the charts are not run; their frames only show where they
go.

The **settings** button in a chart's frame selects it, and the **×** next
to it removes it from the dashboard (the chart itself stays).

### Settings of a chart

The selected chart's settings are on the right:

![The Charts section while editing: Trends and Series side by side, Series selected, and its settings: Place on the grid with Column 6, Row 0, Width 6 and Height 5, Value of filter set to The dashboard variable of the same name, Value of metric set to A fixed value with series.fps, and the other variables with The chart's default or None (optional: left out)](images/dashboards-placement.png)

- **Place on the grid**: **Column**, **Row**, **Width** and **Height** in
  cells of the grid. These do what dragging does, with the keyboard. A
  value applies when you leave the field or press Enter.
- **Value of …**, one for each variable of the chart: where it takes its
  value from on this dashboard.
- **Remove from the dashboard**.

For each variable of the chart, choose:

| Choice | The chart's variable gets |
|---|---|
| **The dashboard variable of the same name** | The value of the dashboard variable with the same name. This is what happens unless you choose otherwise. |
| **The chart's default** | The chart's own default. Offered instead of the choice above when the dashboard has no variable of that name. **None (the chart needs one)** and **None (optional: left out)** say the same for a variable without a default. |
| **Dashboard variable …** | The value of another dashboard variable, for example one `device` of the dashboard for two charts that call it `client` and `reference_device`. |
| **A fixed value** | A value you enter below it, the same whatever is chosen in the form. |

In the picture, the Series chart takes the run filter from the dashboard
variable `filter` and always shows `series.fps`, while Trends, next to
it, takes both the run filter and the metric from the dashboard.

### Save

**Save** adds a new revision of the dashboard and shows it. Saving
without changes only leaves editing. Problems are marked once you try to
save:

- `Enter a title.` under an empty title.
- `Use letters, digits, _ and - only.` or `Another variable has this
  name.` under a variable's name, and a default that does not fit its type.
- `Some values of this chart do not fit. Select it to fix them.` in the
  frame of a chart with a fixed value that does not fit its variable.

`Some settings are not complete. Fix the marked fields to save.` stands
above them until they are fixed.

If someone else saved the dashboard while you were editing, saving is
refused: `Someone else saved this dashboard in the meantime. Cancel to see
the latest revision, then make your changes again.` Nothing is overwritten
without notice.

**Cancel**, the back link, the side menu and the browser's Back ask
**Discard your changes?** when you changed something.

## When values do not fit

Charts may change after a dashboard was saved, so the dashboard checks
whenever it is shown that every chart gets the values it needs: a
dashboard variable must have a type that fits the chart's variable, and a
required variable of a chart needs a value from somewhere. Otherwise the
dashboard shows **Some charts do not get the values they need** with the
details above the charts.

A chart that lacks a value says so in its frame instead of running, for
example:

- `The chart needs a value for metric. Edit the dashboard to give it one,
  or add a dashboard variable of that name.`
- `The chart takes a value from dashboard variable device, which the
  dashboard does not have. Add it, or edit the dashboard to give the chart
  another value.`

A chart that a dashboard places cannot be deleted: remove it from the
dashboard first. Should a placed chart be missing anyway, its frame says
`Chart 12 no longer exists. Remove it from the dashboard.`

## History

**History** lists every revision of the dashboard and shows the
variables and placements of each. **Restore** saves an old revision again
as a new one; the revisions in between stay, so the history only grows. A
revision that places a chart deleted since cannot be restored.

Renaming a metric or derived metric that a dashboard uses, in a default
or a fixed value, saves a new revision of the dashboard with the new name.
Such a metric cannot be deleted while a dashboard uses it.

## Next steps

- [Charts](charts/index.md): build the charts to place on a dashboard.
- [Variables](charts/variables.md): give a chart variables, so a
  dashboard can pass values to it.
- [Dashboards in the REST API](../../../../../docs/rest/charts.md#dashboards): read dashboards
  from scripts. An AI assistant with a **Write** token can also save them
  through [MCP](api-tokens.md#what-an-assistant-can-do).
