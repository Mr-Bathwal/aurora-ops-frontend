# =====================================================================================
# FILE: deck/animate-deck.ps1  -  POST-PROCESSES THE FINISHED .pptx: adds slide transitions
# (Morph/Fade) and click-by-click reveal animations to flow diagrams
# =====================================================================================
# USAGE (Windows PowerShell): powershell -File deck/animate-deck.ps1 [-File Aurora-Ops-
# Overview.pptx]   (build the deck first with node deck/build-deck.mjs)
# KEYWORDS: PowerShell + COM automation (PowerPoint.Application), SlideShowTransition.EntryEffect
# (transition), TimeLine.MainSequence.AddEffect (animation), trigger types (on click / with previous
# / after previous), hashtable of per-slide rules, selecting shapes BY GEOMETRY (band of Top
# values), idempotent re-run.
# CROSS-Q: WHY a separate script and not animations in build-deck.mjs?  A: pptxgenjs has no
# animation or transition API (stated in the header above), so the deck is built first and animated
# second through PowerPoint's own object model.
# CROSS-Q: WHY pick shapes by position instead of by name?  A: pptxgenjs does not give shapes names,
# so the rules select 'shapes whose top edge falls in this band'.
# CROSS-Q: WHY animate only some slides?  A: a design choice stated in the header: one quiet
# transition everywhere; only flow diagrams reveal step by step.
# HONEST NOTE: needs Windows + desktop PowerPoint; it was not run in the Linux environment where
# these comments were added. It SAVES THE FILE IN PLACE (overwrites the .pptx it opens).
# HONEST NOTE: the per-slide bands in $rules are hard-coded numbers. Checked offline by reading the
# slide XML of a freshly built deck: the slide 3 band (2.55-2.70 in) contains NO shape tops, slide
# 2's contains one and slide 8's two, whereas slide 6 matches 9 and slide 11 matches 10. So some
# rules look out of date with the current build-deck.mjs layout; the 'clicks to advance' line
# printed at the end shows what actually happened on a real run.
# Adds slide transitions and build animations.
#
# pptxgenjs cannot do either — it has no animation or transition API at all, which is why this
# exists as a separate pass over the finished file. PowerPoint's own object model can, so the
# deck is built first and animated second.
#
# Restraint is the whole design here. Two rules:
#   1. Every slide gets the same quiet transition. A deck where each slide arrives differently
#      looks like a template demo, not a piece of work.
#   2. Only flow diagrams animate, and only so the presenter can talk through one step at a
#      time. Nothing else moves — text that flies in is the fastest way to look amateur.
#
# Shapes are selected by geometry rather than by name, because pptxgenjs does not name them.
# Each rule says: on this slide, take shapes whose top edge falls in this band, order them
# left-to-right (or top-to-bottom), and reveal them one click at a time.

# param(): optional -File with the default deck name (looked up inside the deck/ folder).
param([string]$File = "Aurora-Ops-Overview.pptx")

# $here = the folder of this script, so the deck is found no matter where the shell is.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
# $path = full path to the deck.
$path = Join-Path $here $File
# Guard: error + exit code 1 if the file does not exist.
if (-not (Test-Path $path)) { Write-Error "No such deck: $path"; exit 1 }

# PowerPoint measures in points; the build script thinks in inches.
# Inch(): helper that converts inches (what build-deck.mjs uses) to points (what PowerPoint's object
# model uses): 1 inch = 72 pt.
function Inch([double]$i) { return $i * 72 }

# NAMED CONSTANTS for PowerPoint's numeric enum codes (COM takes plain numbers). Slide-transition
# effect IDs first: Fade...
$ppEffectFade          = 1793
# ...and Morph (a transition that glides shapes that look the same on consecutive slides).
$ppEffectMorph         = 3855   # Morph by object — verified via COM round-trip
# Animation effect ID 10 = 'Fade' entrance.
$msoAnimEffectFade     = 10
# Animation triggers: 1 = start on mouse click...
$msoAnimTriggerOnClick = 1
# ...2 = start together with the previous effect...
$msoAnimTriggerWith    = 2
# ...3 = start automatically after the previous effect finishes.
$msoAnimTriggerAfter   = 3

