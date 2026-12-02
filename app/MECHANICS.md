# Final Dog Pro — mechanics

Rebuild of the original editing bench as a native Windows 11 desktop app in Rust + eframe/egui.
This file separates **observed** numbers (read out of the original's own data files) from
**estimated** numbers (chosen for the rebuild, marked as such here and in `mechanics.json`).

Target analysed: `/Applications/Final Cut Pro.app` (bundle 32,952 entries; `Contents/MacOS/Final Cut Pro`
4,455,728 B fat Mach-O, sha256 `f5767902…`; the editing code lives in `Contents/Frameworks`, e.g.
`TimelineKit` 5,943,712 B, sha256 `ac3e2294…`).

---

## 1. Workspace geometry — observed

Source: `Contents/Resources/Workspaces/Factory 1 - Default.moduleLayout` (XML plist, 852 lines,
`App Version` 85, `ScreenSize`/`Bounds` `{1280, 720}`).

| Quantity | Value | Where in the file |
|---|---|---|
| Reference window | 1280 × 720 pt | `Bounds`, `ScreenSize` |
| Main content height | 705 pt (720 − 15 pt footer) | `PEMainContainerModule` root `CurrentSize {1280, 705}`, `showWindowFooter` true |
| Upper deck (browser + viewer + inspector) | 1280 × 353, proportion 0.5 | `PEUpperDeckContainer` |
| Lower deck (timeline editor) | 1280 × 352, proportion 0.5 | `PELowerDeckContainer` |
| Browser module | `{{2, 31}, {573, 327}}` | `PEMediaEventOrganizerContainerModule` |
| Browser sidebar | 200 pt | `sidebarUserWidth` |
| Browser film list divider | 174 pt | `filmlistSplitViewDividerPosition` |
| Filmstrip audio strip | 35 pt | `filmstripViewContents audioHeight` |
| Viewer module | `{539, 353}`, `PEDisplayAreaMode` 4 | `PEMainDisplayArea` |
| Inspector module | `{403, 353}`, `userResizableOnly` true | `PEInspectorColorSwapModule`, active `PEMainInspectorContainer`, animation `Push Horizontal` |
| Editor container | `{{2, 2}, {1278, 319}}`, `displayMode` 2 | `PEMainEditorContainer` |
| Upper deck split | horizontal, both halves `proportion 0.5` | `containersLayout` root |

The rebuild maps this to: browser column 520 px (estimated), timeline 49 % of window height
(estimated), upper deck split by drag on the seam, inspector shown/hidden by toggle — same
three-pane upper deck over a two-deck timeline that the layout describes.

## 2. Command vocabulary — observed

`Contents/Resources/en.lproj/Default.commandset` is an XML plist of **385** commands, each
`{characterString, modifiers}`. Menu titles come from `NSProCommandNames.strings` (582 keys) and
`PELocalizable.strings` (470 keys). Bindings used by the rebuild (⌘/⌥/⇧/⌃ shown as in the file):

| Command key | Original binding | Rebuild binding (Windows) | Rebuild action |
|---|---|---|---|
| `PlayPause` | `Space` / `⌃Space` | `Space` | play/pause |
| `SelectToolArrowOrRangeSelection` | `a` | `A` | arrow/select tool |
| `SelectToolBlade` | `b` | `B` | blade tool |
| `SelectToolTrim` | `t` | `T` | trim tool |
| `SelectToolRangeSelection` | `r` | `R` | range tool |
| `SelectToolHand` | `h` | `H` | hand/pan |
| `SelectToolPlacement` | `p` | `P` | placement (position) |
| `BladeAtPlayhead` | `⌘B` | `Ctrl+B` | blade at playhead |
| `AddTransition` | `⌘T` | `Ctrl+T` | cross dissolve at the edit point |
| `AddBasicTitle` | `⌃T` | `Ctrl+Shift+T` | basic title (⌃T is `⌘T`'s twin on Windows, so shifted) |
| `AppendWithSelectedMedia` | `e` | `E` | append to spine |
| `InsertMedia` | `w` | `W` | insert (ripple) |
| `OverwriteWithSelectedMedia` | `d` | `D` | overwrite |
| `AnchorWithSelectedMedia` | `q` | `Q` | connect above the spine |
| `ToggleSnapping` | `n` | `N` | snapping |
| `ToggleSkimming` | `s` | `S` | skimming |
| `AddMarker` / `DeleteMarker` | `m` / `⌃m` | `M` | toggle marker |
| `SetSelectionStart` / `SetSelectionEnd` | `i` / `o` | `I` / `O` | in / out points |
| `TrimStart` / `TrimEnd` | `⌥[` / `⌥]` | edge drag with trim tool | trim |
| `GotoIn` / `GotoOut` | `⇧i` / `⇧o` | `E`/`W`-free: arrows | navigate |
| `ZoomToFit` | `⇧z` | `Shift+Z` | fit timeline |
| `ZoomIn` / `ZoomOut` | `⌘=` / `⌘-` | `Ctrl+=` / `Ctrl+-` | zoom |
| `UndoChanges` | `⌘z` | `Ctrl+Z` / `Ctrl+Shift+Z` | undo / redo |
| `Delete` | `Delete` | `Delete`/`Backspace` | delete selection |
| `LoopPlayback` | `⌘l` | `Ctrl+L` | loop playback |

Not verified: J/K/L shuttle is not in `Default.commandset` (the player handles it directly), so
the rebuild's J/K/L mapping is the conventional one, marked estimated.

## 3. Editing constants

### 3a. Read out of the original's engine (`Contents/Frameworks/Flexo`, arm64 slice)

| Rule | Value | Original function (address) |
|---|---|---|
| Default transition length | project value if valid, else the user default, else **1.0 s**; carried at timescale 1000 | `-[FFMediaEventProject defaultTransitionDuration]` **0x5029dc** |
| Same, per-sequence | preference float used if `> 0`, otherwise **1.0 s** | `-[FFAnchoredSequence defaultTransitionDurationForVideo]` **0x4ab5a4**, `…ForAudio` **0x4ab4d0** |
| Shortest transition | **3 × frameDuration** (video and audio) | `-[FFAnchoredSequence minimumTransitionDurationForVideo]` **0x4ab750**, `…ForAudio` **0x4ab6f4** |
| Where a transition sits | split **exactly in half** around the edit point, integer divide on the timebase | `-[FFAnchoredSequence(FFCreateCommand) halfOfTransitionDuration:]` **0x6811a8** |
| Transition ceiling | clamped against a sequence-supplied length, then floored at zero | `-[FFMediaEventProject constrainDefaultTransitionDuration:]` **0x5028b0** |
| Snap reach | a **pixel distance** from preferences, divided by the timeline's scale to become a time range; **halved** when a flag on the calculation object is set | `-[FFSnappingCalculation snappingDistance]` **0x6bba20**, `-initWithDataSource:` **0x6baaa8**, `-snappingDistanceKeyPath` readers at **0x6bac3c** |
| Snap test | candidate time is clamped into the range's min/max, and a stored offset is used when the range is already satisfied | `-[FFSnappingCalculation snapTime:minimum:maximum:]` **0x6c0248** |
| Edits are frame-exact | every length is a CMTime on the sequence timebase; a transition floor of 3 frames only makes sense on that grid | derived from **0x4ab750** |

Carried into this build: `model.rs::DEFAULT_TRANSITION_SECONDS = 1.0`,
`model.rs::MIN_TRANSITION_FRAMES = 3`, `Project::add_transition_at` (quantises the requested
length to whole frames, caps it at `2 × min(neighbour durations)` because half of it comes from
each side, floors it at three frames), `Project::split_primary_at` (blades only on a frame, needs a
frame on each side), `timeline.rs::SNAP_POINTS` ÷ zoom, `timeline.rs::quantise` (playhead on frames).

### 3b. Rebuild-side geometry — estimated

| Constant | Value | Symbol |
|---|---|---|
| `RULER_H` | 22 pt | `timeline.rs` |
| `ABOVE_H` | 44 pt per connected lane (2 lanes above the spine) | `timeline.rs` |
| `PRIMARY_H` | 64 pt | `timeline.rs` |
| `AUDIO_H` | 46 pt per audio lane | `timeline.rs` |
| `GAP` | 4 pt | `timeline.rs` |
| Edge grab | 5 px | `timeline.rs::hit_test` |
| Ruler label spacing | ≥ 84 px | `timeline.rs::paint` |
| Zoom | 4–400 px/s, default 46 | `app.rs` `zoom` |
| `SNAP_POINTS` | 10 pt (the formula is the original's; the number is not) | `timeline.rs` |
| Preview extraction | 12 fps, 640 px wide, 900-frame cache | `media.rs` |
| Audio | 48 kHz mono mix | `media.rs` |
| Screenshot harness | repaint to frame 90, then capture + exit | `app.rs::handle_screenshot` |

## 4. How to check it

Windows 11 x64 is the shipped target. `build-windows.ps1` builds it
(`cargo build --release --target x86_64-pc-windows-msvc`) and copies
`final-dog-pro.exe` to `dist\`; the release binary is linked with
`windows_subsystem = "windows"`, so no console window sits behind the editor, while
`--selftest` re-attaches to the launching terminal (`AttachConsole(ATTACH_PARENT_PROCESS)`)
so its PASS/FAIL lines are still visible. The interface is set in Segoe UI from
`C:\Windows\Fonts`, with egui's bundled face as the fallback.

The Windows code path is compiled from this macOS host too:
`cargo check --target x86_64-pc-windows-msvc` (debug and `--release`) finishes with no
errors and no warnings, which covers the `#[cfg(windows)]` branches — the ffmpeg
`creation_flags` call, `WindowLevel::AlwaysOnBottom` for the unfocused screenshot run, and
the console re-attach.

- `cargo run` — the editor, unfocused; it keeps repainting while another window has focus.
- `cargo run -- --screenshot shots/shot.png` — repaint 90 frames, save the window as a PNG, exit.
- `cargo run -- --selftest` — 16 headless checks over the model, renderer, project file, image
  import, export and the app's own location, each printed PASS/FAIL; exit code 0 when all pass.
  Last run: all 16 passed (starter spine 4 primary + 3 connected, 19.00 s; blade/ripple-delete/
  undo/redo; cross dissolve; marker on/off; preview frame mean 117.3 with 490 near-white pixels;
  project round trip; image import with thumbnail; transition rules default=1.0000 s
  floor=0.1000 s; app location `…/app/target/debug/final-dog-pro` in `…/app/target/debug`;
  export finished with no error).
- `app/DONDE-ESTA-LA-APP.md` records where the app lives, and the app itself answers it:
  **Help → Where is the app?** / **About** show `std::env::current_exe()`, its folder, an
  **Open folder** button (`explorer` on Windows, `open` on macOS) and **Copy path**.

Verified rendering (2880×1590 window PNG, 2× DPI): menu bar with labels, toolbar with tool
buttons, browser cards (audio/video/title colours), viewer picture carrying the title's text over
the generator, inspector rows, timeline with lanes and clips, status bar.

## 5. Limits

- No video or audio file was imported end to end here: `ffmpeg`/`ffprobe` are not installed on this
  machine, so export fell back to a PNG sequence + WAV (that path is what the self-test exercised).
  The ffmpeg branch is written but unproven.
- The original's own editor code was never executed. Its function *bodies* were read statically
  (§6), but Ghidra's decompiler on this Mac reports *"no decompiler program for this computer"*
  (its public download omits the native binary), so every body here came from Craft Anything's
  built-in lifter plus exact arm64 disassembly — not from Ghidra's decompiler. Constants were read
  as immediates and literal-pool values, which that route gets right.
- ObjC stubs in the `0xe9xxxx`–`0xf3xxxx` range are not discovered as functions, so a few callees
  are unnamed. One of them (0xe92a00, the length `constrainDefaultTransitionDuration:` halves) is
  still unidentified; the halving itself is observed.
- The snapping *pixel distance* lives in preferences and starts at zero in `__data`, set by an
  image initialiser that was not located; only its formula and the halving rule are proven.

## 6. Function addresses

**Rebuild — exact, from this source tree:**

| Mechanic | Address (module::function) |
|---|---|
| Frame compositing | `render.rs::render_frame`, `render.rs::gen_frame`, `render.rs::composite` |
| Title text | `render.rs::draw_title`, `render.rs::draw_text_line` |
| Cross dissolve | `render.rs::transition_pair` |
| Magnetic relayout | `model.rs::Project::relayout`, `Model::insert_at`, `overwrite_at`, `connect_at` |
| Blade | `app.rs::blade_at_playhead` → `model.rs::Project::split_primary_at` |
| Trim / slip / move | `timeline.rs::apply_trim`, `timeline.rs::body` (drag state machine) |
| Media import | `media.rs::MediaStore::import_paths`, `import_video`, `import_audio`, `extract_audio` |
| Waveforms | `media.rs::peaks`, `read_wav`, `synth_tone` |
| Playback / mixer | `app.rs::mix_audio`, `app.rs::ensure_viewer_frame` |
| Export | `app.rs::start_export`, `app.rs::step_export` |
| Project file | `app.rs::save_project`, `app.rs::load_project` |
| Undo | `app.rs::snapshot`, `undo`, `redo`, `maybe_snapshot`, `end_gesture` |
| Layout | `panels.rs::main_panels`, `panels.rs::browser`, `panels.rs::viewer`, `panels.rs::inspector` |
| Timeline painting | `timeline.rs::timeline_panel`, `timeline.rs::paint`, `timeline.rs::paint_clip` |

**Original — resolved (Flexo, arm64 slice, base 0x100000000):**

| Mechanic | Function (address) | How it was read |
|---|---|---|
| Default transition length | `-[FFMediaEventProject defaultTransitionDuration]` **0x5029dc** | disassembly: stored CMTime if valid, else `objectForKey:`/`doubleForKey:`, else `fmov d0, #1.0`, then `CMTimeMakeWithSeconds(…, 1000)` |
| Default, per-sequence | `-[FFAnchoredSequence defaultTransitionDurationForVideo]` **0x4ab5a4** / `…ForAudio` **0x4ab4d0** | disassembly: project value if non-zero, else preference float with `fcsel … #1.0` when `≤ 0`, else 1.0 |
| Shortest transition | `…minimumTransitionDurationForVideo` **0x4ab750** / `…ForAudio` **0x4ab6f4** | disassembly: `CMTimeMultiply(frameDuration, 3)` |
| Half/half split | `-[FFAnchoredSequence(FFCreateCommand) halfOfTransitionDuration:]` **0x6811a8** | disassembly: `CMTimeMultiply64Divide64(d, 1, 2)` |
| Transition ceiling | `-[FFMediaEventProject constrainDefaultTransitionDuration:]` **0x5028b0** | disassembly: `CMTimeCompare(d, half) > 0 → d = half`, then floor at zero |
| Snapping reach | `-[FFSnappingCalculation snappingDistance]` **0x6bba20** | disassembly: ivar `+0x10`, multiplied by `0.5` when a flags test succeeds |
| Snap reach setup | `-initWithDataSource:` **0x6baaa8**, `-observeValueForKeyPath:ofObject:change:context:` **0x6bac3c** | disassembly: KVO on two `FFSnappingDistanceInPixelsFor*` key paths; `floatValue → setSnappingDistance:`; global at `0x16e7f00` as the fallback |
| Snap range | `-_snapRangeForTime:` **0x6bb76c** | disassembly: `time + offset` with the range built by `0xe5f280` |
| Snap decision | `-snapTime:minimum:maximum:` **0x6c0248**, `-snapTime:` **0x6c0238**, `-snapOffset:finiteClips:` **0x6bf5f8**, `-snapClip:atTime:` **0x6c034c** | lifter (register level) + disassembly |
| Where the app registers these defaults | `-[PEAppController _registerDefaults]` **0x100037bd0** (main executable) | instruction listing: keys `…ForEventsKey`/`…ForTimelineKey`, values read from the Flexo globals, stored with `numberWithFloat:` |

These addresses are the original's, in the arm64 slice; the x86_64 slice of the same fat file lays
the code out differently (an `objdump` pass over it shows unrelated offsets — do not mix them).

**Original — not resolved.** Function discovery in `Flexo` stopped at 50 000 functions and the ObjC
stubs are undiscovered, so the call graph above is *what was read*, not a complete map. Not located:
the image initialiser that gives the two snapping globals their startup value, the stub at 0xe92a00
used by `constrainDefaultTransitionDuration:`, and any per-function address for `TimelineKit`
(ruler ticks, zoom limits, lane heights) — the geometry in §3b is still the original's layout
constants from `Factory 1 - Default.moduleLayout`, not from decompiled code.
