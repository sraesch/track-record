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

![The attachments of a nightly run: environment.json, summary.md and load-progress.svg with a thumbnail, each attached to the run, with type, size, upload time and buttons to open it in a new tab and to download it](images/attachments-list.png)

| Column | Meaning |
|---|---|
| **File** | The file name. Click it to look at the file, if Track Record can show it; images have a small picture in front. |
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

## Where attachments come from

Only the harness uploads attachments, with the run they belong to; they
cannot be added, changed or deleted here. They are deleted only with their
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
