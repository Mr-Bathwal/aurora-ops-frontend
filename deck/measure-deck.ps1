# =====================================================================================
# FILE: deck/measure-deck.ps1  -  ASKS POWERPOINT HOW TALL EACH TEXT REALLY IS and flags text that
# overflows its box or the slide bottom
# =====================================================================================
# USAGE (Windows PowerShell): powershell -File deck/measure-deck.ps1 [-File Aurora-Ops-
# Overview.pptx]
# KEYWORDS: PowerShell + COM automation (PowerPoint.Application), TextFrame.TextRange.BoundHeight
# (the laid-out text height in points), shape Top/Height, exit codes (1 = no file, 2 = nothing
# measured), -f string formatting.
# CROSS-Q: WHY this when check-deck.mjs already exists?  A: check-deck.mjs only sees the box sizes
# the build script DECLARED; a box declared 0.4 in tall whose text wraps to two lines still looks
# fine there. Only the real renderer knows the wrapped height (explained in the header above).
# CROSS-Q: WHY exit non-zero when nothing was measured?  A: a checker that prints 'clean' after
# measuring nothing would be worse than no checker (see the comment at the open step).
# HONEST NOTE: needs Windows + desktop PowerPoint; it was not run in the Linux environment where
# these comments were added. All units here are POINTS (72 per inch).
# Measures the text PowerPoint actually laid out, not the boxes the build script declared.
#
# check-deck.mjs reads the declared rectangles from the file, which is why a box declared 0.4"
# tall but wrapping to two lines passed as "in bounds" and then spilled off the slide. Only the
# renderer knows the real height, so ask it: TextRange.BoundHeight is what was actually drawn.
#
# Flags two things per shape: text taller than the box holding it, and text crossing the bottom
# edge of the slide.

# param(): one optional named parameter, -File, with the default deck name (looked up inside the
# deck/ folder).
param([string]$File = "Aurora-Ops-Overview.pptx")

# $here = folder of this script; $path = full path of the deck to measure.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$path = Join-Path $here $File
# Guard: error + exit code 1 when the file is missing.
if (-not (Test-Path $path)) { Write-Error "No such deck: $path"; exit 1 }

# COM AUTOMATION: start/attach to PowerPoint.
$app = New-Object -ComObject PowerPoint.Application
# Remember how many presentations were open before (so we only quit PowerPoint if we were the only
# user).
$openBefore = $app.Presentations.Count
# Open read-only (-1 = msoTrue) with no window (last 0 = msoFalse).
$pres = $app.Presentations.Open($path, -1, 0, 0)

# A checker that reports "clean" because it measured nothing is worse than no checker at all.
# If the deck did not open, say so and exit non-zero rather than falling through the loop.
if ($null -eq $pres) { Write-Error "Could not open $path - nothing was measured."; exit 2 }

# Slide height in points (a 7.5 in slide = 540 pt) - the 'bottom edge' used by the second check.
$slideH = $pres.PageSetup.SlideHeight   # points
# Counter of problems found.
$problems = 0
# Counter of text shapes actually measured (used for the 'measured nothing' guard).
$measured = 0

# Loop over every slide of the deck...
foreach ($slide in $pres.Slides) {
  # ...and over every shape on that slide.
  foreach ($shape in $slide.Shapes) {
    # Skip shapes that cannot hold text (lines, pictures).
    if (-not $shape.HasTextFrame) { continue }
    # Skip text boxes that are empty.
    if ($shape.TextFrame.HasText -eq 0) { continue }

    # Count this shape as measured (++ = add one).
    $measured++
    # The text range of the shape = what PowerPoint actually laid out.
    $tr   = $shape.TextFrame.TextRange
    # BoundHeight = height in points that the text really occupies after wrapping.
    $need = $tr.BoundHeight
    # The height of the box that is supposed to hold it.
    $have = $shape.Height
    # Collapse all whitespace/newlines to single spaces (regex \s+) so the log line stays on one
    # line.
    $txt  = ($tr.Text -replace "\s+", " ")
    # Keep only the first 34 characters of the text for the report.
    if ($txt.Length -gt 34) { $txt = $txt.Substring(0, 34) }

    # CHECK 1: text taller than its box (1.5 pt tolerance to ignore rounding).
    if ($need -gt $have + 1.5) {
      # Count the problem...
      $problems++
      # ...and print a formatted report line: {0,2} = slide number right-aligned in 2 chars, {1:N0}
      # = number with no decimals. `" is a literal double quote.
      "  slide {0,2} TEXT TALLER THAN ITS BOX  needs {1:N0}pt, has {2:N0}pt  - `"{3}`"" -f $slide.SlideIndex, $need, $have, $txt
    }
    # CHECK 2: the text's bottom edge (box top + needed height) goes past the slide's bottom edge.
    if ($shape.Top + $need -gt $slideH + 1.5) {
      $problems++
      "  slide {0,2} TEXT RUNS OFF THE SLIDE   by {1:N0}pt  - `"{2}`"" -f $slide.SlideIndex, ($shape.Top + $need - $slideH), $txt
    }
  }
}

# Close the deck.
$pres.Close()
# Quit PowerPoint only when we were the only user.
if ($openBefore -eq 0 -and $app.Presentations.Count -eq 0) { $app.Quit() }
# Release the COM object so no PowerPoint.exe is left behind.
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null

# Guard: if no text shape was measured the deck is empty or unreadable - fail with exit code 2
# instead of reporting 'clean'.
if ($measured -eq 0) { Write-Error "No text was measured - the deck opened but appears empty."; exit 2 }
# Summary: 'clean' when no problems, otherwise the count of problems across the measured shapes (the
# else branch is on the next line).
if ($problems -eq 0) { "`nlaid-out text: clean  ({0} text shapes measured)" -f $measured }
else { "`n{0} laid-out text problems across {1} text shapes" -f $problems, $measured }
