---
order: 3
---

# Attachments

The harness can upload **files** with a run: logs, screenshots, reports,
traces. Each file belongs to the run, to one of its case executions or to
one sample of it. Track Record keeps them as they were uploaded, under
their original file names, for as long as the run exists.

**Attachments** on the [page of a run](run.md#attachments) lists all its
files. The [page of a case execution](case-execution.md#attachments)
lists only those of that case execution and its samples.

![The attachments of a nightly run: environment.json, summary.md and load-progress.svg attached to the run, and three screenshots frame-0025.svg, frame-0075.svg and frame-0150.svg attached to a sample of progressive-load on pixel-8-lab-1, each with what was stored with it, such as camera: overview · loaded: 17.2 % · time: 2.5 s; every file with its type, size, upload time and buttons to open it in a new tab and to download it](images/attachments-list.png)

| Column | Meaning |
|---|---|
| **File** | The file name. Click it to look at the file, if Track Record can show it; images have a small picture in front. Below it, what the harness stored with the file (see [What a file can carry](#what-a-file-can-carry)). |
| **Attached to** | **Run**, a case execution (such as `progressive-load on pixel-8-lab-1`, a link to it) or one of its samples. On the page of a case execution, **Case execution** or the repetition of the sample. |
| **Type** | The type of the file, such as `text/markdown` or `image/png`. |
| **Size** | Its size. |
| **Uploaded** | When the harness uploaded it. |

The buttons at the end of a row open the file on its own page in a new
tab and download it.

## Look at a file

Click the name of a file to show it in a dialog over the page. The dialog
names its type and size, and has buttons to **Download** the file, open it
in a new tab and close the dialog.

![The file summary.md in a dialog: the heading Nightly summary and a sentence that all 24 case executions passed, with the buttons Download, open in a new tab and close](images/attachments-preview.png)

While the dialog is open, the address of the page names the file, so a
link opens the run with the same file shown. To open a file on a page of
its own, click its name with Ctrl (Cmd on a Mac) or the middle mouse
button, or use the button at the end of its row. That page has the file
and a **Download** button; **Back to the run** leads to its run.

Track Record shows these files:

| Files | How they are shown |
|---|---|
| **Images**: PNG, JPEG, GIF, WebP, AVIF, BMP and SVG | As the picture, fitted to the dialog. |
| **Markdown** (`.md`) | As formatted text, with headings, lists, tables and links. HTML in it is left out, and images in it are not loaded: they are links to open in a new tab instead. |
| **JSON** | Indented and colored. A file that is not valid JSON is shown as it was uploaded, with a note. |
| **Text**: logs (`.log`), `.txt`, `.csv` and other text | As plain text. |

Text, Markdown and JSON files larger than 1 MB are not shown: download
them to open them.

Other files, such as archives, traces and **HTML**, can only be
downloaded. HTML is never shown in the app, because a page uploaded with a
run could act in Track Record on your behalf.

## Download a file

The download button of a row, or **Download** in the dialog, saves the
file exactly as it was uploaded, under its original name. Every file can
be downloaded, also those that Track Record shows.

## What a file can carry

With each file, the harness can store a few values of its own choice,
its **metadata**: when a screenshot was taken, how many bytes had arrived
by then, the frame number, the camera. Track Record shows them under the
file's name in the list, in the dialog and on the file's own page, and keeps them unchanged with
the file.

A value with a unit is written as `{"value": 5.1, "unit": "s"}`; numbers
and texts can be written as they are.

## Attachments on a chart

A file of a **sample** can sit on the series of that sample. If the
harness stores a value under the name of what a series is measured over
(its x-dimension, such as `time` or `transferred`), the file belongs at
that place of the series:

- On the [page of a case execution](case-execution.md#series), the chart
  of each series marks the file with a **pin** on the line of its sample.
  Point at the pin to see the picture (or the type of another file), the
  file name and its metadata; click it to open the file in the dialog.
  Pointing anywhere on the chart also lists, under the values of the
  lines, the attachments near that place on x.

  ![The fps chart of a case execution with two pins on the lines; the mouse is on the pin at 7.5 s, and a card shows the screenshot frame-0075.svg with camera: overview, loaded: 33.37 % and time: 7.5 s, and Click to open](images/attachments-on-chart.png)

- In [line charts](../charts/nodes/line.md#show-attachments) and
  [scatter plots](../charts/nodes/scatter.md#show-attachments) with
  **Show attachments**, and in the built-in
  [Series](../built-in-charts/series.md) with a line per sample, the same
  pins appear, and a list under the chart opens each file.

Units convert: a screenshot stored at `5.1 s` sits at 5,100 on a series
over time in ms. A value whose unit does not convert, such as `3 MB` on a
series over time, gives no place. Files of the run or of the whole case
execution have no sample and sit on no series.

So when a metric drops at second 5, a screenshot that the harness took at
second 5 is one click away.

### Store a time code with a screenshot

The harness sends the metadata as a JSON object in the header
`X-Attachment-Metadata` when it uploads the file to a sample:

```bash
curl -X PUT "$TR_URL/api/v1/runs/$RUN/attachments/$(uuidgen)?file_name=frame-0051.png&case_execution_id=$CASE&sample_id=$SAMPLE" \
  -H "Authorization: Bearer $TR_TOKEN" \
  -H 'Content-Type: image/png' \
  -H 'X-Attachment-Metadata: {"time": {"value": 5.1, "unit": "s"}, "camera": "front"}' \
  --data-binary @frame-0051.png
```

A screenshot rendered later, after the run, can be uploaded the same way:
files can be added to a run whatever its status. See
[Upload an attachment](../../../../../../docs/rest/ingestion.md#upload-an-attachment)
for the rules.

## Where attachments come from

Only the harness uploads attachments, with the run they belong to; they
cannot be added, changed or deleted here, and neither can their metadata. They are deleted only with their
run (see [Delete a run](run.md#delete-a-run)).

## In the REST API and MCP

With an API token of any scope, the REST API lists the attachments of a
run and downloads them (see
[Runs and results](../../../../../../docs/rest/runs.md#list-the-attachments-of-a-run)).
How the harness uploads them is in
[Upload an attachment](../../../../../../docs/rest/ingestion.md#upload-an-attachment).

## Next steps

- [A run](run.md): the rest of the page of a run.
- [A case execution](case-execution.md): the measurements and series
  that a file may explain.