# slide index -> band of shape tops to reveal in sequence, and the axis to order them on.
# $rules = @{ ... } is a HASHTABLE: key = slide number, value = another hashtable describing which
# shapes to reveal.
$rules = @{
   # Keys: From/To = the band (in inches) that a shape's TOP edge must fall in; Axis 'L' = reveal in
   # left-to-right order, 'T' = top-to-bottom; LeftFrom/LeftTo (optional) further restrict the
   # shape's Left edge.
   2 = @{ From = 2.55; To = 2.70; Axis = 'L' }   # detect / diagnose / act
   3 = @{ From = 2.55; To = 2.70; Axis = 'L' }   # the four-step chain
  # Only the right panel's chain. The first pass took the whole band and produced 25 reveals
  # on one slide — nobody clicks 25 times to explain a four-step diagram.
   # Slide 6: top-to-bottom order, only shapes whose left edge is at or beyond 6.9 in (the right-
   # hand panel).
   6 = @{ From = 3.15; To = 5.85; Axis = 'T'; LeftFrom = 6.9 }
   # Slide 8: top-to-bottom, only shapes between 5.0 in and 8.5 in from the left (the hop labels
   # between the two cards).
   8 = @{ From = 2.70; To = 4.65; Axis = 'T'; LeftFrom = 5.0; LeftTo = 8.5 }   # the three hops
  11 = @{ From = 2.10; To = 2.25; Axis = 'L' }   # the five-box data flow
}

# COM AUTOMATION: start/attach to PowerPoint and remember how many decks were already open.
$app = New-Object -ComObject PowerPoint.Application
$openBefore = $app.Presentations.Count
# Open the deck WRITABLE (first 0 = ReadOnly false), untitled false, no window.
$pres = $app.Presentations.Open($path, 0, 0, 0)     # writable, no window
# Guard: exit code 2 if PowerPoint could not open it.
if ($null -eq $pres) { Write-Error "Could not open $path"; exit 2 }

# Counters for the summary printed at the end.
$transitioned = 0
$animated = 0
# $clicks: hashtable slide number -> number of click-steps added on that slide.
$clicks = @{}

