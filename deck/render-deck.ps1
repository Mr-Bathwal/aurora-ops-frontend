# =====================================================================================
# FILE: deck/render-deck.ps1  -  EXPORTS EVERY SLIDE OF A .pptx TO A PNG (so the deck can be LOOKED
# at, not just geometry-checked)
# =====================================================================================
# USAGE (Windows PowerShell): powershell -File deck/render-deck.ps1 [-File Aurora-Ops-Overview.pptx]
# [-Out render] [-Width 1600]
# KEYWORDS: PowerShell script, param() block (named parameters with defaults), COM automation (New-
# Object -ComObject PowerPoint.Application), Presentations.Open, Export(...,"PNG",...), Join-Path /
# Split-Path, ReleaseComObject.
# CROSS-Q: WHY a .ps1 and not another Node script?  A: only desktop PowerPoint itself can lay out
# and draw the slides exactly as presented, and PowerPoint exposes that through Windows COM, which
# PowerShell drives natively.
# HONEST NOTE: Windows + an installed desktop PowerPoint are REQUIRED. It cannot run on Linux/macOS
# or in a plain CI container, so it was not run in the Linux environment where these comments were
# added.
# HONEST NOTE: the header above says it 'never calls Quit()', but the code near the end DOES call
# $app.Quit() - only when PowerPoint had no other presentation open. The code is the truth; the
# sentence is slightly out of date.
# Renders a .pptx to one PNG per slide, so the deck can actually be looked at.
#
# Geometry checks catch overlaps and overflow; they say nothing about whether a line breaks
# badly, a crop sits wrong against a heading, or a slide simply looks unbalanced. This exists
# so those can be seen rather than guessed at.
#
# Deliberately never calls Quit(): the user may have another deck open in the same PowerPoint
# instance, and quitting would close their window. Only the presentation opened here is closed.

# param() declares the script's command-line parameters (PowerShell binds them by name, e.g. -Width
# 1200). The values after = are the defaults.
param(
  # -File: the .pptx file name, looked up inside the deck/ folder. HONEST NOTE: this default uses a
  # hyphen ('-new') while build-deck.mjs's fallback names use a dot ('.new.pptx'), so pass -File
  # explicitly.
  [string]$File = "Aurora-Ops-Overview-new.pptx",
  # -Out: name of the output sub-folder that receives the PNGs (it is deleted and re-created on
  # every run).
  [string]$Out  = "render",
  # -Width: pixel width of each exported PNG; the height is derived below from the 16:9 ratio.
  [int]$Width   = 1600
)

# $here = the folder that contains THIS script ($MyInvocation.MyCommand.Path is the script's own
# path), so it works from any current directory.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
# $path = full path of the deck to render (Join-Path glues folder + file name safely).
$path = Join-Path $here $File
# $dir = full path of the folder the PNGs will go into.
$dir  = Join-Path $here $Out

# Guard: stop with an error and exit code 1 if the deck file does not exist.
if (-not (Test-Path $path)) { Write-Error "No such deck: $path"; exit 1 }
# Delete the previous render folder (-Recurse -Force) so old PNGs from an earlier run cannot be
# mistaken for new ones.
if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
# Create the empty output folder; `| Out-Null` hides the object New-Item would print.
New-Item -ItemType Directory $dir | Out-Null

# COM AUTOMATION: start (or attach to) a running PowerPoint instance and get a handle to its object
# model.
$app = New-Object -ComObject PowerPoint.Application
# Remember how many presentations were already open, so we only close PowerPoint at the end if WE
# were the only user.
$openBefore = $app.Presentations.Count

# Open(FileName, ReadOnly, Untitled, WithWindow) — msoTrue is -1, msoFalse is 0.
# Open the deck read-only (-1 = msoTrue), not untitled, WITHOUT a window (0 = msoFalse), so nothing
# flashes on screen.
$pres = $app.Presentations.Open($path, -1, 0, 0)
# Export every slide as PNG into $dir. Height = width x 7.5 / 13.333 keeps the 16:9 slide shape
# (slide is 13.333 x 7.5 inches).
$pres.Export($dir, "PNG", $Width, [int]($Width * 7.5 / 13.333))
# Close only the presentation opened here; the PowerPoint program itself stays open for now.
$pres.Close()

# Only close PowerPoint if it was not already running something of the user's.
# Quit PowerPoint ONLY if nothing was open before and nothing is open now - otherwise we would close
# someone's other deck.
if ($openBefore -eq 0 -and $app.Presentations.Count -eq 0) { $app.Quit() }
# Release the COM reference so no PowerPoint.exe process is left holding the file.
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null

# Collect the exported PNGs in name order (PowerPoint names them Slide1.PNG, Slide2.PNG ...).
$files = Get-ChildItem $dir -Filter *.PNG | Sort-Object Name
# Print a one-line summary; -f is PowerShell's string-format operator ({0} = first value, {1} =
# second).
"rendered {0} slides to {1}" -f $files.Count, $dir