# Loop over every slide.
foreach ($slide in $pres.Slides) {
  # Slide number as an integer.
  $idx = [int]$slide.SlideIndex

  # Morph on the content slides: the header (logo, page number, beam, eyebrow) sits identically
  # on every slide, so Morph glides it while the body cross-fades — one continuous moving scene
  # instead of a cut. Slide 1 has nothing to morph from, so it keeps a clean fade and instead
  # carries the auto-reveal below.
  # Slides 2+ get the Morph transition...
  if ($idx -ge 2) { $slide.SlideShowTransition.EntryEffect = $ppEffectMorph }
  else            { $slide.SlideShowTransition.EntryEffect = $ppEffectFade }
  # Transition duration in seconds.
  $slide.SlideShowTransition.Duration = 0.7
  # -1 (msoTrue) = a mouse click advances to the next slide.
  $slide.SlideShowTransition.AdvanceOnClick = -1
  # Count the slide.
  $transitioned++

  # Re-running must not pile a second set of effects on top of the first.
  # IDEMPOTENT RE-RUN: delete every existing animation effect first (always deleting item 1 until
  # the list is empty) so running the script twice does not stack effects.
  while ($slide.TimeLine.MainSequence.Count -gt 0) { $slide.TimeLine.MainSequence.Item(1).Delete() }

  # The opening slide gets an auto-playing reveal — the beam, then the title, then each line
  # beneath it fading up one after another. Shapes are grouped by vertical position so the beam's
  # parts arrive together and the text arrives in reading order. The EY logo (a picture) is left
  # static so the brand is present from the first frame.
  # SLIDE 1 special case: automatic reveal, no clicks.
  if ($idx -eq 1) {
    # All shapes except pictures (Type 13 = msoPicture, i.e. the EY logo), sorted by their Top edge.
    $shapes = @($slide.Shapes | Where-Object { $_.Type -ne 13 }) | Sort-Object Top
    # Remembers the previous shape's top to decide whether to group it.
    $lastTop = -999.0
    # For each shape in top-to-bottom order...
    foreach ($sh in $shapes) {
      # ...a shape within 20 pt of the previous one starts WITH it (same row); a lower one starts
      # AFTER it. The `if` here is used as an expression that returns a value.
      $trig = if ([math]::Abs([double]$sh.Top - $lastTop) -lt 20) { $msoAnimTriggerWith } else { $msoAnimTriggerAfter }
      # AddEffect(shape, effect, level, trigger) appends one Fade entrance effect to the slide's
      # main animation sequence.
      $eff = $slide.TimeLine.MainSequence.AddEffect($sh, $msoAnimEffectFade, 0, $trig)
      # Each reveal lasts 0.55 s.
      $eff.Timing.Duration = 0.55
      $lastTop = [double]$sh.Top
      $animated++
    }
    # `continue` = skip the rest of the loop body and go to the next slide.
    continue
  }

  # For slides 2+ look up this slide's rule; no rule -> leave the slide alone.
  $rule = $rules[$idx]
  if ($null -eq $rule) { continue }

  # Convert the rule's band from inches to points.
  $lo = Inch $rule.From
  $hi = Inch $rule.To

  # Optional left limits: -1 / 99999 mean 'no limit' when the rule does not set LeftFrom / LeftTo.
  $leftMin = if ($null -ne $rule.LeftFrom) { Inch $rule.LeftFrom } else { -1 }
  $leftMax = if ($null -ne $rule.LeftTo)   { Inch $rule.LeftTo }   else { 99999 }

  # Connectors are skipped. An arrow that fades in separately from the box it points at reads
  # as a glitch, and it doubles the click count for no benefit — they simply stay on screen.
  # $targets will collect the shapes that fall inside the band.
  $targets = @()
  # Test every shape on the slide...
  foreach ($shape in $slide.Shapes) {
    # ...ignoring thin ones (under 4 pt tall or wide) - those are connector lines.
    if ($shape.Height -lt 4 -or $shape.Width -lt 4) { continue }
    # ...and keep the ones whose Top is inside the band and whose Left is inside the optional left
    # limits.
    if ($shape.Top -ge $lo -and $shape.Top -le $hi -and $shape.Left -ge $leftMin -and $shape.Left -le $leftMax) { $targets += $shape }
  }
  # Order the targets: left-to-right for axis 'L', top-to-bottom (then left) for 'T'.
  if ($rule.Axis -eq 'L') { $targets = $targets | Sort-Object Left }
  else                    { $targets = $targets | Sort-Object Top, Left }

  # Grouping: shapes in the same 24-pt column/row belong together so a box and its label arrive
  # together.
  # Group shapes sharing a position so a box and its label arrive together, not separately.
  # The previous shape's group key.
  $lastKey = $null
  # For each target shape in order...
  foreach ($shape in $targets) {
    # Group key = left (or top) divided by 24 pt, rounded.
    $key = if ($rule.Axis -eq 'L') { [math]::Round($shape.Left / 24) } else { [math]::Round($shape.Top / 24) }
    # A shape in the same group as the last one starts AFTER it automatically; a new group needs a
    # CLICK.
    $trigger = if ($key -eq $lastKey) { $msoAnimTriggerAfter } else { $msoAnimTriggerOnClick }
    # Add the Fade entrance effect.
    $effect = $slide.TimeLine.MainSequence.AddEffect($shape, $msoAnimEffectFade, 0, $trigger)
    # Each reveal lasts 0.35 s.
    $effect.Timing.Duration = 0.35
    # Count one more click for this slide (`[int]$null` is 0, so the first click becomes 1).
    if ($trigger -eq $msoAnimTriggerOnClick) { $clicks[[int]$slide.SlideIndex] = 1 + [int]$clicks[[int]$slide.SlideIndex] }
    # Remember this group key.
    $lastKey = $key
    # Count the animated shape.
    $animated++
  }
}

# Save in place (overwrites the opened .pptx), then close the presentation.
$pres.Save()
$pres.Close()
# Quit PowerPoint only if we were the only user.
if ($openBefore -eq 0 -and $app.Presentations.Count -eq 0) { $app.Quit() }
# Release the COM object.
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null

# SUMMARY output: number of slides given a transition...
"transitions applied : {0} slides" -f $transitioned
# ...animated shapes (HONEST NOTE: 'across N slides' prints the number of RULES, not the number of
# slides that actually received effects)...
"build animations    : {0} shapes across {1} slides" -f $animated, $rules.Count
# ...and clicks needed per slide, formatted s<slide>=<count> and sorted by slide number.
"clicks to advance   : {0}" -f (($clicks.GetEnumerator() | Sort-Object Name | ForEach-Object { "s$($_.Name)=$($_.Value)" }) -join "  ")
